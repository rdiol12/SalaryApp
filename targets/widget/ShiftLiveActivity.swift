// Live Activity for a running shift: today's hours counting live on the lock
// screen and in the Dynamic Island, from clock-in until clock-out. The app
// starts and ends it (modules/salary-widget, src/hooks/useWidgetSync.js);
// the system counts the timer, so it stays right while the app is closed.
//
// Styled like the app's cards (src/shared/theme.js): the card colour of the
// light or dark palette (following the phone), a green running timer like
// the clock bar in the app and the home screen widget, and soft tinted pills.
import ActivityKit
import AppIntents
import SwiftUI
import UIKit
import WidgetKit

/// The colours of one look. `auto` follows the phone's light or dark mode
/// (the lock screen card); `dark` is always the dark palette (the Dynamic
/// Island, which is always black).
struct ShiftTone {
  let card: Color
  let border: Color
  let text: Color
  let secondary: Color
  let accent: Color
  let accentLight: Color
  let green: Color
  let greenLight: Color
  let red: Color
  let redLight: Color
  /// Faint fill behind chips and the empty part of the bar (theme.js tintStrong).
  let tint: Color

  private static func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> UIColor {
    UIColor(
      red: CGFloat((hex >> 16) & 0xFF) / 255,
      green: CGFloat((hex >> 8) & 0xFF) / 255,
      blue: CGFloat(hex & 0xFF) / 255,
      alpha: alpha
    )
  }

  private static func pair(_ light: UIColor, _ dark: UIColor) -> Color {
    Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
  }

  /// theme.js lightPalette / darkPalette.
  static let auto = ShiftTone(
    card: pair(rgb(0xFFFFFF), rgb(0x1A2129)),
    border: pair(rgb(0xE1E7EF), rgb(0x2E3843)),
    text: pair(rgb(0x2B2F33), rgb(0xE6EAEE)),
    secondary: pair(rgb(0x6B7280), rgb(0xA3ADB9)),
    accent: pair(rgb(0x3E8ED0), rgb(0x5AA6E6)),
    accentLight: pair(rgb(0xD9ECFB), rgb(0x1B3348)),
    green: pair(rgb(0x2FA84F), rgb(0x3FC266)),
    greenLight: pair(rgb(0xE1F5E7), rgb(0x173524)),
    red: pair(rgb(0xD9534F), rgb(0xEF6B67)),
    redLight: pair(rgb(0xFBE4E3), rgb(0x3D1F1F)),
    tint: pair(rgb(0x000000, 0.06), rgb(0xFFFFFF, 0.08))
  )

  static let dark = ShiftTone(
    card: Color(rgb(0x1A2129)),
    border: Color(rgb(0x2E3843)),
    text: Color(rgb(0xE6EAEE)),
    secondary: Color(rgb(0xA3ADB9)),
    accent: Color(rgb(0x5AA6E6)),
    accentLight: Color(rgb(0x1B3348)),
    green: Color(rgb(0x3FC266)),
    greenLight: Color(rgb(0x173524)),
    red: Color(rgb(0xEF6B67)),
    redLight: Color(rgb(0x3D1F1F)),
    tint: Color(rgb(0xFFFFFF, 0.12))
  )
}

enum ShiftStyle {
  static let payIcon = "wallet.pass.fill"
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
          .activityBackgroundTint(ShiftTone.dark.card)
      } else {
        ShiftLockScreenView(context: context)
          .environment(\.layoutDirection, .rightToLeft)
          .activityBackgroundTint(ShiftTone.auto.card)
          .activitySystemActionForegroundColor(ShiftTone.auto.text)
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
            AppBadge(size: 30, tone: .dark)
            VStack(alignment: .leading, spacing: 2) {
              Text(ShiftText.job(context.attributes))
                .font(.system(size: 14, weight: .bold, design: .rounded))
                .foregroundColor(ShiftTone.dark.text)
                .lineLimit(1)
              LiveLabel(tone: .dark)
            }
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          ShiftTimer(state: context.state)
            .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
            .foregroundColor(ShiftTone.dark.green)
            .frame(maxWidth: 130, alignment: .trailing)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          ShiftDetails(state: context.state, tone: .dark)
            .environment(\.layoutDirection, .rightToLeft)
            .padding(.top, 4)
        }
      } compactLeading: {
        Image(systemName: ShiftStyle.payIcon)
          .foregroundColor(ShiftTone.dark.accent)
      } compactTrailing: {
        ShiftTimer(state: context.state)
          .font(.system(size: 14, weight: .semibold, design: .rounded).monospacedDigit())
          .foregroundColor(ShiftTone.dark.green)
          .frame(maxWidth: 64)
      } minimal: {
        Image(systemName: ShiftStyle.payIcon)
          .foregroundColor(ShiftTone.dark.accent)
      }
      .keylineTint(ShiftTone.dark.green)
      .widgetURL(WidgetLink.openApp)

  }
}

