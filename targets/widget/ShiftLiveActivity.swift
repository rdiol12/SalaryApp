// Live Activity for a running shift: today's hours counting live on the lock
// screen and in the Dynamic Island, from clock-in until clock-out. The app
// starts and ends it (modules/salary-widget, src/hooks/useWidgetSync.js);
// the system counts the timer, so it stays right while the app is closed.
//
// Styled like the app: the blue header gradient (theme.js gradients.accent),
// the white app badge with the pay icon, rounded numbers and soft pills.
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// The app's blue, as used by the header and buttons (src/shared/theme.js).
enum ShiftStyle {
  static let blue = Color(red: 0x3E / 255, green: 0x8E / 255, blue: 0xD0 / 255)
  static let blueDeep = Color(red: 0x25 / 255, green: 0x75 / 255, blue: 0xB0 / 255)
  static let blueNight = Color(red: 0x1B / 255, green: 0x5A / 255, blue: 0x8C / 255)
  /// accentLight, readable on the black Dynamic Island.
  static let blueLight = Color(red: 0x8C / 255, green: 0xC6 / 255, blue: 0xF2 / 255)
  static let live = Color(red: 0x5F / 255, green: 0xE0 / 255, blue: 0x84 / 255)
  static let payIcon = "wallet.pass.fill"
  /// The app's red (theme.js red), for the stop button.
  static let red = Color(red: 0xD9 / 255, green: 0x53 / 255, blue: 0x4F / 255)

  static let background = LinearGradient(
    colors: [blue, blueDeep, blueNight],
    startPoint: .topTrailing,
    endPoint: .bottomLeading
  )
}

struct ShiftLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ShiftActivityAttributes.self) { context in
      // Shows in בית's phone check that iOS asked for the drawing.
      let _ = WidgetLog.note("טיימר משמרת", context.attributes.jobName == ShiftActivityAttributes.testJobName ? "test" : "ok", since: Date())
      if context.attributes.jobName == ShiftActivityAttributes.testJobName {
        // The phone check's test: plain text only.
        Text("בדיקת הטלפון: הטיימר מצויר ✓")
          .font(.system(size: 17, weight: .bold))
          .foregroundColor(.white)
          .padding(20)
          .activityBackgroundTint(ShiftStyle.blueDeep)
      } else {
        ShiftLockScreenView(context: context)
          .environment(\.layoutDirection, .rightToLeft)
          .activityBackgroundTint(ShiftStyle.blueDeep)
          .activitySystemActionForegroundColor(.white)
          .widgetURL(WidgetLink.openApp)
      }
    } dynamicIsland: { context in
      if context.attributes.jobName == ShiftActivityAttributes.testJobName {
        // The phone check's test: plain text only, nothing of the real timer.
        return DynamicIsland {
          DynamicIslandExpandedRegion(.center) { Text("בדיקה ✓") }
        } compactLeading: {
          Text("✓")
        } compactTrailing: {
          Text("בדיקה")
        } minimal: {
          Text("✓")
        }
      }
      return ShiftIsland.real(context)
    }
  }
}

enum ShiftIsland {
  static func real(_ context: ActivityViewContext<ShiftActivityAttributes>) -> DynamicIsland {
    return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 8) {
            AppBadge(size: 30)
            VStack(alignment: .leading, spacing: 1) {
              Text(ShiftText.job(context.attributes))
                .font(.system(size: 14, weight: .bold, design: .rounded))
                .foregroundColor(.white)
                .lineLimit(1)
              LiveLabel(color: ShiftStyle.live)
            }
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          ShiftTimer(state: context.state)
            .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
            .foregroundColor(ShiftStyle.blueLight)
            .frame(maxWidth: 130, alignment: .trailing)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          ShiftDetails(state: context.state, bar: ShiftStyle.blueLight)
            .environment(\.layoutDirection, .rightToLeft)
            .padding(.top, 4)
        }
      } compactLeading: {
        Image(systemName: ShiftStyle.payIcon)
          .foregroundColor(ShiftStyle.blueLight)
      } compactTrailing: {
        ShiftTimer(state: context.state)
          .font(.system(size: 14, weight: .semibold, design: .rounded).monospacedDigit())
          .foregroundColor(ShiftStyle.blueLight)
          .frame(maxWidth: 64)
      } minimal: {
        Image(systemName: ShiftStyle.payIcon)
          .foregroundColor(ShiftStyle.blueLight)
      }
      .keylineTint(ShiftStyle.blue)
      .widgetURL(WidgetLink.openApp)

  }
}

enum ShiftText {
  /// The job's name, or the app's name with a single job.
  static func job(_ attributes: ShiftActivityAttributes) -> String {
    attributes.jobName.isEmpty ? "שכר" : attributes.jobName
  }
}

