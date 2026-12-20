import Foundation
import ExpoModulesCore

/// .ipa apps inside Bayit (iPhone only):
///   BIPack.m   unpack, info, repack (for SwiftIPA), installed, plists
///   BILaunch.m restart into an app, back to Bayit
///   BIPA.m     optional: the user's own certificate and the signing check
/// Every answer is a plain object; { ok: false, error } when something fails.
public class BayitIPAModule: Module {
  private func call(_ cls: String, _ selector: String, _ a: Any? = nil, _ b: Any? = nil) -> [String: Any] {
    guard let target = NSClassFromString(cls) as AnyObject? else { return ["ok": false, "error": "missing-from-build"] }
    let sel = NSSelectorFromString(selector)
    let res: Unmanaged<AnyObject>?
    if let a = a, let b = b {
      res = target.perform(sel, with: a, with: b)
    } else if let a = a {
      res = target.perform(sel, with: a)
    } else {
      res = target.perform(sel)
    }
    return (res?.takeUnretainedValue() as? [String: Any]) ?? ["ok": false, "error": "no-answer"]
  }

  public func definition() -> ModuleDefinition {
    Name("BayitIPA")

    /// 1: import, edit, repack, launch.
    Constant("version") { 1 }

    AsyncFunction("unpack") { (ipa: String, folder: String) -> [String: Any] in
      self.call("BIPack", "unpack:to:", ipa, folder)
    }
    AsyncFunction("info") { (appPath: String) -> [String: Any] in
      self.call("BIPack", "info:", appPath)
    }
    AsyncFunction("repack") { (guests: [[String: Any]], options: [String: Any]) -> [String: Any] in
      self.call("BIPack", "repack:options:", guests as NSArray, options as NSDictionary)
    }
    AsyncFunction("installed") { () -> [String: Any] in
      self.call("BIPack", "installed")
    }
    AsyncFunction("readPlist") { (path: String) -> [String: Any] in
      self.call("BIPack", "readPlist:", path)
    }
    AsyncFunction("writePlist") { (path: String, json: String, binary: Bool) -> [String: Any] in
      self.call("BIPack", "writePlist:", ["path": path, "json": json, "binary": binary] as NSDictionary)
    }

    AsyncFunction("launch") { (id: String, bundle: String) -> [String: Any] in
      self.call("BILaunch", "launch:", ["id": id, "bundle": bundle] as NSDictionary)
    }
    AsyncFunction("lastError") { () -> [String: Any] in
      self.call("BILaunch", "lastError")
    }

    // Optional: Bayit signs by itself with the user's .p12 (development
    // certificate only), and the check that it works on this phone.
    AsyncFunction("status") { () -> [String: Any] in
      self.call("BIPA", "status")
    }
    AsyncFunction("importCertificate") { (path: String, password: String) -> [String: Any] in
      self.call("BIPA", "importCertificate:password:", path, password)
    }
    AsyncFunction("forgetCertificate") { () -> [String: Any] in
      self.call("BIPA", "forgetCertificate")
    }
    AsyncFunction("testLoad") { () -> [String: Any] in
      self.call("BIPA", "testLoad")
    }
  }
}
