// The phone's own places for the apps inside בית (src/bayit/engine/appSystem.js):
//
// - App index: every app, for iPhone search (Spotlight), Siri / Shortcuts
//   (targets/intents/BayitIntents.swift reads it from the app's own
//   defaults) and each app's own entry in the widget list (the widget reads
//   it from the App Group).
// - A Live Activity for any app (AppActivityAttributes.swift).
// - Links Siri / Shortcuts leave for בית to open (pending link).
// - Things shared to בית from the share menu (the share extension, targets/share,
//   leaves them in the App Group's Inbox folder).
// - A self-check of this build's native parts.
import Foundation
import UIKit
import CoreSpotlight
#if canImport(UniformTypeIdentifiers)
import UniformTypeIdentifiers
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(WidgetKit)
import WidgetKit
#endif
import ExpoModulesCore
import UserNotifications

enum BayitSystem {
  static let indexKey = "appIndex"
  static let localIndexKey = "bayit.appIndex"
  static let pendingLinkKey = "bayit.pendingLink"
  static let pendingLinkNotice = Notification.Name("BayitPendingLink")
  static let spotlightDomain = "bayit.apps"
  static let slotKinds = (1...8).map { "BayitApp\($0)" }

  private struct Index: Decodable {
    struct App: Decodable {
      let id: String
      let name: String
      var emoji: String? = nil
      var link: String? = nil
      var actions: [Action]? = nil
    }
    struct Action: Decodable {
      let id: String
      let title: String
    }
    let apps: [App]
  }

  // MARK: App index

  static func setIndex(_ json: String) -> Bool {
    let local = UserDefaults.standard
    if local.string(forKey: localIndexKey) == json { return true }
    local.set(json, forKey: localIndexKey)
    SalarySharedGroup.defaults()?.set(json, forKey: indexKey)
    #if canImport(WidgetKit)
    for kind in slotKinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
    #endif
    if let data = json.data(using: .utf8), let index = try? JSONDecoder().decode(Index.self, from: data) {
      indexSpotlight(index.apps)
    }
    // Siri learns the app names for "פתח את <app> בבית" (BayitIntents.swift, app target).
    if let hook = NSClassFromString("BayitIntentsHook") as? NSObject.Type {
      _ = (hook as AnyObject).perform(NSSelectorFromString("refresh"))
    }
    return true
  }

