// Pages of the medium widget. iOS widgets can't be swiped, so on iOS 17+ a
// small button (an App Intent that runs without opening the app) flips
// between: today, the month by job, and the target and forecast.
// Older iOS shows the first page only.
import AppIntents
import SwiftUI
import WidgetKit

enum WidgetPage {
  static let count = 3
  private static let key = "widgetPage"

  private static var store: UserDefaults {
    SalarySharedGroup.defaults() ?? .standard
  }

  static var current: Int {
    let page = store.integer(forKey: key)
    return (0..<count).contains(page) ? page : 0
  }

  static func advance() {
    store.set((current + 1) % count, forKey: key)
  }
}

@available(iOSApplicationExtension 17.0, *)
struct NextWidgetPageIntent: AppIntent {
  static var title: LocalizedStringResource = "Next widget page"
  static var isDiscoverable: Bool = false

  func perform() async throws -> some IntentResult {
    WidgetPage.advance()
    return .result()
  }
}

/// Page dots plus an arrow; tapping it shows the next page.
struct PageButton: View {
  let page: Int

  var body: some View {
    if #available(iOSApplicationExtension 17.0, *) {
      Button(intent: NextWidgetPageIntent()) { label }
        .buttonStyle(.plain)
    }
  }

  private var label: some View {
    HStack(spacing: 3) {
      ForEach(0..<WidgetPage.count, id: \.self) { i in
        Circle()
          .fill(i == page ? Palette.accent : Palette.muted.opacity(0.35))
          .frame(width: 5, height: 5)
      }
      Image(systemName: "chevron.left")
        .font(.system(size: 11, weight: .bold))
        .foregroundColor(Palette.accent)
    }
    .padding(.horizontal, 9)
    .padding(.vertical, 8)
    .background(Palette.accent.opacity(0.12))
    .clipShape(Capsule())
  }
}

/// Start/end buttons with the page button beside them.
struct MediumBottomBar: View {
  let snapshot: WidgetSnapshot
  let page: Int

  var body: some View {
    HStack(spacing: 8) {
      if let actions = snapshot.actions, !actions.isEmpty {
        ForEach(Array(actions.prefix(2).enumerated()), id: \.offset) { _, action in
          if let url = action.link {
            Link(destination: url) { ActionButton(action: action) }
          }
        }
      } else {
        Spacer(minLength: 0)
      }
      PageButton(page: page)
    }
  }
}

struct MediumPagedView: View {
  let snapshot: WidgetSnapshot
  let now: Date
  let page: Int

  var body: some View {
    VStack(spacing: 8) {
      switch page {
      case 1: MediumJobsPage(snapshot: snapshot)
      case 2: MediumTargetPage(snapshot: snapshot, now: now)
      default: MediumView(snapshot: snapshot, now: now, showActions: false)
      }
      Spacer(minLength: 0)
      MediumBottomBar(snapshot: snapshot, page: page)
    }
  }
}

/// Page 2: hours and net of every job, and the total to the bank.
struct MediumJobsPage: View {
  let snapshot: WidgetSnapshot

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("\(snapshot.monthLabel) לפי עבודה")
        .font(.system(size: 13, weight: .semibold))
        .foregroundColor(Palette.muted)
      ForEach(Array(snapshot.jobs.prefix(3).enumerated()), id: \.offset) { _, job in
        JobRow(job: job, size: 13)
      }
      Rectangle().fill(Palette.muted.opacity(0.2)).frame(height: 1)
      HStack(spacing: 4) {
        Text("סה״כ לבנק").lineLimit(1)
        Spacer(minLength: 4)
        Text("\(Fmt.hours(snapshot.monthHours)) ש׳")
          .foregroundColor(Palette.muted)
          .environment(\.layoutDirection, .leftToRight)
        Text(Fmt.money(snapshot.monthNet))
          .fontWeight(.bold)
          .foregroundColor(Palette.accent)
          .environment(\.layoutDirection, .leftToRight)
      }
      .font(.system(size: 14, weight: .semibold))
      .foregroundColor(Palette.text)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Page 3: contract minimum, this week's hours and the month-end forecast.
struct MediumTargetPage: View {
  let snapshot: WidgetSnapshot
  let now: Date

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if snapshot.target?.minimum != nil {
        TargetProgress(snapshot: snapshot, now: now)
      } else {
        StatusLine(snapshot: snapshot, now: now)
      }
      HStack(spacing: 8) {
        StatTile(title: "השבוע", value: Fmt.hours(snapshot.weekHours ?? 0))
        StatTile(title: "שעות ב\(snapshot.monthLabel)", value: Fmt.hours(snapshot.monthHours))
        StatTile(
          title: "צפי לסוף החודש",
          value: Fmt.money(snapshot.forecastNet ?? snapshot.monthNet),
          color: Palette.accent)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
