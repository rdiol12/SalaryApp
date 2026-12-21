// Siri and Shortcuts for the apps inside בית: "פתח את מים בבית", and each
// app's own actions (api.actions.set), as Shortcuts actions and Siri phrases.
//
// This file is part of the app itself (plugins/withAppIntents.js adds it to
// the app target), because iOS only finds App Intents there. It reads the
// list of apps that בית keeps in its own settings ("bayit.appIndex", written
// by modules/salary-widget BayitSystem.swift), so a new app is offered
// without a new build. Opening goes through a link that בית takes when it
// comes up (the same path as a home screen icon).
import AppIntents
import Foundation

private struct BayitIndex: Decodable {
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
    var link: String? = nil
  }
  let apps: [App]

  static func load() -> [App] {
    guard
      let json = UserDefaults.standard.string(forKey: "bayit.appIndex"),
      let data = json.data(using: .utf8),
      let index = try? JSONDecoder().decode(BayitIndex.self, from: data)
    else { return [] }
    return index.apps
  }
}

private func appLink(_ id: String, _ action: String? = nil) -> String {
  let enc = { (s: String) in s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }
  return "salarypro://app?id=\(enc(id))" + (action.map { "&action=\(enc($0))" } ?? "")
}

/// Leaves the link for בית, which opens it as soon as it is up.
private func openInBayit(_ link: String) {
  UserDefaults.standard.set(link, forKey: "bayit.pendingLink")
  NotificationCenter.default.post(name: Notification.Name("BayitPendingLink"), object: nil)
}

// MARK: - Apps

@available(iOS 16.0, *)
struct BayitAppEntity: AppEntity {
  let id: String
  let name: String
  let emoji: String

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "אפליקציה בבית"
  static var defaultQuery = BayitAppQuery()

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(emoji.isEmpty ? "" : emoji + " ")\(name)")
  }

  fileprivate init(_ app: BayitIndex.App) {
    id = app.id
    name = app.name
    emoji = app.emoji ?? ""
  }
}

@available(iOS 16.0, *)
struct BayitAppQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [BayitAppEntity] {
    BayitIndex.load().filter { identifiers.contains($0.id) }.map(BayitAppEntity.init)
  }

  func entities(matching string: String) async throws -> [BayitAppEntity] {
    let q = string.lowercased()
    return BayitIndex.load().filter { $0.name.lowercased().contains(q) }.map(BayitAppEntity.init)
  }

  func suggestedEntities() async throws -> [BayitAppEntity] {
    BayitIndex.load().map(BayitAppEntity.init)
  }
}

/// What a home screen shortcut keeps: the app's label as plain text
/// ("💰 שכר"). Shortcuts keeps text as is, so running the shortcut never
/// looks the app up again (a saved app entity was looked up on every run,
/// and when that came back empty Shortcuts asked for the app each time).
private func appLabels() -> [(label: String, app: BayitIndex.App)] {
  var seen: [String: Int] = [:]
  return BayitIndex.load().map { app in
    let base = (app.emoji ?? "").isEmpty ? app.name : "\(app.emoji!) \(app.name)"
    seen[base, default: 0] += 1
    let n = seen[base]!
    return (n > 1 ? "\(base) (\(n))" : base, app)
  }
}

/// The app a label stands for: its label, its id, or its name.
private func appIdFor(_ text: String) -> String {
  let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
  let list = appLabels()
  if let hit = list.first(where: { $0.label == t }) { return hit.app.id }
  if let hit = list.first(where: { $0.app.id == t }) { return hit.app.id }
  if let hit = list.first(where: { $0.app.name == t }) { return hit.app.id }
  if t == "שכר" || t.lowercased() == "salary" { return "salary" }
  return t
}

@available(iOS 16.0, *)
struct BayitAppLabels: DynamicOptionsProvider {
  func results() async throws -> [String] {
    appLabels().map { $0.label }
  }
}