  private static func indexSpotlight(_ apps: [Index.App]) {
    let items = apps.map { app -> CSSearchableItem in
      let attrs: CSSearchableItemAttributeSet
      if #available(iOS 14.0, *) {
        attrs = CSSearchableItemAttributeSet(contentType: .application)
      } else {
        attrs = CSSearchableItemAttributeSet(itemContentType: "com.apple.application")
      }
      attrs.title = [app.emoji, app.name].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
      attrs.displayName = app.name
      attrs.contentDescription = "אפליקציה בבית"
      attrs.keywords = [app.name, "בית", "Bayit"] + (app.actions ?? []).map { $0.title }
      let link = app.link ?? "salarypro://app?id=\(app.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? app.id)"
      let item = CSSearchableItem(uniqueIdentifier: link, domainIdentifier: spotlightDomain, attributeSet: attrs)
      item.expirationDate = .distantFuture
      return item
    }
    let index = CSSearchableIndex.default()
    index.deleteSearchableItems(withDomainIdentifiers: [spotlightDomain]) { _ in
      index.indexSearchableItems(items) { error in
        if let error = error { NSLog("BayitSystem: Spotlight: \(error)") }
      }
    }
  }

  // MARK: Pending link (Siri / Shortcuts)

  static func takePendingLink() -> String? {
    let d = UserDefaults.standard
    guard let link = d.string(forKey: pendingLinkKey) else { return nil }
    d.removeObject(forKey: pendingLinkKey)
    return link
  }

  // MARK: Shared items (share extension)

  /// Moves every share waiting in the App Group's Inbox into the app's own
  /// caches, and returns them as JSON: [{ id, at, items: [{ kind, text, url, file, name, mime, size }] }].
  static func takeShared() -> String? {
    guard let group = SalarySharedGroup.resolve(),
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    let fm = FileManager.default
    let inbox = container.appendingPathComponent("Inbox", isDirectory: true)
    guard let folders = try? fm.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil), !folders.isEmpty else { return nil }
    let caches = fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("shared", isDirectory: true)
    try? fm.createDirectory(at: caches, withIntermediateDirectories: true)
    var shares: [[String: Any]] = []
    for folder in folders.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
      let manifest = folder.appendingPathComponent("share.json")
      guard let data = try? Data(contentsOf: manifest),
            var share = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
      else {
        try? fm.removeItem(at: folder)
        continue
      }
      let dest = caches.appendingPathComponent(folder.lastPathComponent, isDirectory: true)
      try? fm.removeItem(at: dest)
      try? fm.createDirectory(at: dest, withIntermediateDirectories: true)
      var items = share["items"] as? [[String: Any]] ?? []
      for i in items.indices {
        guard let name = items[i]["file"] as? String else { continue }
        let from = folder.appendingPathComponent(name)
        let to = dest.appendingPathComponent(name)
        if (try? fm.moveItem(at: from, to: to)) != nil {
          items[i]["file"] = to.absoluteString
        } else {
          items[i]["file"] = nil
        }
      }
      share["items"] = items
      shares.append(share)
      try? fm.removeItem(at: folder)
    }
    guard !shares.isEmpty, let out = try? JSONSerialization.data(withJSONObject: shares) else { return nil }
    // בית is open: the share extension's "tap to open" notice isn't needed.
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: ["bayit-share"])
    center.removeDeliveredNotifications(withIdentifiers: ["bayit-share"])
    return String(data: out, encoding: .utf8)
  }

  // MARK: Self-check

  static func selfTest() -> String {
    var rows: [[String: Any]] = []
    func add(_ name: String, _ ok: Bool, _ note: String = "") {
      rows.append(["name": name, "ok": ok, "note": note])
    }
    let group = SalarySharedGroup.resolve()
    add("App Group", group != nil, group ?? "none")
    let plugins = Bundle.main.builtInPlugInsURL.flatMap {
      try? FileManager.default.contentsOfDirectory(atPath: $0.path)
    } ?? []
    add("Widget extension", plugins.contains { $0.hasPrefix("SalaryWidget") }, plugins.joined(separator: ", "))
    widgetRows().forEach { rows.append($0) }
    add("Share extension", plugins.contains { $0.hasPrefix("BayitShare") })
    add("Siri / Shortcuts", NSClassFromString("BayitIntentsHook") != nil)
    add("Spotlight", CSSearchableIndex.isIndexingAvailable())
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      add("Live Activities", ActivityAuthorizationInfo().areActivitiesEnabled)
    }
    #endif
    let entitlements = Bundle.main.object(forInfoDictionaryKey: "NSUserActivityTypes") as? [String] ?? []
    add("Communication notifications", entitlements.contains("INSendMessageIntent"))
    // The objc bridge (SARuntime.m): a class by name, as an app's code finds it.
    add("Native bridge (objc)", NSClassFromString("SARuntime") != nil)
    let data = (try? JSONSerialization.data(withJSONObject: rows)) ?? Data("[]".utf8)
    // Ask every widget for fresh content, so running the check again a few
    // seconds later shows what they did just now.
    WidgetCenter.shared.reloadAllTimelines()
    return String(data: data, encoding: .utf8) ?? "[]"
  }

  // MARK: Live widget probe

  /// Every step the widget extension reports (targets/widget/WidgetLog.swift step()).
  private static let widgetSteps = [
    "launch", "list.start", "list.done",
    "salary.placeholder", "salary.start", "salary.read", "salary.data", "salary.done",
    "apps.start", "apps.done", "slot.start", "slot.done",
    "group.candidates", "group.lookup", "group.found", "group.none",
  ]
  private static let probeLock = NSLock()
  private static var probeSeen: [(String, Int)] = []
  private static var probeStart = Date()

  /// Asks every widget for new content and listens for `seconds` to which
  /// steps the extension reports. Answers "launch +120ms, salary.start +300ms, …"
  /// in order, or "" when the extension reported nothing at all.
  static func probeWidgets(seconds: Double, done: @escaping (String) -> Void) {
    let center = CFNotificationCenterGetDarwinNotifyCenter()
    let observer = UnsafeRawPointer(bitPattern: 0xB417)!
    probeLock.lock()
    probeSeen = []
    probeStart = Date()
    probeLock.unlock()
    for name in widgetSteps {
      CFNotificationCenterAddObserver(
        center, observer,
        { _, _, cfName, _, _ in
          guard let raw = cfName?.rawValue else { return }
          let full = raw as String
          let step = full.replacingOccurrences(of: "com.salarypro.widgetstep.", with: "")
          BayitSystem.probeLock.lock()
          let ms = Int(Date().timeIntervalSince(BayitSystem.probeStart) * 1000)
          if BayitSystem.probeSeen.count < 60 { BayitSystem.probeSeen.append((step, ms)) }
          BayitSystem.probeLock.unlock()
        },
        "com.salarypro.widgetstep.\(name)" as CFString, nil, .deliverImmediately)
    }
    WidgetCenter.shared.reloadAllTimelines()
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
      CFNotificationCenterRemoveEveryObserver(center, observer)
      probeLock.lock()
      let text = probeSeen.map { "\($0.0) +\($0.1)ms" }.joined(separator: "\n")
      probeLock.unlock()
      done(text)
    }
  }

  // MARK: Widget diagnostics

  /// Facts about the installed widget extension that only the phone knows,
  /// one per line: how it was signed, which widgets iOS has on screens, and
  /// whether a Live Activity can start (a 5 second test one).
  static func widgetDiagnostics(done: @escaping (String) -> Void) {
    var lines: [String] = []
    lines.append("App sign: " + signingSummary(of: Bundle.main.bundleURL, executable: Bundle.main.infoDictionary?["CFBundleExecutable"] as? String))
    if let plugins = Bundle.main.builtInPlugInsURL {
      let widget = plugins.appendingPathComponent("SalaryWidget.appex")
      let info = NSDictionary(contentsOf: widget.appendingPathComponent("Info.plist"))
      lines.append("Widget sign: " + signingSummary(of: widget, executable: info?["CFBundleExecutable"] as? String))
      lines.append("Widget id: \(info?["CFBundleIdentifier"] as? String ?? "?") v\(info?["CFBundleVersion"] as? String ?? "?")")
    }
    lines.append(liveActivityTest())
    WidgetCenter.shared.getCurrentConfigurations { result in
      switch result {
      case .success(let infos):
        let list = infos.map { "\($0.kind)/\($0.family.rawValue)" }.joined(separator: ", ")
        lines.append("On screens: \(infos.count)\(infos.isEmpty ? "" : " (" + list + ")")")
      case .failure(let error):
        lines.append("On screens: error \(error.localizedDescription)")
      }
      DispatchQueue.main.async { done(lines.joined(separator: "\n")) }
    }
  }

  /// "id TEAM.bundle · groups 1 · profile yes" from the entitlements inside
  /// the installed binary's signature, as the sideloading tool wrote them.
  private static func signingSummary(of bundle: URL, executable: String?) -> String {
    let profile = FileManager.default.fileExists(atPath: bundle.appendingPathComponent("embedded.mobileprovision").path)
    guard
      let name = executable,
      let data = try? Data(contentsOf: bundle.appendingPathComponent(name), options: .alwaysMapped)
    else { return "unreadable · profile \(profile ? "yes" : "no")" }
    // The entitlements are an XML plist near the end of the file.
    let marker = Data("application-identifier".utf8)
    guard
      let hit = data.range(of: marker, options: .backwards),
      let start = data.range(of: Data("<?xml".utf8), options: .backwards, in: data.startIndex..<hit.lowerBound),
      let end = data.range(of: Data("</plist>".utf8), in: hit.upperBound..<data.endIndex),
      let plist = try? PropertyListSerialization.propertyList(
        from: data.subdata(in: start.lowerBound..<end.upperBound), format: nil) as? [String: Any]
    else { return "no app id in signature · profile \(profile ? "yes" : "no")" }
    let id = plist["application-identifier"] as? String ?? "?"
    let groups = plist["com.apple.security.application-groups"] as? [String] ?? []
    return "id \(id) · groups \(groups.isEmpty ? "none" : groups.joined(separator: ",")) · profile \(profile ? "yes" : "no")"
  }

  /// Shows a test Live Activity on the lock screen for 30 seconds and says how that went.
  private static func liveActivityTest() -> String {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      let last = UserDefaults.standard.string(forKey: ShiftActivity.lastKey) ?? "never asked"
      let all = Activity<ShiftActivityAttributes>.activities.filter { $0.attributes.jobName != ShiftActivity.testName }
      let states = all.map { "\($0.activityState)" }.joined(separator: ", ")
      let seen = (UserDefaults.standard.stringArray(forKey: ShiftActivity.statesKey) ?? []).joined(separator: " · ")
      let head = "Shift timer: last \(last)" + (seen.isEmpty ? "" : "\nTimer states: \(seen)")
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return head + "\nLive Activity: turned off in Settings" }
      if !all.isEmpty { return head + "\nLive Activity: \(all.count) now (\(states))" }
      let now = Date()
      let state = ShiftActivityAttributes.ContentState(
        timerStart: now, clockStart: now, targetAt: nil, alertHours: nil, alertAt: nil)
      do {
        let activity = try Activity.request(
          attributes: ShiftActivityAttributes(jobName: ShiftActivity.testName),
          content: ActivityContent(state: state, staleDate: nil),
          pushType: nil)
        ShiftActivity.watch(activity, as: "test")
        // An app's own activity isn't shown while the app is open, so the test
        // stays on the lock screen for 30 seconds: ended now (nothing has to
        // run later), dismissed by iOS at that time.
        Task {
          await activity.end(
            ActivityContent(state: state, staleDate: nil),
            dismissalPolicy: .after(Date().addingTimeInterval(30)))
        }
        return head + "\nLive Activity: test started (lock the phone now, it stays 30s)"
      } catch {
        return head + "\nLive Activity: failed: \(error)"
      }
    }
    #endif
    return "Live Activity: not available"
  }

  /// What the widgets have to show, and what they last did (targets/widget/WidgetLog.swift).
  private static func widgetRows() -> [[String: Any]] {
    var rows: [[String: Any]] = []
    guard let defaults = SalarySharedGroup.defaults() else { return rows }
    let snapshot = defaults.string(forKey: SalarySharedGroup.snapshotKey)
    let feed = defaults.string(forKey: SalarySharedGroup.appWidgetsKey)
    let feedApps = feed
      .flatMap { $0.data(using: .utf8) }
      .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
      .flatMap { $0["apps"] as? [Any] }?.count ?? 0
    rows.append([
      "name": "Widget data", "ok": snapshot != nil, "always": true,
      "note": "salary: \(snapshot.map { "\($0.utf8.count) bytes" } ?? "none") · apps: \(feedApps) (\(feed?.utf8.count ?? 0) bytes)",
    ])
    let log = (defaults.array(forKey: "widgetLog") as? [[String: Any]]) ?? []
    guard !log.isEmpty else {
      rows.append(["name": "Widget ran", "ok": false, "always": true,
                   "note": "never: iOS hasn't asked the widgets for content. Run the check again in 10 seconds"])
      return rows
    }
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    let lines = log.suffix(8).reversed().map { line -> String in
      let at = (line["at"] as? Double).map { f.string(from: Date(timeIntervalSince1970: $0)) } ?? "?"
      return "\(at) \(line["widget"] as? String ?? "?"): \(line["result"] as? String ?? "?"), \(line["ms"] as? Int ?? 0) ms"
    }
    let slow = log.contains { ($0["ms"] as? Int ?? 0) > 1000 }
    rows.append(["name": "Widget ran", "ok": !slow, "always": true, "note": "\n" + lines.joined(separator: "\n")])
    return rows
  }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
