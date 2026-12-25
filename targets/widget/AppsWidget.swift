// "אפליקציות בית": one home screen widget for any app inside בית.
//
// Each app describes its widget as data (src/bayit/engine/appWidgets.js),
// and בית writes all of them as one feed to the App Group under
// "appWidgets" whenever an app or its data changes. This widget only draws
// the feed. Long-press > Edit Widget lists every app in the feed, so an app
// that gets a widget shows up there by itself; nothing new is compiled.
// Needs iOS 17 (App Intent widget settings).
import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Feed

struct AppWidgetFeed: Decodable {
  struct Row: Decodable {
    let label: String
    let value: String
  }
  struct Item: Decodable {
    let type: String
    var text: String? = nil
    var color: String? = nil
    var muted: Bool? = nil
    var items: [Row]? = nil
    var value: Double? = nil
    var label: String? = nil
    var url: String? = nil
  }
  struct Sizes: Decodable {
    var small: [Item]? = nil
    var medium: [Item]? = nil
    var large: [Item]? = nil
  }
  struct Lock: Decodable {
    let label: String
    let value: String
    var progress: Double? = nil
  }
  struct App: Decodable {
    let id: String
    let name: String
    var emoji: String? = nil
    var color: String? = nil
    /// The icon's own background ("#RRGGBB"); color is the widget's accent.
    var iconColor: String? = nil
    /// A picture in BayitIconPictures.swift ("salary") instead of the emoji.
    var icon: String? = nil
    var background: String? = nil
    var link: String? = nil
    let sizes: Sizes
    var lock: Lock? = nil

    func items(for family: WidgetFamily) -> [Item] {
      switch family {
      case .systemSmall: return sizes.small ?? sizes.medium ?? []
      case .systemLarge, .systemExtraLarge: return sizes.large ?? sizes.medium ?? []
      default: return sizes.medium ?? sizes.small ?? []
      }
    }
  }

  var rtl: Bool? = nil
  let apps: [App]

  static let key = SalarySharedGroup.appWidgetsKey

  /// The feed בית last wrote. The widget list asks for it once per place
  /// (sixteen), so it is decoded again only when בית has written a new one.
  static func load() -> AppWidgetFeed? {
    guard let json = SalarySharedGroup.defaults()?.string(forKey: key) else { return nil }
    cacheLock.lock()
    defer { cacheLock.unlock() }
    if json == cachedJSON { return cachedFeed }
    let feed = json.data(using: .utf8).flatMap { try? JSONDecoder().decode(AppWidgetFeed.self, from: $0) }
    cachedJSON = json
    cachedFeed = feed
    return feed
  }

  private static let cacheLock = NSLock()
  private static var cachedJSON: String?
  private static var cachedFeed: AppWidgetFeed?

  static let preview = AppWidgetFeed(rtl: true, apps: [
    App(id: "preview", name: "מים", emoji: "💧", color: "#3E8ED0",
        sizes: Sizes(medium: [
          Item(type: "title", text: "מים היום"),
          Item(type: "value", text: "5 כוסות"),
          Item(type: "progress", value: 0.6, label: "יעד 8"),
        ]),
        lock: Lock(label: "מים", value: "5/8", progress: 0.6)),
  ])
}

extension Color {
  /// "#RRGGBB", or nil.
  init?(hex: String?) {
    guard let hex = hex, hex.count == 7, hex.hasPrefix("#"), let v = Int(hex.dropFirst(), radix: 16) else { return nil }
    self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
  }
}

// MARK: - Choosing the app (widget settings)

@available(iOSApplicationExtension 17.0, *)
struct BayitAppChoice: AppEntity {
  let id: String
  let name: String
  let emoji: String

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "אפליקציה"
  static var defaultQuery = BayitAppChoiceQuery()

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(emoji.isEmpty ? "" : emoji + " ")\(name)")
  }

  init(_ app: AppWidgetFeed.App) {
    id = app.id
    name = app.name
    emoji = app.emoji ?? ""
  }
}

/// The apps in the feed: whatever בית last wrote, so new apps appear by themselves.
///
/// Its name must differ from every App Intents type in the app itself
/// (targets/intents/BayitIntents.swift has its own BayitAppQuery). iOS reads
/// the app's and the widget's App Intents as one set; when both had a
/// BayitAppQuery (build 1.12 on), no בית widget showed in the home screen or
/// lock screen lists.
@available(iOSApplicationExtension 17.0, *)
struct BayitAppChoiceQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [BayitAppChoice] {
    let apps = AppWidgetFeed.load()?.apps ?? []
    return apps.filter { identifiers.contains($0.id) }.map(BayitAppChoice.init)
  }

  func suggestedEntities() async throws -> [BayitAppChoice] {
    (AppWidgetFeed.load()?.apps ?? []).map(BayitAppChoice.init)
  }

  func defaultResult() async -> BayitAppChoice? {
    AppWidgetFeed.load()?.apps.first.map(BayitAppChoice.init)
  }
}