/// The action for home screen icons: pick the app once, it stays picked.
@available(iOS 16.0, *)
struct OpenBayitAppByNameIntent: AppIntent {
  static var title: LocalizedStringResource = "פתיחת אפליקציה בבית"
  static var description = IntentDescription("פותח אפליקציה מתוך בית. מתאים לאייקון במסך הבית.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "אפליקציה", optionsProvider: BayitAppLabels())
  var app: String

  static var parameterSummary: some ParameterSummary {
    Summary("פתיחת \(\.$app)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    openInBayit(appLink(appIdFor(app)))
    return .result()
  }
}

/// For Siri ("פתח את מים בבית"): the app as an entity Siri can match by name.
@available(iOS 16.0, *)
struct OpenBayitAppIntent: AppIntent {
  static var title: LocalizedStringResource = "פתיחת אפליקציה בבית (סירי)"
  static var description = IntentDescription("פותח אפליקציה מתוך בית.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "אפליקציה")
  var app: BayitAppEntity

  static var parameterSummary: some ParameterSummary {
    Summary("פתיחת \(\.$app)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    openInBayit(appLink(app.id))
    return .result()
  }
}

// MARK: - Actions of apps

@available(iOS 16.0, *)
struct BayitActionEntity: AppEntity {
  /// "<appId>\n<actionId>"
  let id: String
  let title: String
  let appName: String
  let emoji: String

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "פעולה באפליקציה"
  static var defaultQuery = BayitActionQuery()

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(title)", subtitle: "\(emoji.isEmpty ? "" : emoji + " ")\(appName)")
  }

  var appId: String { String(id.split(separator: "\n", maxSplits: 1).first ?? "") }
  var actionId: String { String(id.split(separator: "\n", maxSplits: 1).dropFirst().first ?? "") }

  fileprivate static func all() -> [BayitActionEntity] {
    BayitIndex.load().flatMap { app in
      (app.actions ?? []).map {
        BayitActionEntity(id: "\(app.id)\n\($0.id)", title: $0.title, appName: app.name, emoji: app.emoji ?? "")
      }
    }
  }
}

@available(iOS 16.0, *)
struct BayitActionQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [BayitActionEntity] {
    BayitActionEntity.all().filter { identifiers.contains($0.id) }
  }

  func entities(matching string: String) async throws -> [BayitActionEntity] {
    let q = string.lowercased()
    return BayitActionEntity.all().filter { $0.title.lowercased().contains(q) || $0.appName.lowercased().contains(q) }
  }

  func suggestedEntities() async throws -> [BayitActionEntity] {
    BayitActionEntity.all()
  }
}

@available(iOS 16.0, *)
struct RunBayitActionIntent: AppIntent {
  static var title: LocalizedStringResource = "פעולה באפליקציה של בית"
  static var description = IntentDescription("פותח אפליקציה מתוך בית עם אחת הפעולות שלה.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "פעולה")
  var action: BayitActionEntity

  static var parameterSummary: some ParameterSummary {
    Summary("\(\.$action)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    openInBayit(appLink(action.appId, action.actionId))
    return .result()
  }
}

// MARK: - Siri phrases

@available(iOS 16.0, *)
struct BayitShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OpenBayitAppIntent(),
      phrases: [
        "פתח את \(\.$app) ב\(.applicationName)",
        "Open \(\.$app) in \(.applicationName)",
      ]
    )
    AppShortcut(
      intent: RunBayitActionIntent(),
      phrases: [
        "\(\.$action) ב\(.applicationName)",
        "\(\.$action) in \(.applicationName)",
      ]
    )
  }
}

/// Called by the app's module (BayitSystem.swift) by name, after the list of
/// apps changes, so Siri learns the new names.
@objc(BayitIntentsHook)
final class BayitIntentsHook: NSObject {
  @objc static func refresh() {
    if #available(iOS 16.0, *) {
      BayitShortcuts.updateAppShortcutParameters()
    }
  }
}
