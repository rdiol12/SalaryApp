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
  /// Every app's widget, one feed (the "אפליקציות בית" widget).
  static let appWidgetsKey = "appWidgets"
  /// Each app's icon picture (.ipa apps), as AppIcons/<app id>.png in the
  /// group's folder. בית writes them (BayitAppIconFiles.swift), the widgets,
  /// lock screen and Live Activities read them.
  static let appIconsFolder = "AppIcons"

  /// Where the icon picture of app `id` is kept, or nil without a group.
  static func appIconURL(_ id: String) -> URL? {
    guard let group = resolve(),
      let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    return base.appendingPathComponent(appIconsFolder, isDirectory: true).appendingPathComponent(appIconFileName(id))
  }

  /// The file name for app `id`: letters, digits, - and _ only.
  static func appIconFileName(_ id: String) -> String {
    let safe = id.unicodeScalars.map { s -> String in
      (CharacterSet.alphanumerics.contains(s) && s.isASCII) || s == "-" || s == "_" ? String(s) : "_"
    }.joined()
    return (safe.isEmpty ? "app" : safe) + ".png"
  }

  /// The App Group both sides can open, or nil when signing granted none.
  ///
  /// Worked out once per process: it reads the provisioning profile and asks
  /// the system about every candidate group, and the widget extension asks
  /// dozens of times each time it starts (one per widget in the list). Done
  /// every time, that was slow enough for iOS to give up on the widgets and
  /// show only gray placeholders.
  static func resolve() -> String? { resolved }

  private static let resolved: String? = {
    trace?("group.candidates")
    let ids = candidates()
    trace?("group.lookup")
    for id in ids where FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: id) != nil {
      trace?("group.found")
      return id
    }
    trace?("group.none")
    return nil
  }()

  /// Set by the widget extension (WidgetLog.swift) to report each step of
  /// the lookup live to בית's phone check. Nil in the app.
  static var trace: ((String) -> Void)?

  private static let sharedDefaults: UserDefaults? = resolved.flatMap { UserDefaults(suiteName: $0) }

  static func defaults() -> UserDefaults? { sharedDefaults }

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
    let appId = profileAppId().map { " · id: \($0)" } ?? ""
    return "ALT: \(alt.isEmpty ? "–" : alt.joined(separator: ", ")) · profile: \(profile)\(appId)"
  }

  /// App Groups listed in the provisioning profile of this bundle, or of the
  /// main app when the widget has none of its own (on-device signers such as
  /// zsign may embed the profile only in the app); nil when neither has one.
  private static func provisionedGroups() -> [String]? {
    for bundle in [Bundle.main, containingAppBundle()].compactMap({ $0 }) {
      if let groups = profileGroups(in: bundle) { return groups }
    }
    return nil
  }

  private static func profileGroups(in bundle: Bundle) -> [String]? {
    guard let ent = profileEntitlements(in: bundle) else { return nil }
    return (ent["com.apple.security.application-groups"] as? [String]) ?? []
  }

  /// The App ID the profile is for, e.g. "ABCDE12345.*" (a wildcard ID can't
  /// have App Groups).
  static func profileAppId() -> String? {
    for bundle in [Bundle.main, containingAppBundle()].compactMap({ $0 }) {
      if let id = profileEntitlements(in: bundle)?["application-identifier"] as? String {
        return id
      }
    }
    return nil
  }

  private static func profileEntitlements(in bundle: Bundle) -> [String: Any]? {
    guard
      let url = bundle.url(forResource: "embedded", withExtension: "mobileprovision"),
      let data = try? Data(contentsOf: url),
      let start = data.range(of: Data("<?xml".utf8)),
      let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex)
    else { return nil }
    let plistData = data.subdata(in: start.lowerBound..<end.upperBound)
    guard
      let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil)
        as? [String: Any]
    else { return nil }
    return (plist["Entitlements"] as? [String: Any]) ?? [:]
  }
}