enum AppActivity {
  private struct Payload: Decodable {
    let appId: String
    let name: String
    let emoji: String
    let color: String
    let link: String
    let title: String
    let subtitle: String?
    let value: String?
    let progress: Double?
    let timerStart: Date?
    let timerEnd: Date?
    let buttonLabel: String?
    let buttonLink: String?
  }

  static func set(appId: String, json: String?) -> Bool {
    let running = Activity<AppActivityAttributes>.activities.filter { $0.attributes.appId == appId }
    guard let json = json, let data = json.data(using: .utf8), let p = decode(data) else {
      end(running)
      return true
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
    let state = AppActivityAttributes.ContentState(
      title: p.title, subtitle: p.subtitle, value: p.value, progress: p.progress,
      timerStart: p.timerStart, timerEnd: p.timerEnd,
      buttonLabel: p.buttonLabel, buttonLink: p.buttonLink, color: p.color)
    if let current = running.first {
      end(Array(running.dropFirst()))
      if current.content.state != state {
        Task { await current.update(ActivityContent(state: state, staleDate: nil)) }
      }
      return true
    }
    let attributes = AppActivityAttributes(appId: p.appId, name: p.name, emoji: p.emoji, link: p.link)
    do {
      _ = try Activity.request(attributes: attributes, content: ActivityContent(state: state, staleDate: nil), pushType: nil)
      return true
    } catch {
      NSLog("BayitSystem: could not start a Live Activity for \(appId): \(error)")
      return false
    }
  }

  private static func end(_ activities: [Activity<AppActivityAttributes>]) {
    for a in activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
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

/// A tap on an app in iPhone search (Spotlight) opens it: the item's id is
/// the app's link, which goes through the same path as a home screen icon.
public class BayitSpotlightDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    // Every subscriber must answer, or the other ones never finish.
    restorationHandler(nil)
    guard userActivity.activityType == CSSearchableItemActionType,
          let link = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
          link.hasPrefix("salarypro://")
    else { return false }
    // Like Siri: left for בית to take (also when it is still starting).
    UserDefaults.standard.set(link, forKey: BayitSystem.pendingLinkKey)
    NotificationCenter.default.post(name: BayitSystem.pendingLinkNotice, object: nil)
    return true
  }
}