@available(iOSApplicationExtension 17.0, *)
struct PickBayitAppIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "אפליקציה"
  static var description = IntentDescription("איזו אפליקציה מתוך בית להציג")

  @Parameter(title: "אפליקציה")
  var app: BayitAppChoice?
}

// MARK: - Timeline

enum AppsWidgetState {
  case ready(AppWidgetFeed.App, rtl: Bool)
  case noApps
  case noGroup
}

struct AppsEntry: TimelineEntry {
  let date: Date
  let state: AppsWidgetState
}

@available(iOSApplicationExtension 17.0, *)
struct AppsProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> AppsEntry {
    AppsEntry(date: Date(), state: .ready(AppWidgetFeed.preview.apps[0], rtl: true))
  }

  func snapshot(for configuration: PickBayitAppIntent, in context: Context) async -> AppsEntry {
    WidgetLog.step("apps.start")
    let started = Date()
    let entry = AppsEntry(date: Date(), state: state(for: configuration))
    WidgetLog.note("אפליקציות בית snapshot", entry.state.logName, since: started)
    WidgetLog.step("apps.done")
    if context.isPreview, case .noApps = entry.state { return placeholder(in: context) }
    return entry
  }

  func timeline(for configuration: PickBayitAppIntent, in context: Context) async -> Timeline<AppsEntry> {
    // בית reloads this widget whenever an app or its data changes.
    WidgetLog.step("apps.start")
    let started = Date()
    let entry = AppsEntry(date: Date(), state: state(for: configuration))
    WidgetLog.note("אפליקציות בית", entry.state.logName, since: started)
    WidgetLog.step("apps.done")
    return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(3600)))
  }

  private func state(for configuration: PickBayitAppIntent) -> AppsWidgetState {
    if SalarySharedGroup.resolve() == nil { return .noGroup }
    guard let feed = AppWidgetFeed.load(), !feed.apps.isEmpty else { return .noApps }
    let chosen = configuration.app.flatMap { c in feed.apps.first { $0.id == c.id } } ?? feed.apps[0]
    return .ready(chosen, rtl: feed.rtl ?? true)
  }
}

// MARK: - Views

struct AppWidgetItemView: View {
  let item: AppWidgetFeed.Item
  let app: AppWidgetFeed.App
  let accent: Color
  let family: WidgetFamily

