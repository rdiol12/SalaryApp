import Foundation
import ExpoModulesCore
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Lets the app hand the home screen widget its data.
public class SalaryWidgetBridgeModule: Module {
  private var stopObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SalaryWidgetBridge")

    /// "סיים משמרת" was tapped on the Live Activity (ShiftStopIntent.swift).
    Events("onShiftStopRequested")

    OnCreate {
      ShiftStopRequest.observe()
    }

    OnStartObserving {
      if self.stopObserver != nil { return }
      self.stopObserver = NotificationCenter.default.addObserver(
        forName: ShiftStopRequest.notice, object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onShiftStopRequested", [:])
      }
    }

    OnStopObserving {
      if let observer = self.stopObserver {
        NotificationCenter.default.removeObserver(observer)
        self.stopObserver = nil
      }
    }

    /// When the Live Activity's stop button was tapped (ISO 8601), or nil.
    /// Cleared once read, so each tap ends one shift.
    Function("takePendingShiftEnd") { () -> String? in
      ShiftStopRequest.take()
    }

    /// Stores the snapshot (JSON) where the widget reads it and refreshes the
    /// widget. Returns false when there is no shared App Group to write to.
    Function("setSnapshot") { (json: String) -> Bool in
      guard let defaults = SalarySharedGroup.defaults() else { return false }
      defaults.set(json, forKey: SalarySharedGroup.snapshotKey)
      Self.reloadWidgets()
      return true
    }

    /// Every app's widget, as one feed (src/bayit/engine/appWidgets.js), for
    /// the "אפליקציות בית" widget. Reloads only that widget.
    Function("setAppWidgets") { (json: String) -> Bool in
      guard let defaults = SalarySharedGroup.defaults() else { return false }
      if defaults.string(forKey: SalarySharedGroup.appWidgetsKey) == json { return true }
      defaults.set(json, forKey: SalarySharedGroup.appWidgetsKey)
      #if canImport(WidgetKit)
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadTimelines(ofKind: "BayitApps")
      }
      #endif
      return true
    }

    /// Shows, updates or ends the running shift's Live Activity. Pass the
    /// activity as JSON ({ jobName, timerStart, clockStart, targetAt,
    /// alertHours, alertAt }, dates as ISO strings) while a shift is clocked
    /// in, or null to end it. Returns false when Live Activities are off or
    /// unavailable. Needs no App Group.
    Function("setShiftActivity") { (json: String?) -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        return ShiftActivity.set(json)
      }
      #endif
      return false
    }

    /// A notification from an app inside Bayit, shown with that app's picture
    /// as the main icon (an iOS communication notification). See AppNotification.swift.
    AsyncFunction("scheduleAppNotification") { (json: String, promise: Promise) in
      AppNotification.schedule(json) { result, error in
        if let result = result { promise.resolve(result) }
        else { promise.reject("ERR_APP_NOTIFICATION", error ?? "failed") }
      }
    }

    /// The App Group in use, or nil: shows whether the widget can get data.
    Function("getAppGroup") { () -> String? in
      SalarySharedGroup.resolve()
    }

    /// A file opened with "Open with SalaryPro" (from the Files app it is
    /// opened in place, so it needs security-scoped access). Copies it into
    /// the caches folder and returns the copy's file:// URL, or nil.
    Function("copyOpenedFile") { (urlString: String) -> String? in
      guard let url = URL(string: urlString), url.isFileURL else { return nil }
      let scoped = url.startAccessingSecurityScopedResource()
      defer { if scoped { url.stopAccessingSecurityScopedResource() } }
      let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("opened", isDirectory: true)
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let target = dir.appendingPathComponent(url.lastPathComponent)
      try? FileManager.default.removeItem(at: target)
      var copied = false
      var coordError: NSError?
      NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordError) { readURL in
        copied = (try? FileManager.default.copyItem(at: readURL, to: target)) != nil
      }
      return copied ? target.absoluteString : nil
    }
  }

  private static func reloadWidgets() {
    #if canImport(WidgetKit)
    if #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadAllTimelines()
    }
    #endif
  }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
enum ShiftActivity {
  private struct Payload: Decodable {
    let jobName: String?
    let timerStart: Date
    let clockStart: Date
    let targetAt: Date?
    let alertHours: Double?
    let alertAt: Date?
  }

  static func set(_ json: String?) -> Bool {
    let running = Activity<ShiftActivityAttributes>.activities
    guard let json = json, let data = json.data(using: .utf8), let payload = decode(data) else {
      end(running)
      return true
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      end(running)
      return false
    }

    let attributes = ShiftActivityAttributes(jobName: payload.jobName ?? "")
    let state = ShiftActivityAttributes.ContentState(
      timerStart: payload.timerStart,
      clockStart: payload.clockStart,
      targetAt: payload.targetAt,
      alertHours: payload.alertHours,
      alertAt: payload.alertAt)

    // Same shift: update it in place. Another job: end it and start anew.
    if let current = running.first(where: { $0.attributes.jobName == attributes.jobName }) {
      end(running.filter { $0.id != current.id })
      if current.content.state != state {
        Task { await current.update(ActivityContent(state: state, staleDate: nil)) }
      }
      return true
    }
    end(running)
    do {
      _ = try Activity.request(
        attributes: attributes,
        content: ActivityContent(state: state, staleDate: nil),
        pushType: nil)
      return true
    } catch {
      NSLog("SalaryWidgetBridge: could not start the shift Live Activity: \(error)")
      return false
    }
  }

  private static func end(_ activities: [Activity<ShiftActivityAttributes>]) {
    for activity in activities {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }

  private static func decode(_ data: Data) -> Payload? {
    let decoder = JSONDecoder()
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let plain = ISO8601DateFormatter()
    decoder.dateDecodingStrategy = .custom { d in
      let text = try d.singleValueContainer().decode(String.self)
      if let date = iso.date(from: text) ?? plain.date(from: text) { return date }
      throw DecodingError.dataCorrupted(.init(codingPath: d.codingPath, debugDescription: text))
    }
    return try? decoder.decode(Payload.self, from: data)
  }
}
#endif
