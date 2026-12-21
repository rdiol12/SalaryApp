// NOT IN USE since PR 158: these per-app entries are not in the widget list
// (see SalaryWidgets in SalaryWidget.swift for why). Kept for when they can
// come back safely.
//
// Each app's own entry in the phone's widget list ("מים", "הרגלים", …),
// next to the one "אפליקציות בית" widget that can show any app.
//
// A widget extension can't add widget kinds while it runs, so it has sixteen
// places (BayitApp1 … BayitApp16). בית gives every app one place and keeps
// it (an app that didn't make a widget shows its icon and name, and a tap
// opens it; appWidgets.js basicEntry) (src/bayit/engine/appSystem.js assignSlots), and writes
// which app is where to the App Group ("appIndex" → slots). Each place takes
// its name from that app. Places without an app are left out of the list
// (and of the widget group: see AppSlots.shownCount).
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

  /// How many places are in the phone's widget list: every place up to the
  /// last one with an app, plus one more (kept as "the next app").
  ///
  /// The places after that are left out of the bundle altogether (see
  /// SalaryWidgetsMain). A place must never be a widget with no sizes
  /// (`supportedFamilies([])`): one such widget makes iOS drop every widget
  /// and Live Activity of the extension, which is what builds 1.12 to 1.18 did.
  static func shownCount() -> Int {
    let last = slots().values.filter { (1...count).contains($0) }.max() ?? 0
    return min(count, last + 1)
  }

  static func configuration(_ slot: Int) -> some WidgetConfiguration {
    let app = app(slot)
    let name = app.map { [$0.emoji, $0.name].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ") } ?? "בית"
    // A place with no app (or whose app has no widget yet) is "the next app".
    let spare = app == nil
    return StaticConfiguration(kind: "BayitApp\(slot)", provider: AppSlotProvider(slot: slot)) { entry in
      AppSlotView(entry: entry)
    }
    .configurationDisplayName(spare ? "האפליקציה הבאה" : name)
    .description(spare
      ? "יציג את האפליקציה הבאה בבית שתקבל ווידג׳ט."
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

/// The first N places, one group type per N. A widget group can't hold an
/// `if`, so the extension picks the group of the right length when it starts
/// (SalaryWidgetsMain).
struct AppSlotsUpTo1: WidgetBundle { var body: some Widget { BayitApp1() } }
struct AppSlotsUpTo2: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo1().body
    BayitApp2()
  }
}
struct AppSlotsUpTo3: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo2().body
    BayitApp3()
  }
}
struct AppSlotsUpTo4: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo3().body
    BayitApp4()
  }
}
struct AppSlotsUpTo5: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo4().body
    BayitApp5()
  }
}
struct AppSlotsUpTo6: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo5().body
    BayitApp6()
  }
}
struct AppSlotsUpTo7: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo6().body
    BayitApp7()
  }
}
struct AppSlotsUpTo8: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo7().body
    BayitApp8()
  }
}
struct AppSlotsUpTo9: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo8().body
    BayitApp9()
  }
}
struct AppSlotsUpTo10: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo9().body
    BayitApp10()
  }
}
struct AppSlotsUpTo11: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo10().body
    BayitApp11()
  }
}
struct AppSlotsUpTo12: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo11().body
    BayitApp12()
  }
}
struct AppSlotsUpTo13: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo12().body
    BayitApp13()
  }
}
struct AppSlotsUpTo14: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo13().body
    BayitApp14()
  }
}
struct AppSlotsUpTo15: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo14().body
    BayitApp15()
  }
}
struct AppSlotsUpTo16: WidgetBundle {
  var body: some Widget {
    AppSlotsUpTo15().body
    BayitApp16()
  }
}
