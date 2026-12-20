import Foundation
import ExpoModulesCore

/// The terminal of Bayit's code editor on iPhone: real Unix commands from
/// ios_system (BSShell.m). Output comes back as "shellOutput" events:
///   { id, stream: "out" | "err", text }  and at the end  { id, done: true, status, cwd }
public class BayitShellModule: Module {
  private var shell: AnyObject? { NSClassFromString("BSShell") as AnyObject? }

  public func definition() -> ModuleDefinition {
    Name("BayitShell")

    /// What runs the commands: ios_system here, the system shell on Android.
    Constant("kind") { "ios_system" }

    Events("shellOutput")

    OnCreate {
      guard let cls = self.shell else { return }
      let handler: @convention(block) (NSDictionary) -> Void = { [weak self] event in
        self?.sendEvent("shellOutput", (event as? [String: Any]) ?? [:])
      }
      _ = cls.perform(NSSelectorFromString("setHandler:"), with: unsafeBitCast(handler, to: AnyObject.self))
    }

    /// Starts one command line. The answer only says whether it started.
    Function("start") { (id: String, command: String, cwd: String, root: String) -> [String: Any] in
      guard let cls = self.shell else { return ["ok": false, "error": "The terminal is missing from this build"] }
      let req: NSDictionary = ["id": id, "command": command, "cwd": Self.plainPath(cwd), "root": Self.plainPath(root)]
      let out = cls.perform(NSSelectorFromString("start:"), with: req)?.takeUnretainedValue() as? [String: Any]
      return out ?? ["ok": false, "error": "No answer"]
    }

    /// Types into the running command; close = Ctrl-D.
    Function("input") { (id: String, text: String, close: Bool) in
      guard let cls = self.shell else { return }
      let req: NSDictionary = ["id": id, "text": text, "close": close]
      _ = cls.perform(NSSelectorFromString("input:"), with: req)
    }

    /// Stops the running command (Ctrl-C).
    Function("stop") { (id: String) in
      guard let cls = self.shell else { return }
      _ = cls.perform(NSSelectorFromString("stop:"), with: id)
    }

    /// Every command this build has.
    AsyncFunction("commands") { () -> [String] in
      guard let cls = self.shell else { return [] }
      return (cls.perform(NSSelectorFromString("commands"))?.takeUnretainedValue() as? [String]) ?? []
    }
  }

  /// file:///var/... (from expo-file-system) -> /var/...
  static func plainPath(_ path: String) -> String {
    if path.hasPrefix("file://"), let url = URL(string: path) { return url.path }
    return path
  }
}