enum ShiftText {
  /// The job's name, or the app's name with a single job.
  static func job(_ attributes: ShiftActivityAttributes) -> String {
    attributes.jobName.isEmpty ? "שכר" : attributes.jobName
  }
}

/// The pay symbol on a soft blue rounded square, like the icon chips in the app.
struct AppBadge: View {
  let size: CGFloat
  var tone: ShiftTone = .auto

  var body: some View {
    RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
      .fill(tone.accentLight)
      .frame(width: size, height: size)
      .overlay(
        Image(systemName: ShiftStyle.payIcon)
          .font(.system(size: size * 0.5, weight: .semibold))
          .foregroundColor(tone.accent)
      )
  }
}

/// A green pill: a dot and "במשמרת".
struct LiveLabel: View {
  var tone: ShiftTone = .auto

  var body: some View {
    HStack(spacing: 5) {
      Circle()
        .fill(tone.green)
        .frame(width: 7, height: 7)
      Text("במשמרת")
        .font(.system(size: 12, weight: .bold, design: .rounded))
        .foregroundColor(tone.green)
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 2)
    .background(Capsule().fill(tone.greenLight))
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
  var tone: ShiftTone = .auto

  var body: some View {
    HStack(spacing: 4) {
      Image(systemName: icon).font(.system(size: 10, weight: .bold))
      Text(text).font(.system(size: 12, weight: .semibold, design: .rounded))
    }
    .foregroundColor(tone.secondary)
    .padding(.horizontal, 9)
    .padding(.vertical, 4)
    .background(Capsule().fill(tone.tint))
  }
}

/// "סיים" on iOS 17 and later: ends the shift (ShiftStopIntent.swift) and
/// saves it, without opening the app. Nothing on older iOS.
struct StopShiftButton: View {
  var tone: ShiftTone = .auto

  var body: some View {
    if #available(iOSApplicationExtension 17.0, *) {
      Button(intent: StopShiftIntent()) {
        HStack(spacing: 4) {
          Image(systemName: "stop.fill").font(.system(size: 10, weight: .bold))
          Text("סיים").font(.system(size: 13, weight: .bold, design: .rounded))
        }
        .foregroundColor(tone.red)
        .padding(.horizontal, 12)
        .padding(.vertical, 5)
        .background(Capsule().fill(tone.redLight))
      }
      .buttonStyle(.plain)
    }
  }
}

/// Clock-in time, and a bar toward today's target when there is one.
struct ShiftDetails: View {
  let state: ShiftActivityAttributes.ContentState
  var tone: ShiftTone = .auto

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let target = state.targetAt, target > state.timerStart {
        ProgressView(timerInterval: state.timerStart...target, countsDown: false) {
          EmptyView()
        } currentValueLabel: {
          EmptyView()
        }
        .tint(tone.green)
        .environment(\.layoutDirection, .leftToRight)
      }
      HStack(spacing: 6) {
        InfoChip(icon: "clock.fill", text: "התחלה \(Fmt.clock(state.clockStart))", tone: tone)
        if let note = note { InfoChip(icon: note.icon, text: note.text, tone: tone) }
        Spacer(minLength: 4)
        StopShiftButton(tone: tone)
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
            .foregroundColor(ShiftTone.auto.text)
            .lineLimit(1)
          LiveLabel()
        }
        Spacer(minLength: 8)
        ShiftTimer(state: context.state)
          .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
          .foregroundColor(ShiftTone.auto.green)
          .frame(maxWidth: 160, alignment: .trailing)
      }
      ShiftDetails(state: context.state)
    }
    .padding(16)
    .background(ShiftTone.auto.card)
  }
}
