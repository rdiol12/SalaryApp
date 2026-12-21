// Home screen widget: today's hours and this month's pay so far, with
// start/end shift buttons. A button opens the app with a salarypro://shift
// link; the app starts or ends the live clock exactly like the app icon's
// quick actions, saves the shift and rewrites this widget's data.
//
// The app writes a JSON snapshot to the shared App Group every time shifts,
// settings or the shift clock change (src/utils/widgetData.js). The widget
// only formats it; a running shift is counted live by the system timer.
import SwiftUI
import WidgetKit

// MARK: - Data

struct WidgetSnapshot: Decodable {
  struct Job: Decodable {
    let name: String
    let net: Double
    let hours: Double
    var today: Double? = nil  // this job's hours logged today
    let global: Bool
  }
  struct Target: Decodable {
    let hours: Double
    let reachAt: Date?
    let met: Bool
    var basis: String? = nil      // "weekly" / "monthly"
    var minimum: Double? = nil    // contract minimum for that period
    var worked: Double? = nil     // hours toward it before today
  }
  struct Alert: Decodable {
    let hours: Double
    let at: Date
  }
  /// Start/end shift button: a link that opens the app, which runs it.
  struct Action: Decodable {
    let title: String
    let url: String
    var link: URL? { URL(string: url) }
    var isEnd: Bool { url.contains("shift-end") }
  }
  /// A number card the user marked "show on the widget" in the app's
  /// screens editor: title and value, already formatted as text.
  struct Card: Decodable {
    let label: String
    let value: String
  }

  let date: String
  let todayHours: Double
  let clockStart: Date?
  let monthLabel: String
  let monthNet: Double
  let monthHours: Double
  var forecastNet: Double? = nil
  var weekHours: Double? = nil
  let jobs: [Job]
  let target: Target?
  let alert: Alert?
  let actions: [Action]?
  var card: Card? = nil

  /// The headline number: the user's card, or the month's net.
  func headlineLabel(_ fallback: String) -> String {
    if let c = card, !c.label.isEmpty { return c.label }
    return fallback
  }
  var headlineValue: String { card?.value ?? Fmt.money(monthNet) }

  static func load() -> WidgetSnapshot? {
    guard
      let json = SalarySharedGroup.defaults()?.string(forKey: SalarySharedGroup.snapshotKey),
      let data = json.data(using: .utf8)
    else { return nil }
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .custom { d in
      let s = try d.singleValueContainer().decode(String.self)
      let f = ISO8601DateFormatter()
      f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      if let date = f.date(from: s) { return date }
      f.formatOptions = [.withInternetDateTime]
      if let date = f.date(from: s) { return date }
      throw DecodingError.dataCorrupted(.init(codingPath: d.codingPath, debugDescription: s))
    }
    return try? decoder.decode(WidgetSnapshot.self, from: data)
  }

  /// The snapshot was made today (local time).
  func isFor(_ day: Date) -> Bool {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: day) == date
  }
}

enum WidgetState {
  case ready(WidgetSnapshot)
  case noData      // the app has not written yet
  case noGroup     // signing gave no shared App Group
}

struct SalaryEntry: TimelineEntry {
  let date: Date
  let state: WidgetState
  /// Medium widget page (WidgetPages.swift).
  var page: Int = WidgetPage.current
}

// MARK: - Timeline

struct SalaryProvider: TimelineProvider {
  func placeholder(in context: Context) -> SalaryEntry {
    WidgetLog.step("salary.placeholder")
    return SalaryEntry(date: Date(), state: .ready(.preview))
  }

  func getSnapshot(in context: Context, completion: @escaping (SalaryEntry) -> Void) {
    WidgetLog.step("salary.start")
    let started = Date()
    let state = currentState()
    WidgetLog.note("שעות ושכר snapshot", state.logName, since: started)
    WidgetLog.step("salary.done")
    if context.isPreview, !state.isReady {
      completion(placeholder(in: context))
    } else {
      completion(SalaryEntry(date: Date(), state: state))
    }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SalaryEntry>) -> Void) {
    WidgetLog.step("salary.start")
    let now = Date()
    let state = currentState()
    WidgetLog.note("שעות ושכר", state.logName, since: now)
    WidgetLog.step("salary.done")
    var dates = [now]
    // Redraw when the target or the alert hour is reached on a running shift.
    if case .ready(let s) = state, s.clockStart != nil {
      if let t = s.target?.reachAt, t > now { dates.append(t) }
      if let a = s.alert?.at, a > now { dates.append(a) }
    }
    let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86_400))
    dates = dates.filter { $0 < midnight }.sorted()
    let entries = dates.map { SalaryEntry(date: $0, state: state) }
    // At midnight "today" starts over.
    completion(Timeline(entries: entries, policy: .after(midnight)))
  }

  private func currentState() -> WidgetState {
    if SalarySharedGroup.resolve() == nil { return .noGroup }
    WidgetLog.step("salary.read")
    guard let s = WidgetSnapshot.load() else { return .noData }
    WidgetLog.step("salary.data")
    return .ready(s)
  }
}