  var body: some View {
    let tint = Color(hex: item.color) ?? accent
    switch item.type {
    case "title":
      HStack(spacing: 5) {
        BayitAppIcon(app: app, size: 18)
        Text(item.text ?? app.name)
          .font(.system(size: 13, weight: .semibold))
          .foregroundColor(Color(hex: item.color) ?? Palette.muted)
          .lineLimit(1)
      }
    case "value":
      Text(item.text ?? "")
        .font(.system(size: family == .systemSmall ? 28 : 30, weight: .bold, design: .rounded))
        .foregroundColor(tint)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
    case "text":
      Text(item.text ?? "")
        .font(.system(size: 13, weight: item.muted == true ? .regular : .medium))
        .foregroundColor(Color(hex: item.color) ?? (item.muted == true ? Palette.muted : Palette.text))
        .lineLimit(2)
        .minimumScaleFactor(0.8)
    case "stats":
      HStack(alignment: .top, spacing: 8) {
        ForEach(Array((item.items ?? []).enumerated()), id: \.offset) { _, row in
          VStack(alignment: .leading, spacing: 1) {
            Text(row.label).font(.system(size: 11)).foregroundColor(Palette.muted).lineLimit(1)
            Text(row.value).font(.system(size: 15, weight: .bold)).foregroundColor(Palette.text)
              .lineLimit(1).minimumScaleFactor(0.6)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
    case "list":
      VStack(spacing: 3) {
        ForEach(Array((item.items ?? []).enumerated()), id: \.offset) { _, row in
          HStack {
            Text(row.label).foregroundColor(Palette.text).lineLimit(1)
            Spacer(minLength: 6)
            Text(row.value).fontWeight(.semibold).foregroundColor(tint).lineLimit(1)
          }
          .font(.system(size: 13))
        }
      }
    case "progress":
      VStack(alignment: .leading, spacing: 3) {
        if let label = item.label, !label.isEmpty {
          Text(label).font(.system(size: 11)).foregroundColor(Palette.muted).lineLimit(1)
        }
        GeometryReader { geo in
          ZStack(alignment: .leading) {
            Capsule().fill(tint.opacity(0.18))
            Capsule().fill(tint).frame(width: max(6, geo.size.width * CGFloat(min(max(item.value ?? 0, 0), 1))))
          }
        }
        .frame(height: 7)
      }
    case "button":
      // A small widget is one tap target (its link is the first button).
      if family == .systemSmall {
        buttonLabel(tint)
      } else if let s = item.url, let url = URL(string: s) {
        Link(destination: url) { buttonLabel(tint) }
      }
    case "icon":
      BayitAppIcon(app: app, size: family == .systemSmall ? 44 : 52)
    case "spacer":
      Spacer(minLength: 0)
    default:
      EmptyView()
    }
  }

  private func buttonLabel(_ tint: Color) -> some View {
    Text(item.text ?? "")
      .font(.system(size: 13, weight: .bold))
      .foregroundColor(.white)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      .padding(.horizontal, 8)
      .padding(.vertical, 6)
      .frame(maxWidth: .infinity)
      .background(tint)
      .clipShape(Capsule())
  }
}

struct AppWidgetBody: View {
  let app: AppWidgetFeed.App
  let family: WidgetFamily

  var body: some View {
    let accent = Color(hex: app.color) ?? Palette.accent
    let items = app.items(for: family)
    let hasSpacer = items.contains { $0.type == "spacer" }
    VStack(alignment: .leading, spacing: family == .systemSmall ? 4 : 6) {
      ForEach(Array(items.enumerated()), id: \.offset) { _, item in
        AppWidgetItemView(item: item, app: app, accent: accent, family: family)
      }
      if !hasSpacer { Spacer(minLength: 0) }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// Where a tap on the widget goes: the small widget's first button, or the app.
  var tapURL: URL? {
    if family == .systemSmall, let b = app.items(for: family).first(where: { $0.type == "button" }), let u = b.url {
      return URL(string: u)
    }
    return app.link.flatMap { URL(string: $0) }
  }
}

@available(iOSApplicationExtension 17.0, *)
struct AppsWidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: AppsEntry

  var body: some View {
    switch entry.state {
    case .ready(let app, let rtl):
      let bg = Color(hex: app.background) ?? Palette.bg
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
          .widgetBackground(bg)
      }
    case .noApps:
      message("אין עדיין אפליקציה עם ווידג׳ט", "באפליקציות שבונים בבית אפשר להוסיף ווידג׳ט, והוא יופיע כאן.")
    case .noGroup:
      message("אין גישה לנתונים", "ההתקנה לא אפשרה שיתוף נתונים (App Group) בין בית לווידג׳ט.")
    }
  }

  @ViewBuilder private func message(_ title: String, _ detail: String) -> some View {
    if family.isAccessory {
      Text("בית").widgetBackground(.clear)
    } else {
      MessageView(title: title, detail: detail)
        .environment(\.layoutDirection, .rightToLeft)
        .widgetBackground(Palette.bg)
    }
  }

}

/// An app on the lock screen (also used by each app's own widget, AppSlotWidgets.swift).
struct AppLockView: View {
  let app: AppWidgetFeed.App
  let family: WidgetFamily

  var body: some View {
    let label = app.lock?.label ?? app.name
    let value = app.lock?.value ?? ""
    switch family {
    case .accessoryInline:
      // One line of text: the emoji stands for the icon here.
      Text([app.emoji ?? "", label, value].filter { !$0.isEmpty }.joined(separator: " "))
    case .accessoryCircular:
      if let p = app.lock?.progress {
        Gauge(value: min(max(p, 0), 1)) { BayitAppIcon(app: app, size: 12) } currentValueLabel: {
          Text(value).minimumScaleFactor(0.5)
        }
        .gaugeStyle(.accessoryCircular)
      } else if value.isEmpty {
        // No lock screen value: the app's icon.
        ZStack {
          AccessoryWidgetBackground()
          BayitAppIcon(app: app, size: 30)
        }
      } else {
        ZStack {
          AccessoryWidgetBackground()
          VStack(spacing: 1) {
            BayitAppIcon(app: app, size: 14)
            Text(value).font(.system(size: 13, weight: .bold)).minimumScaleFactor(0.5).lineLimit(1)
          }
          .padding(4)
        }
      }
    default:
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 4) {
          BayitAppIcon(app: app, size: 15)
          Text(label).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        }
        if !value.isEmpty {
          Text(value).font(.system(size: 20, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.6)
        }
        if let p = app.lock?.progress {
          ProgressView(value: min(max(p, 0), 1))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

@available(iOSApplicationExtension 17.0, *)
struct BayitAppsWidget: Widget {
  static let kind = "BayitApps"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: Self.kind, intent: PickBayitAppIntent.self, provider: AppsProvider()) { entry in
      AppsWidgetView(entry: entry)
    }
    .configurationDisplayName("אפליקציות בית")
    .description("הווידג׳ט של כל אפליקציה בבית. לוחצים לחיצה ארוכה ובוחרים איזו.")
    .supportedFamilies(WidgetFamily.supported)
  }
}
