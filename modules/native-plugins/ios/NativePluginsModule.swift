import Foundation
import UIKit
import ExpoModulesCore

/// Loads compiled plugins while SalaryApp runs, like LiveContainer loads code:
/// a .dylib signed with the same certificate as SalaryApp (same Team ID) is
/// allowed by iOS without JIT. A plugin exports plain C functions:
///
///   const char *salaryapp_plugin_info(void);              // JSON: { name, version, ... }
///   const char *salaryapp_plugin_call(const char *json);  // JSON in, JSON out
///   void        salaryapp_plugin_free(const char *text);  // optional: frees what the two return
///
/// Nothing here crashes on a bad file: dlopen's message comes back instead.
public class NativePluginsModule: Module {
  private typealias InfoFn = @convention(c) () -> UnsafePointer<CChar>?
  private typealias CallFn = @convention(c) (UnsafePointer<CChar>) -> UnsafePointer<CChar>?
  private typealias FreeFn = @convention(c) (UnsafePointer<CChar>) -> Void

  private struct Loaded {
    let handle: UnsafeMutableRawPointer
    let call: CallFn
    let free: FreeFn?
  }
  private var loaded: [String: Loaded] = [:]
  private let lock = NSLock()

  public func definition() -> ModuleDefinition {
    Name("NativePlugins")

    /// The Team ID SalaryApp was signed with (from embedded.mobileprovision), or nil.
    Function("appTeamId") { () -> String? in
      Self.appTeamId()
    }

    /// The Team ID and identifier inside a plugin file's code signature (nil when unsigned or ad-hoc).
    Function("fileSignature") { (path: String) -> [String: Any?] in
      let sig = MachOSignature.read(path: Self.plainPath(path))
      return ["teamId": sig?.teamId, "identifier": sig?.identifier, "signed": sig != nil]
    }

    /// Loads the plugin (once) and returns its info JSON, or { error }.
    Function("load") { (path: String) -> [String: Any?] in
      do {
        let l = try self.open(Self.plainPath(path))
        guard let sym = dlsym(l.handle, "salaryapp_plugin_info") else {
          return ["ok": true, "info": nil]
        }
        let info = unsafeBitCast(sym, to: InfoFn.self)
        return ["ok": true, "info": self.take(info(), free: l.free)]
      } catch {
        return ["ok": false, "error": error.localizedDescription]
      }
    }

    /// Calls the plugin with JSON text and returns its JSON text. Runs off the main thread.
    AsyncFunction("call") { (path: String, input: String) -> String in
      let p = Self.plainPath(path)
      let l = try self.open(p)
      let out = input.withCString { l.call($0) }
      return self.take(out, free: l.free) ?? "null"
    }

    /// The runtime bridge (SARuntime.m): any Objective-C class or method by
    /// name, with no compiling. JSON text in and out.
    AsyncFunction("runtime") { (json: String) -> String in
      guard let cls: AnyClass = NSClassFromString("SARuntime") else {
        return #"{"ok":false,"error":"The runtime bridge is missing from this build"}"#
      }
      let out = (cls as AnyObject).perform(NSSelectorFromString("handle:"), with: json)?.takeUnretainedValue() as? String
      return out ?? #"{"ok":false,"error":"No answer"}"#
    }

    /// Apple frameworks that are Swift only (CryptoKit, Apple Intelligence),
    /// compiled in once: see SwiftKit.swift. Plain values in and out.
    AsyncFunction("swift") { (name: String, args: [String: Any]) async throws -> [String: Any] in
      guard SwiftKit.names.contains(name) else { throw SwiftKit.Failure(message: "Unknown Swift call: \(name)") }
      return try await SwiftKit.run(name, args)
    }

    /// The Swift calls this build has.
    Constant("swiftNames") { SwiftKit.names }

    /// 2: callbacks, native views and the crash guard. 3: Swift calls.
    Constant("bridgeVersion") { 3 }

    /// Calls from the phone back into an app (blocks and delegates made by the bridge).
    Events("runtimeEvent")

    OnCreate {
      guard let cls: AnyClass = NSClassFromString("SARuntime") else { return }
      let emit: @convention(block) (NSString) -> Void = { [weak self] json in
        self?.sendEvent("runtimeEvent", ["json": json as String])
      }
      _ = (cls as AnyObject).perform(NSSelectorFromString("setEmitter:"), with: unsafeBitCast(emit, to: AnyObject.self))
    }

    /// Shows a native view (UIView, UIViewController or CALayer) the bridge holds, inside an app's screen.
    View(NativeHostView.self) {
      Prop("refId") { (view: NativeHostView, refId: String?) in
        view.attach(refId)
      }
    }
  }

  private func take(_ ptr: UnsafePointer<CChar>?, free: FreeFn?) -> String? {
    guard let ptr = ptr else { return nil }
    let s = String(cString: ptr)
    free?(ptr)
    return s
  }