// MARK: - Formatting

enum Fmt {
  static func hours(_ h: Double) -> String {
    let total = Int((h * 60).rounded())
    return String(format: "%d:%02d", total / 60, total % 60)
  }

  /// 8 -> "8", 8.5 -> "8.5"
  static func number(_ h: Double) -> String {
    h == h.rounded() ? String(Int(h)) : String(format: "%.1f", h)
  }

  static func clock(_ d: Date) -> String {
    let f = DateFormatter()
    f.dateFormat = "HH:mm"
    return f.string(from: d)
  }

  static func money(_ v: Double) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.maximumFractionDigits = 0
    f.locale = Locale(identifier: "he_IL")
    return "₪" + (f.string(from: NSNumber(value: v.rounded())) ?? String(Int(v)))
  }
}

enum WidgetLink {
  /// Tapping outside the buttons: open the app on the monthly summary.
  static let openApp = URL(string: "salarypro://open?view=stats")
}

enum Palette {
  static let accent = Color(red: 0x3E / 255, green: 0x8E / 255, blue: 0xD0 / 255)
  static let green = Color(red: 0x2F / 255, green: 0xA8 / 255, blue: 0x4F / 255)
  static let red = Color(red: 0xD9 / 255, green: 0x53 / 255, blue: 0x4F / 255)
  static let orange = Color(red: 0xF0 / 255, green: 0xAD / 255, blue: 0x4E / 255)
  static let muted = Color(red: 0x6B / 255, green: 0x72 / 255, blue: 0x80 / 255)
  static let text = Color(red: 0x2B / 255, green: 0x2F / 255, blue: 0x33 / 255)
  static let bg = Color.white
}

// MARK: - Views

struct TodayHoursView: View {
  let snapshot: WidgetSnapshot
  let now: Date
  let size: CGFloat

  var body: some View {
    let logged = snapshot.isFor(now) ? snapshot.todayHours : 0
    if let start = snapshot.clockStart {
      // Counts up from the shift start, plus hours already logged today.
      Text(start.addingTimeInterval(-logged * 3600), style: .timer)
        .font(.system(size: size, weight: .bold, design: .rounded).monospacedDigit())
        .foregroundColor(Palette.green)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .environment(\.layoutDirection, .leftToRight)
    } else {
      Text(Fmt.hours(logged))
        .font(.system(size: size, weight: .bold, design: .rounded))
        .foregroundColor(Palette.text)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .environment(\.layoutDirection, .leftToRight)
    }
  }
}

struct StatusLine: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    if let line = text {
      Text(line.0)
        .font(.system(size: 12, weight: .semibold))
        .foregroundColor(line.1)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
  }

  private var text: (String, Color)? {
    let today = snapshot.isFor(now)
    if let alert = snapshot.alert, snapshot.clockStart != nil {
      if alert.at <= now { return ("עברת \(Fmt.number(alert.hours)) שעות", Palette.orange) }
      if let t = snapshot.target, let reach = t.reachAt, reach > now, reach < alert.at {
        return ("יעד ב-\(Fmt.clock(reach))", Palette.accent)
      }
      return ("\(Fmt.number(alert.hours)) שעות ב-\(Fmt.clock(alert.at))", Palette.muted)
    }
    guard let t = snapshot.target, today || snapshot.clockStart != nil else { return nil }
    if t.met { return ("עמדת במינימום ✓", Palette.green) }
    if let reach = t.reachAt {
      return reach <= now ? ("הגעת ליעד ✓", Palette.green) : ("יעד ב-\(Fmt.clock(reach))", Palette.accent)
    }
    return ("יעד היום \(Fmt.hours(t.hours))", Palette.accent)
  }
}

struct ActionButton: View {
  let action: WidgetSnapshot.Action
  var compact = false