/// The app's icon: the pay symbol on a white rounded square.
struct AppBadge: View {
  let size: CGFloat

  var body: some View {
    RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
      .fill(Color.white)
      .frame(width: size, height: size)
      .overlay(
        Image(systemName: ShiftStyle.payIcon)
          .font(.system(size: size * 0.5, weight: .semibold))
          .foregroundColor(ShiftStyle.blue)
      )
      .shadow(color: Color.black.opacity(0.15), radius: 3, x: 0, y: 1)
  }
}

/// A green dot and "במשמרת".
struct LiveLabel: View {
  let color: Color

  var body: some View {
    HStack(spacing: 5) {
      Circle()
        .fill(color)
        .frame(width: 7, height: 7)
        .overlay(Circle().stroke(color.opacity(0.35), lineWidth: 3))
      Text("במשמרת")
        .font(.system(size: 12, weight: .semibold, design: .rounded))
        .foregroundColor(.white.opacity(0.85))
    }
  }
}

/// Today's hours, counting up (h:mm:ss).
struct ShiftTimer: View {
  let state: ShiftActivityAttributes.ContentState

  var body: some View {
    Text(timerInterval: state.timerStart...Date.distantFuture, countsDown: false)
      .multilineTextAlignment(.trailing)
      .environment(\.layoutDirection, .leftToRight)
  }
}

/// A small rounded chip: an icon and a short text.
struct InfoChip: View {
  let icon: String
  let text: String

  var body: some View {
    HStack(spacing: 4) {
      Image(systemName: icon).font(.system(size: 10, weight: .bold))
      Text(text).font(.system(size: 12, weight: .semibold, design: .rounded))
    }
    .foregroundColor(.white)
    .padding(.horizontal, 9)
    .padding(.vertical, 4)
    .background(Capsule().fill(Color.white.opacity(0.18)))
  }
}

/// "סיים" on iOS 17 and later: ends the shift (ShiftStopIntent.swift) and
/// saves it, without opening the app. Nothing on older iOS.
struct StopShiftButton: View {
  var body: some View {
    if #available(iOSApplicationExtension 17.0, *) {
      Button(intent: StopShiftIntent()) {
        HStack(spacing: 4) {
          Image(systemName: "stop.fill").font(.system(size: 10, weight: .bold))
          Text("סיים").font(.system(size: 13, weight: .bold, design: .rounded))
        }
        .foregroundColor(ShiftStyle.red)
        .padding(.horizontal, 12)
        .padding(.vertical, 5)
        .background(Capsule().fill(Color.white))
      }
      .buttonStyle(.plain)
    }
  }
}

/// Clock-in time, and a bar toward today's target when there is one.
struct ShiftDetails: View {
  let state: ShiftActivityAttributes.ContentState
  var bar: Color = .white

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let target = state.targetAt, target > state.timerStart {
        ProgressView(timerInterval: state.timerStart...target, countsDown: false) {
          EmptyView()
        } currentValueLabel: {
          EmptyView()
        }
        .tint(bar)
        .environment(\.layoutDirection, .leftToRight)
      }
      HStack(spacing: 6) {
        InfoChip(icon: "clock.fill", text: "התחלה \(Fmt.clock(state.clockStart))")
        if let note = note { InfoChip(icon: note.icon, text: note.text) }
        Spacer(minLength: 4)
        StopShiftButton()
      }
    }
  }

  private var note: (icon: String, text: String)? {
    if let target = state.targetAt { return ("flag.fill", "יעד \(Fmt.clock(target))") }
    if let at = state.alertAt, let hours = state.alertHours {
      return ("bell.fill", "\(Fmt.number(hours)) שעות ב-\(Fmt.clock(at))")
    }
    return nil
  }
}

struct ShiftLockScreenView: View {
  let context: ActivityViewContext<ShiftActivityAttributes>

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .center, spacing: 10) {
        AppBadge(size: 38)
        VStack(alignment: .leading, spacing: 2) {
          Text(ShiftText.job(context.attributes))
            .font(.system(size: 17, weight: .bold, design: .rounded))
            .foregroundColor(.white)
            .lineLimit(1)
          LiveLabel(color: ShiftStyle.live)
        }
        Spacer(minLength: 8)
        ShiftTimer(state: context.state)
          .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
          .foregroundColor(.white)
          .frame(maxWidth: 160, alignment: .trailing)
      }
      ShiftDetails(state: context.state)
    }
    .padding(16)
    .background(
      ZStack {
        ShiftStyle.background
        // A soft glow in the corner, like the app's glass cards.
        Circle()
          .fill(Color.white.opacity(0.10))
          .frame(width: 180, height: 180)
          .offset(x: 120, y: -70)
          .blur(radius: 2)
      }
    )
  }
}