  private func open(_ path: String) throws -> Loaded {
    lock.lock()
    defer { lock.unlock() }
    if let l = loaded[path] { return l }
    guard FileManager.default.fileExists(atPath: path) else {
      throw PluginError("No plugin file at \(path)")
    }
    guard let handle = dlopen(path, RTLD_NOW | RTLD_LOCAL) else {
      let msg = dlerror().map { String(cString: $0) } ?? "dlopen failed"
      throw PluginError(msg)
    }
    guard let callSym = dlsym(handle, "salaryapp_plugin_call") else {
      dlclose(handle)
      throw PluginError("The plugin has no salaryapp_plugin_call")
    }
    let freeSym = dlsym(handle, "salaryapp_plugin_free")
    let l = Loaded(
      handle: handle,
      call: unsafeBitCast(callSym, to: CallFn.self),
      free: freeSym.map { unsafeBitCast($0, to: FreeFn.self) }
    )
    loaded[path] = l
    return l
  }

  static func plainPath(_ path: String) -> String {
    if path.hasPrefix("file://"), let url = URL(string: path) { return url.path }
    return path
  }

  /// TeamIdentifier from the provisioning profile the sideloading tool embedded.
  static func appTeamId() -> String? {
    guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
          let data = try? Data(contentsOf: url),
          let text = String(data: data, encoding: .isoLatin1),
          let start = text.range(of: "<?xml"),
          let end = text.range(of: "</plist>") else { return nil }
    let xml = String(text[start.lowerBound..<end.upperBound])
    guard let plistData = xml.data(using: .isoLatin1),
          let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil) as? [String: Any] else { return nil }
    if let ids = plist["TeamIdentifier"] as? [String], let first = ids.first { return first }
    return (plist["Entitlements"] as? [String: Any])?["com.apple.developer.team-identifier"] as? String
  }
}

struct PluginError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

/// Reads the Team ID from a Mach-O file's code signature (the CodeDirectory).
enum MachOSignature {
  struct Info { let teamId: String?; let identifier: String? }

  static func read(path: String) -> Info? {
    guard let data = FileManager.default.contents(atPath: path), data.count > 32 else { return nil }
    return data.withUnsafeBytes { raw -> Info? in
      let b = raw.bindMemory(to: UInt8.self)
      func le32(_ o: Int) -> UInt32 { o + 4 <= b.count ? UInt32(b[o]) | UInt32(b[o+1]) << 8 | UInt32(b[o+2]) << 16 | UInt32(b[o+3]) << 24 : 0 }
      func be32(_ o: Int) -> UInt32 { o + 4 <= b.count ? UInt32(b[o]) << 24 | UInt32(b[o+1]) << 16 | UInt32(b[o+2]) << 8 | UInt32(b[o+3]) : 0 }
      func cString(_ o: Int) -> String? {
        guard o > 0, o < b.count else { return nil }
        var e = o
        while e < b.count && b[e] != 0 { e += 1 }
        return String(bytes: b[o..<e], encoding: .utf8)
      }
      // A fat (universal) file: use its arm64 slice.
      var base = 0
      if be32(0) == 0xCAFEBABE {
        let n = Int(be32(4))
        for i in 0..<n {
          let e = 8 + i * 20
          if be32(e) == 0x0100000C { base = Int(be32(e + 8)); break } // CPU_TYPE_ARM64
        }
      }
      guard le32(base) == 0xFEEDFACF else { return nil } // 64-bit Mach-O
      let ncmds = Int(le32(base + 16))
      var off = base + 32
      for _ in 0..<ncmds {
        let cmd = le32(off), size = Int(le32(off + 4))
        if cmd == 0x1D { // LC_CODE_SIGNATURE
          let sb = base + Int(le32(off + 8))
          guard be32(sb) == 0xFADE0CC0 else { return nil }
          let count = Int(be32(sb + 8))
          for i in 0..<count {
            let type = be32(sb + 12 + i * 8)
            let cd = sb + Int(be32(sb + 16 + i * 8))
            guard type == 0, be32(cd) == 0xFADE0C02 else { continue }
            let version = be32(cd + 8)
            let ident = cString(cd + Int(be32(cd + 20)))
            let team = version >= 0x20200 ? cString(cd + Int(be32(cd + 48))) : nil
            return Info(teamId: team, identifier: ident)
          }
          return nil
        }
        if size <= 0 { break }
        off += size
      }
      return nil
    }
  }
}

/// Holds one native view from the runtime bridge, sized to this view.
class NativeHostView: ExpoView {
  private var hosted: UIView?
  private var hostedLayer: CALayer?

  func attach(_ refId: String?) {
    hosted?.removeFromSuperview()
    hosted = nil
    hostedLayer?.removeFromSuperlayer()
    hostedLayer = nil
    clipsToBounds = true
    guard let refId = refId, let cls: AnyClass = NSClassFromString("SARuntime"),
          let obj = (cls as AnyObject).perform(NSSelectorFromString("objectForRef:"), with: refId)?.takeUnretainedValue() else { return }
    if let vc = obj as? UIViewController {
      show(vc.view)
    } else if let v = obj as? UIView {
      show(v)
    } else if let l = obj as? CALayer {
      l.frame = bounds
      layer.addSublayer(l)
      hostedLayer = l
    }
  }

  private func show(_ v: UIView) {
    v.removeFromSuperview()
    v.frame = bounds
    v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(v)
    hosted = v
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    hosted?.frame = bounds
    hostedLayer?.frame = bounds
  }
}
