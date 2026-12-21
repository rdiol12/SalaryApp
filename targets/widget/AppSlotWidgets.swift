// Each app's own entry in the phone's widget list ("מים", "הרגלים", …),
// next to the one "אפליקציות בית" widget that can show any app.
//
// A widget extension can't add widget kinds while it runs, so it has sixteen
// places (BayitApp1 … BayitApp16). בית gives every app one place and keeps
// it (an app that didn't make a widget shows its icon and name, and a tap
// opens it; appWidgets.js basicEntry) (src/bayit/engine/appSystem.js assignSlots), and writes
// which app is where to the App Group ("appIndex" → slots). Each place takes
// its name from that app. Places without an app are left out of the list.
//
// iOS reads the list of widgets when בית is installed or updated, so an app
// that got its widget after that shows up in the list after the next install;
// until then the "אפליקציות בית" widget shows it. Works from iOS 16.4.
import SwiftUI
import WidgetKit

enum AppSlots {
  /// Keep in step with WIDGET_SLOTS in src/bayit/engine/appSystem.js.
  static let count = 16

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

  static func configuration(_ slot: Int) -> some WidgetConfiguration {
    if slot == 1 { WidgetLog.step("list.start") }
    let started = Date()
    defer {
      WidgetLog.addListTime(slot, since: started)
      if slot == AppSlots.count { WidgetLog.step("list.done") }
    }
    // iOS builds the widget list from this for all sixteen places, so read
    // the App Group once here instead of three times.
    let used = slots()
    let app = used.first { $0.value == slot }.flatMap { place in
      AppWidgetFeed.load()?.apps.first { $0.id == place.key }
    }
    let name = app.map { [$0.emoji, $0.name].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ") } ?? "בית"
    // The first place with no app stays in the list as "the next app".
    let firstFree = (1...AppSlots.count).first { !Set(used.values).contains($0) }
    let spare = app == nil && firstFree == slot
    return StaticConfiguration(kind: "BayitApp\(slot)", provider: AppSlotProvider(slot: slot)) { entry in
      AppSlotView(entry: entry)
    }
    .configurationDisplayName(spare ? "האפליקציה הבאה" : name)
    .description(spare
      ? "יציג את האפליקציה הבאה בבית שתקבל ווידג׳ט."
      : "הווידג׳ט של \(app?.name ?? "האפליקציה") מתוך בית.")
    .supportedFamilies(app == nil && !spare ? [] : WidgetFamily.supported)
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
      MessageView(title: "עוד אין כאן אפליקציה", detail: "האפליקציה הבאה בבית שתקבל ווידג׳ט תופיע כאן. פותחים את בית כדי לעדכן.")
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
struct BayitApp5: Widget { var body: some WidgetConfiguration { AppSlots.configuration(5) } }
struct BayitApp6: Widget { var body: some WidgetConfiguration { AppSlots.configuration(6) } }
struct BayitApp7: Widget { var body: some WidgetConfiguration { AppSlots.configuration(7) } }
struct BayitApp8: Widget { var body: some WidgetConfiguration { AppSlots.configuration(8) } }
struct BayitApp9: Widget { var body: some WidgetConfiguration { AppSlots.configuration(9) } }
struct BayitApp10: Widget { var body: some WidgetConfiguration { AppSlots.configuration(10) } }
struct BayitApp11: Widget { var body: some WidgetConfiguration { AppSlots.configuration(11) } }
struct BayitApp12: Widget { var body: some WidgetConfiguration { AppSlots.configuration(12) } }
struct BayitApp13: Widget { var body: some WidgetConfiguration { AppSlots.configuration(13) } }
struct BayitApp14: Widget { var body: some WidgetConfiguration { AppSlots.configuration(14) } }
struct BayitApp15: Widget { var body: some WidgetConfiguration { AppSlots.configuration(15) } }
struct BayitApp16: Widget { var body: some WidgetConfiguration { AppSlots.configuration(16) } }

/// The places, in two groups of eight (a widget group takes at most ten).
struct AppSlotWidgets: WidgetBundle {
  var body: some Widget {
    BayitApp1()
    BayitApp2()
    BayitApp3()
    BayitApp4()
    BayitApp5()
    BayitApp6()
    BayitApp7()
    BayitApp8()
  }
}

struct AppSlotWidgetsMore: WidgetBundle {
  var body: some Widget {
    BayitApp9()
    BayitApp10()
    BayitApp11()
    BayitApp12()
    BayitApp13()
    BayitApp14()
    BayitApp15()
    BayitApp16()
  }
}
