// A tiny web server on the phone itself (127.0.0.1), for one file at a time.
//
// iOS installs a home screen icon only from a settings profile, and Safari is
// the one place that hands a profile straight to Settings ("Profile
// Downloaded"). So בית serves the icon's .mobileconfig here and opens it in
// Safari: one tap on "Allow", then Install in Settings, with no saving to
// Files. Nothing leaves the phone; the server answers only this device and
// stops after a couple of minutes.
import Foundation
import Network
import UIKit

final class LocalFileServer {
  static let shared = LocalFileServer()

  private var listener: NWListener?
  private var body = Data()
  private var mime = "application/octet-stream"
  private var name = "file"
  private var stopWork: DispatchWorkItem?
  private var background: UIBackgroundTaskIdentifier = .invalid
  private let queue = DispatchQueue(label: "bayit.localserver")

  /// Serves `data` and calls back with its http://127.0.0.1:<port>/<name> address, or nil.
  func serve(_ data: Data, mime: String, name: String, seconds: Double = 180, done: @escaping (String?) -> Void) {
    queue.async {
      self.stop()
      self.body = data
      self.mime = mime
      self.name = name.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? "file"
      do {
        let params = NWParameters.tcp
        params.requiredInterfaceType = .loopback
        params.allowLocalEndpointReuse = true
        let listener = try NWListener(using: params, on: .any)
        listener.newConnectionHandler = { [weak self] c in self?.answer(c) }
        var answered = false
        listener.stateUpdateHandler = { [weak self] state in
          guard let self = self, !answered else { return }
          switch state {
          case .ready:
            answered = true
            let port = listener.port?.rawValue ?? 0
            done(port > 0 ? "http://127.0.0.1:\(port)/\(self.name)" : nil)
          case .failed:
            answered = true
            done(nil)
          default:
            break
          }
        }
        self.listener = listener
        listener.start(queue: self.queue)
        self.keepAlive(seconds)
      } catch {
        done(nil)
      }
    }
  }

  /// Safari asks while בית is in the background: keep it awake a little.
  private func keepAlive(_ seconds: Double) {
    DispatchQueue.main.async {
      if self.background == .invalid {
        self.background = UIApplication.shared.beginBackgroundTask(withName: "bayit.localserver") { [weak self] in
          self?.queue.async { self?.stop() }
        }
      }
    }
    let work = DispatchWorkItem { [weak self] in self?.stop() }
    stopWork = work
    queue.asyncAfter(deadline: .now() + seconds, execute: work)
  }

  private func stop() {
    stopWork?.cancel()
    stopWork = nil
    listener?.cancel()
    listener = nil
    DispatchQueue.main.async {
      if self.background != .invalid {
        UIApplication.shared.endBackgroundTask(self.background)
        self.background = .invalid
      }
    }
  }

  private func answer(_ c: NWConnection) {
    c.start(queue: queue)
    c.receive(minimumIncompleteLength: 1, maximumLength: 16 * 1024) { [weak self] _, _, _, _ in
      guard let self = self else { return c.cancel() }
      var head = "HTTP/1.1 200 OK\r\n"
      head += "Content-Type: \(self.mime)\r\n"
      head += "Content-Length: \(self.body.count)\r\n"
      head += "Content-Disposition: attachment; filename=\"\(self.name)\"\r\n"
      head += "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
      var out = Data(head.utf8)
      out.append(self.body)
      c.send(content: out, completion: .contentProcessed { _ in c.cancel() })
    }
  }
}