  var body: some View {
    HStack(spacing: 4) {
      Image(systemName: action.isEnd ? "stop.circle.fill" : "play.circle.fill")
      Text(action.title).lineLimit(1).minimumScaleFactor(0.7)
    }
    .font(.system(size: compact ? 12 : 13, weight: .bold))
    .foregroundColor(.white)
    .padding(.horizontal, 8)
    .padding(.vertical, 6)
    .frame(maxWidth: .infinity)
    .background(action.isEnd ? Palette.red : Palette.accent)
    .clipShape(Capsule())
  }
}

struct SmallView: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack(spacing: 4) {
        if snapshot.clockStart != nil {
          Circle().fill(Palette.green).frame(width: 7, height: 7)
        }
        Text(snapshot.clockStart != nil ? "במשמרת" : "היום")
          .font(.system(size: 13, weight: .semibold))
          .foregroundColor(Palette.muted)
      }
      TodayHoursView(snapshot: snapshot, now: now, size: 28)
      StatusLine(snapshot: snapshot, now: now)
      Spacer(minLength: 0)
      HStack(spacing: 4) {
        Text(snapshot.headlineLabel("נטו \(snapshot.monthLabel)"))
          .foregroundColor(Palette.muted)
        Text(snapshot.headlineValue)
          .fontWeight(.bold)
          .foregroundColor(Palette.accent)
          .environment(\.layoutDirection, .leftToRight)
      }
      .font(.system(size: 13))
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      // A small widget is one tap target: it runs the first button.
      if let action = snapshot.actions?.first {
        ActionButton(action: action, compact: true)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct MediumView: View {
  let snapshot: WidgetSnapshot
  let now: Date
  /// false when MediumPagedView draws the buttons with the page button.
  var showActions = true

  var body: some View {
    VStack(spacing: 8) {
      HStack(alignment: .top, spacing: 12) {
        VStack(alignment: .leading, spacing: 3) {
          HStack(spacing: 4) {
            if snapshot.clockStart != nil {
              Circle().fill(Palette.green).frame(width: 7, height: 7)
            }
            Text(snapshot.clockStart != nil ? "במשמרת" : "שעות היום")
              .font(.system(size: 13, weight: .semibold))
              .foregroundColor(Palette.muted)
          }
          TodayHoursView(snapshot: snapshot, now: now, size: 30)
          StatusLine(snapshot: snapshot, now: now)
        }
        .frame(maxWidth: .infinity, alignment: .leading)

        Rectangle().fill(Palette.muted.opacity(0.2)).frame(width: 1)

        VStack(alignment: .leading, spacing: 3) {
          Text(snapshot.headlineLabel("נטו \(snapshot.monthLabel) עד עכשיו"))
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(Palette.muted)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
          Text(snapshot.headlineValue)
            .font(.system(size: 24, weight: .bold, design: .rounded))
            .foregroundColor(Palette.accent)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .environment(\.layoutDirection, .leftToRight)
          if snapshot.jobs.isEmpty {
            Text("\(Fmt.hours(snapshot.monthHours)) שעות ב\(snapshot.monthLabel)")
              .font(.system(size: 12))
              .foregroundColor(Palette.muted)
          }
          ForEach(Array(snapshot.jobs.prefix(2).enumerated()), id: \.offset) { _, job in
            JobRow(job: job)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      if showActions {
        Spacer(minLength: 0)
        if let actions = snapshot.actions, !actions.isEmpty {
          HStack(spacing: 8) {
            ForEach(Array(actions.prefix(2).enumerated()), id: \.offset) { _, action in
              if let url = action.link {
                Link(destination: url) { ActionButton(action: action) }
              }
            }
          }
        }
      }
    }
  }
}

/// One job: its name, hours this month and net this month, the same for
/// every job. With showToday, also that job's hours logged today.
struct JobRow: View {
  let job: WidgetSnapshot.Job
  var size: CGFloat = 12
  var showToday = false

  var body: some View {
    HStack(spacing: 4) {
      Text(job.name).lineLimit(1)
      // Right beside the name: "משרד · היום 5:33".
      if showToday, let today = job.today, today > 0 {
        Text("·").foregroundColor(Palette.muted)
        Text("היום \(Fmt.hours(today))")
          .foregroundColor(Palette.accent)
      }
      Spacer(minLength: 4)
      Text("\(Fmt.hours(job.hours)) ש׳")
        .foregroundColor(Palette.muted)
        .environment(\.layoutDirection, .leftToRight)
      Text(Fmt.money(job.net))
        .fontWeight(.semibold)
        .environment(\.layoutDirection, .leftToRight)
    }
    .font(.system(size: size))
    .foregroundColor(Palette.text)
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }
}

/// Label above, value below: "השבוע" / "32:00".
struct StatTile: View {
  let title: String
  let value: String
  var color: Color = Palette.text

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title)
        .font(.system(size: 12))
        .foregroundColor(Palette.muted)
        .lineLimit(1)
      Text(value)
        .font(.system(size: 20, weight: .bold, design: .rounded))
        .foregroundColor(color)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .environment(\.layoutDirection, .leftToRight)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Progress toward the weekly/monthly contract minimum.
struct TargetProgress: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    if let t = snapshot.target, let minimum = t.minimum, minimum > 0 {
      let today = snapshot.isFor(now) ? snapshot.todayHours : 0
      let done = (t.worked ?? 0) + today
      VStack(alignment: .leading, spacing: 4) {
        HStack {
          Text(t.basis == "monthly" ? "מינימום חודשי" : "מינימום שבועי")
          Spacer()
          Text("\(Fmt.hours(done)) / \(Fmt.hours(minimum))")
            .environment(\.layoutDirection, .leftToRight)
        }
        .font(.system(size: 12))
        .foregroundColor(Palette.muted)
        ProgressView(value: min(done, minimum), total: minimum)
          .progressViewStyle(LinearProgressViewStyle(tint: done >= minimum ? Palette.green : Palette.accent))
      }
    }
  }
}

struct LargeView: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        VStack(alignment: .leading, spacing: 2) {
          HStack(spacing: 4) {
            if snapshot.clockStart != nil {
              Circle().fill(Palette.green).frame(width: 7, height: 7)
            }
            Text(snapshot.clockStart != nil ? "במשמרת" : "שעות היום")
              .font(.system(size: 13, weight: .semibold))
              .foregroundColor(Palette.muted)
          }
          TodayHoursView(snapshot: snapshot, now: now, size: 38)
        }
        Spacer()
        VStack(alignment: .trailing, spacing: 2) {
          Text(snapshot.headlineLabel("נטו \(snapshot.monthLabel) עד עכשיו"))
            .font(.system(size: 12))
            .foregroundColor(Palette.muted)
          Text(snapshot.headlineValue)
            .font(.system(size: 24, weight: .bold, design: .rounded))
            .foregroundColor(Palette.accent)
            .environment(\.layoutDirection, .leftToRight)
        }
      }
      StatusLine(snapshot: snapshot, now: now)
      TargetProgress(snapshot: snapshot, now: now)

      Rectangle().fill(Palette.muted.opacity(0.2)).frame(height: 1)

      HStack(spacing: 8) {
        StatTile(title: "השבוע", value: "\(Fmt.hours(snapshot.weekHours ?? 0))")
        StatTile(title: "שעות ב\(snapshot.monthLabel)", value: Fmt.hours(snapshot.monthHours))
        StatTile(
          title: "צפי לסוף החודש",
          value: Fmt.money(snapshot.forecastNet ?? snapshot.monthNet),
          color: Palette.accent)
      }

      if !snapshot.jobs.isEmpty {
        VStack(spacing: 4) {
          ForEach(Array(snapshot.jobs.prefix(3).enumerated()), id: \.offset) { _, job in
            JobRow(job: job, size: 13, showToday: true)
          }
        }
      }

      Spacer(minLength: 0)
      if let actions = snapshot.actions, !actions.isEmpty {
        HStack(spacing: 8) {
          ForEach(Array(actions.prefix(2).enumerated()), id: \.offset) { _, action in
            if let url = action.link {
              Link(destination: url) { ActionButton(action: action) }
            }
          }
        }
      }
    }
  }
}

