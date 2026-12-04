// Finds the App Group the app and the widget share.
//
// This file is used twice: by the app (SalaryWidgetBridge pod) and by the
// widget extension (the config plugin copies it into ios/SalaryWidget).
//
// The group is "group.com.salarypro.app" in our own builds, but a sideloading
// tool that re-signs the app with a free Apple ID has to register a group of
// its own, with a different name (AltStore and SideStore add the team id).
// Each side therefore looks for the group in this order and takes the first
// one it can open:
//   1. ALTAppGroups in Info.plist (AltStore / SideStore write it), in this
//      bundle and in the main app (from inside the widget)
//   2. the groups granted by this bundle's embedded.mobileprovision
//   3. the build-time name
import Foundation

enum SalarySharedGroup {
  static let defaultGroup = "group.com.salarypro.app"
  static let snapshotKey = "widgetSnapshot"

  /// The App Group both sides can open, or nil when signing granted none.
  static func resolve() -> String? {
    for id in candidates() where FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: id) != nil {
      return id
    }
    return nil
  }

  static func defaults() -> UserDefaults? {
    guard let id = resolve() else { return nil }
    return UserDefaults(suiteName: id)
  }

  static func candidates() -> [String] {
    var ids: [String] = []
    for bundle in [Bundle.main, containingAppBundle()].compactMap({ $0 }) {
      if let alt = bundle.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] {
        ids += alt
      }
    }
    ids += provisionedGroups() ?? []
    ids.append(defaultGroup)
    // A wildcard ("group.*") can't be opened by name.
    ids = ids.filter { !$0.contains("*") }
    // Our own group first among equals, then keep the order without repeats.
    var seen = Set<String>()
    let unique = ids.filter { seen.insert($0).inserted }
    return unique.filter { $0.contains("salarypro") } + unique.filter { !$0.contains("salarypro") }
  }

  /// The main app's bundle when running inside the widget (.app/PlugIns/X.appex).
  private static func containingAppBundle() -> Bundle? {
    let url = Bundle.main.bundleURL
    guard url.pathExtension == "appex" else { return nil }
    return Bundle(url: url.deletingLastPathComponent().deletingLastPathComponent())
  }

  /// What signing gave this bundle, for the widget's "no access" message:
  /// "ALT: – · profile: none" / "ALT: – · profile: no groups" / "... profile: group.x".
  static func diagnostics() -> String {
    var alt: [String] = []
    for bundle in [Bundle.main, containingAppBundle()].compactMap({ $0 }) {
      alt += (bundle.object(forInfoDictionaryKey: "ALTAppGroups") as? [String]) ?? []
    }
    let profile: String
    if let groups = provisionedGroups() {
      profile = groups.isEmpty ? "no groups" : groups.joined(separator: ", ")
    } else {
      profile = "none"
    }
    return "ALT: \(alt.isEmpty ? "–" : alt.joined(separator: ", ")) · profile: \(profile)"
  }

  /// App Groups listed in this bundle's provisioning profile; nil when the
  /// bundle has no readable profile.
  private static func provisionedGroups() -> [String]? {
    guard
      let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let data = try? Data(contentsOf: url),
      let start = data.range(of: Data("<?xml".utf8)),
      let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex)
    else { return nil }
    let plistData = data.subdata(in: start.lowerBound..<end.upperBound)
    guard
      let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil)
        as? [String: Any]
    else { return nil }
    let ent = plist["Entitlements"] as? [String: Any]
    return (ent?["com.apple.security.application-groups"] as? [String]) ?? []
  }
}
