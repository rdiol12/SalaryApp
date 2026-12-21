// Each app's own entry in the phone's widget list ("מים", "הרגלים", …),
// next to the one "אפליקציות בית" widget that can show any app.
//
// A widget extension can't add widget kinds while it runs, and its list of
// widgets must be the same on every launch (see SalaryWidgets in
// SalaryWidget.swift), so it has four fixed places (BayitApp1 … BayitApp4)
// that are always in the list. בית gives each app that made its own widget
// one place and keeps it (src/bayit/engine/appSystem.js assignSlots), and
// writes which app is where to the App Group ("appIndex" → slots). Each place
// takes its name from that app; a place without an app is "מקום פנוי". More
// apps than places: the rest are shown by the "אפליקציות בית" widget.
//
// iOS reads the names when בית is installed or updated, so an app that got
// its widget after that has its name in the list after the next install;
// its place already draws it. Works from iOS 16.4.
import SwiftUI
import WidgetKit

enum AppSlots {
  /// Keep in step with WIDGET_SLOTS in src/bayit/engine/appSystem.js.
  static let count = 4

  private struct Index: Decodable {
    var slots: [String: Int]? = nil
  }

  private static func slots() -> [String: Int] {
    guard
      let json = SalarySharedGroup.defaults()?.string(forKey: "appIndex"),
      let data = json.data(using: .utf8),
      let index = try? JSONDecoder().decode(Index.self, from: data)
    else { return [:] }
    return index.slots ?? [:]
  }

  /// The app id in this place, or nil.
  static func appId(_ slot: Int) -> String? {
    slots().first { $0.value == slot }?.key
  }

  static func app(_ slot: Int) -> AppWidgetFeed.App? {
    guard let id = appId(slot) else { return nil }
    return AppWidgetFeed.load()?.apps.first { $0.id == id }
  }

  static func entry(_ slot: Int) -> AppsEntry {
    if SalarySharedGroup.resolve() == nil { return AppsEntry(date: Date(), state: .noGroup) }
    guard let app = app(slot) else { return AppsEntry(date: Date(), state: .noApps) }
    return AppsEntry(date: Date(), state: .ready(app, rtl: AppWidgetFeed.load()?.rtl ?? true))
  }

  /// Every place is always in the list, with the normal sizes. Never hide
  /// one with `supportedFamilies([])` (iOS then drops every widget and Live
  /// Activity of the extension: builds 1.12 to 1.18), and never leave places
  /// out depending on data (that cost the shift's Live Activity: 1.9 to 1.9.2).
  static func configuration(_ slot: Int) -> some WidgetConfiguration {
    let app = app(slot)
    let name = app.map { [$0.emoji, $0.name].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ") } ?? "בית"
    // A place with no app is a free place.
    let spare = app == nil
    return StaticConfiguration(kind: "BayitApp\(slot)", provider: AppSlotProvider(slot: slot)) { entry in
      AppSlotView(entry: entry)
    }
    .configurationDisplayName(spare ? "מקום פנוי" : name)
    .description(spare
      ? "מקום פנוי לאפליקציה הבאה בבית שתבנה ווידג׳ט משלה."
      : "הווידג׳ט של \(app?.name ?? "האפליקציה") מתוך בית.")
    .supportedFamilies(WidgetFamily.supported)
  }
}

struct AppSlotProvider: TimelineProvider {
  let slot: Int

  func placeholder(in context: Context) -> AppsEntry {
    AppsEntry(date: Date(), state: .ready(AppSlots.app(slot) ?? AppWidgetFeed.preview.apps[0], rtl: true))
  }

  func getSnapshot(in context: Context, completion: @escaping (AppsEntry) -> Void) {
    WidgetLog.step("slot.start")
    let started = Date()
    let entry = AppSlots.entry(slot)
    WidgetLog.step("slot.done")
    WidgetLog.note("place \(slot) snapshot", entry.state.logName, since: started)
    if context.isPreview, case .noApps = entry.state { return completion(placeholder(in: context)) }
    completion(entry)
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<AppsEntry>) -> Void) {
    // בית reloads these whenever an app or its data changes.
    WidgetLog.step("slot.start")
    let started = Date()
    let entry = AppSlots.entry(slot)
    WidgetLog.step("slot.done")
    WidgetLog.note("place \(slot)", entry.state.logName, since: started)
    completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(3600))))
  }
}

/// Draws one app like the "אפליקציות בית" widget does (AppsWidget.swift).
struct AppSlotView: View {
  @Environment(\.widgetFamily) var family
  let entry: AppsEntry

  var body: some View {
    switch entry.state {
    case .ready(let app, let rtl):
      if family.isAccessory {
        AppLockView(app: app, family: family)
          .widgetURL(app.link.flatMap { URL(string: $0) })
          .environment(\.layoutDirection, rtl ? .rightToLeft : .leftToRight)
          .widgetBackground(.clear)
      } else {
        let content = AppWidgetBody(app: app, family: family)
        content
          .widgetURL(content.tapURL)
          .environment(\.layoutDirection, rtl ? .rightToLeft : .leftToRight)
          .widgetBackground(Color(hex: app.background) ?? Palette.bg)
      }
    case .noApps:
      MessageView(title: "עוד אין כאן אפליקציה", detail: "האפליקציה הבאה בבית שתבנה ווידג׳ט משלה תופיע כאן. פותחים את בית כדי לעדכן.")
        .environment(\.layoutDirection, .rightToLeft)
        .widgetBackground(Palette.bg)
    case .noGroup:
      MessageView(title: "אין גישה לנתונים", detail: "ההתקנה לא אפשרה שיתוף נתונים (App Group) בין בית לווידג׳ט.")
        .environment(\.layoutDirection, .rightToLeft)
        .widgetBackground(Palette.bg)
    }
  }
}

struct BayitApp1: Widget { var body: some WidgetConfiguration { AppSlots.configuration(1) } }
struct BayitApp2: Widget { var body: some WidgetConfiguration { AppSlots.configuration(2) } }
struct BayitApp3: Widget { var body: some WidgetConfiguration { AppSlots.configuration(3) } }
struct BayitApp4: Widget { var body: some WidgetConfiguration { AppSlots.configuration(4) } }