// MARK: - Lock screen

@available(iOSApplicationExtension 16.0, *)
struct LockCircularView: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    let today = snapshot.isFor(now) ? snapshot.todayHours : 0
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Image(systemName: snapshot.clockStart != nil ? "record.circle" : "clock")
          .font(.system(size: 10, weight: .semibold))
        if let start = snapshot.clockStart {
          Text(start.addingTimeInterval(-today * 3600), style: .timer)
            .font(.system(size: 12, weight: .bold).monospacedDigit())
            .multilineTextAlignment(.center)
            .minimumScaleFactor(0.5)
        } else {
          Text(Fmt.hours(today))
            .font(.system(size: 16, weight: .bold, design: .rounded))
            .minimumScaleFactor(0.5)
        }
      }
      .padding(4)
    }
    .environment(\.layoutDirection, .leftToRight)
  }
}

@available(iOSApplicationExtension 16.0, *)
struct LockRectangularView: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    let today = snapshot.isFor(now) ? snapshot.todayHours : 0
    VStack(alignment: .leading, spacing: 1) {
      HStack(spacing: 4) {
        Text(snapshot.clockStart != nil ? "במשמרת" : "היום")
          .font(.system(size: 13, weight: .semibold))
        if let start = snapshot.clockStart {
          Text(start.addingTimeInterval(-today * 3600), style: .timer)
            .font(.system(size: 15, weight: .bold).monospacedDigit())
            .environment(\.layoutDirection, .leftToRight)
        } else {
          Text(Fmt.hours(today))
            .font(.system(size: 15, weight: .bold))
            .environment(\.layoutDirection, .leftToRight)
        }
      }
      StatusLine(snapshot: snapshot, now: now)
      Text("נטו \(snapshot.monthLabel) \(Fmt.money(snapshot.monthNet))")
        .font(.system(size: 13))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

@available(iOSApplicationExtension 16.0, *)
struct LockInlineView: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    let today = snapshot.isFor(now) ? snapshot.todayHours : 0
    if let start = snapshot.clockStart {
      Text("במשמרת ") + Text(start.addingTimeInterval(-today * 3600), style: .timer)
    } else {
      Text("\(Fmt.hours(today)) ש׳ · \(Fmt.money(snapshot.monthNet))")
    }
  }
}

struct MessageView: View {
  let title: String
  let detail: String
  var note: String? = nil

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text("SalaryPro")
        .font(.system(size: 13, weight: .semibold))
        .foregroundColor(Palette.accent)
      Text(title)
        .font(.system(size: 15, weight: .bold))
        .foregroundColor(Palette.text)
      Text(detail)
        .font(.system(size: 12))
        .foregroundColor(Palette.muted)
      Spacer(minLength: 0)
      if let note = note {
        // What signing gave the widget, to tell why the group is missing.
        Text(note)
          .font(.system(size: 10, design: .monospaced))
          .foregroundColor(Palette.muted)
          .lineLimit(3)
          .minimumScaleFactor(0.7)
          .environment(\.layoutDirection, .leftToRight)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct SalaryWidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: SalaryEntry

  var body: some View {
    if family.isAccessory {
      accessory
        .environment(\.layoutDirection, .rightToLeft)
        .widgetBackground(.clear)
    } else {
      content
        .environment(\.layoutDirection, .rightToLeft)
        .widgetBackground(Palette.bg)
    }
  }

  /// Lock screen: tapping opens the app (no start/end from the lock screen).
  @ViewBuilder private var accessory: some View {
    accessoryContent.widgetURL(WidgetLink.openApp)
  }

  @ViewBuilder private var accessoryContent: some View {
    if #available(iOSApplicationExtension 16.0, *) {
      switch entry.state {
      case .ready(let s):
        switch family {
        case .accessoryCircular: LockCircularView(snapshot: s, now: entry.date)
        case .accessoryInline: LockInlineView(snapshot: s, now: entry.date)
        default: LockRectangularView(snapshot: s, now: entry.date)
        }
      default:
        Text("SalaryPro")
      }
    } else {
      Text("SalaryPro")
    }
  }

  @ViewBuilder private var content: some View {
    switch entry.state {
    case .ready(let s):
      if family == .systemLarge {
        LargeView(snapshot: s, now: entry.date).padding(family.padding)
          .widgetURL(WidgetLink.openApp)
      } else if family == .systemMedium {
        MediumPagedView(snapshot: s, now: entry.date, page: entry.page).padding(family.padding)
          .widgetURL(WidgetLink.openApp)
      } else {
        SmallView(snapshot: s, now: entry.date).padding(family.padding)
          .widgetURL(s.actions?.first?.link)
      }
    case .noData:
      MessageView(title: "פתח את האפליקציה", detail: "הנתונים יופיעו כאן אחרי הפתיחה הראשונה.")
        .padding(family.padding)
    case .noGroup:
      MessageView(
        title: "אין גישה לנתונים",
        detail: "ההתקנה לא אפשרה שיתוף נתונים (App Group) בין האפליקציה לווידג׳ט.",
        note: SalarySharedGroup.diagnostics())
        .padding(family.padding)
    }
  }
}

extension WidgetFamily {
  var isAccessory: Bool {
    if #available(iOSApplicationExtension 16.0, *) {
      return self == .accessoryCircular || self == .accessoryRectangular || self == .accessoryInline
    }
    return false
  }

  static var supported: [WidgetFamily] {
    var families: [WidgetFamily] = [.systemSmall, .systemMedium, .systemLarge]
    if #available(iOSApplicationExtension 16.0, *) {
      families += [.accessoryCircular, .accessoryRectangular, .accessoryInline]
    }
    return families
  }

  // iOS 17 adds its own margins around the content.
  var padding: CGFloat {
    if #available(iOSApplicationExtension 17.0, *) { return 0 }
    return 14
  }
}

extension View {
  @ViewBuilder func widgetBackground(_ color: Color) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      containerBackground(for: .widget) { color }
    } else {
      background(color)
    }
  }
}

extension WidgetSnapshot {
  static let preview = WidgetSnapshot(
    date: "", todayHours: 6.5, clockStart: nil, monthLabel: "דצמבר",
    monthNet: 8240, monthHours: 92.5, forecastNet: 10_400, weekHours: 32, jobs: [],
    target: Target(hours: 8.4, reachAt: nil, met: false), alert: nil,
    actions: [Action(title: "התחל משמרת", url: "salarypro://shift?action=shift-start")])
}

// MARK: - Widget

/// Where the extension starts. It picks the widget group with as many app
/// places as are in use, because a group can't leave a widget out by itself
/// and a hidden widget (no sizes) makes iOS drop all the others.
@main
enum SalaryWidgetsMain {
  static func main() {
    // The first thing the extension runs: tells בית's phone check it started.
    WidgetLog.step("launch")
    switch AppSlots.shownCount() {
    case 0: SalaryWidgetsOnly.main()
    case 1: SalaryWidgets<AppSlotsUpTo1>.main()
    case 2: SalaryWidgets<AppSlotsUpTo2>.main()
    case 3: SalaryWidgets<AppSlotsUpTo3>.main()
    case 4: SalaryWidgets<AppSlotsUpTo4>.main()
    case 5: SalaryWidgets<AppSlotsUpTo5>.main()
    case 6: SalaryWidgets<AppSlotsUpTo6>.main()
    case 7: SalaryWidgets<AppSlotsUpTo7>.main()
    case 8: SalaryWidgets<AppSlotsUpTo8>.main()
    case 9: SalaryWidgets<AppSlotsUpTo9>.main()
    case 10: SalaryWidgets<AppSlotsUpTo10>.main()
    case 11: SalaryWidgets<AppSlotsUpTo11>.main()
    case 12: SalaryWidgets<AppSlotsUpTo12>.main()
    case 13: SalaryWidgets<AppSlotsUpTo13>.main()
    case 14: SalaryWidgets<AppSlotsUpTo14>.main()
    case 15: SalaryWidgets<AppSlotsUpTo15>.main()
    default: SalaryWidgets<AppSlotsUpTo16>.main()
    }
  }
}

/// בית's own widgets, when no app has a place in the widget list.
struct SalaryWidgetsOnly: WidgetBundle {
  var body: some Widget {
    SalaryWidget()
    ShiftLiveActivity()
    AppLiveActivity()
    if #available(iOSApplicationExtension 17.0, *) {
      BayitAppsWidget()
    }
  }
}

struct SalaryWidgets<Slots: WidgetBundle>: WidgetBundle {
  var body: some Widget {
    SalaryWidget()
    ShiftLiveActivity()
    // A Live Activity for any app inside בית (AppLiveActivity.swift).
    AppLiveActivity()
    // Every app's own widget (AppsWidget.swift): iOS 17 and later.
    if #available(iOSApplicationExtension 17.0, *) {
      BayitAppsWidget()
    }
    // Each app's own entry in the widget list (AppSlotWidgets.swift).
    Slots().body
  }
}

struct SalaryWidget: Widget {
  let kind = "SalaryWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: SalaryProvider()) { entry in
      SalaryWidgetView(entry: entry)
    }
    .configurationDisplayName("שעות ושכר")
    .description("שעות היום והשבוע, הנטו של החודש וצפי לסופו, והתחלה וסיום של משמרת.")
    .supportedFamilies(WidgetFamily.supported)
  }
}
