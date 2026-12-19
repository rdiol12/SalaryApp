// Live Activity for a running shift: today's hours counting live on the lock
// screen and in the Dynamic Island, from clock-in until clock-out. The app
// starts and ends it (modules/salary-widget, src/hooks/useWidgetSync.js);
// the system counts the timer, so it stays right while the app is closed.
import ActivityKit
import SwiftUI
import WidgetKit

struct ShiftLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ShiftActivityAttributes.self) { context in
      ShiftLockScreenView(context: context)
        .environment(\.layoutDirection, .rightToLeft)
        .activityBackgroundTint(Color.black.opacity(0.55))
        .activitySystemActionForegroundColor(.white)
        .widgetURL(WidgetLink.openApp)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label {
            Text(ShiftText.title(context.attributes)).lineLimit(1)
          } icon: {
            Image(systemName: "record.circle").foregroundColor(Palette.green)
          }
          .font(.system(size: 14, weight: .semibold))
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          ShiftTimer(state: context.state)
            .font(.system(size: 22, weight: .bold).monospacedDigit())
            .foregroundColor(Palette.green)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          ShiftDetails(state: context.state)
            .environment(\.layoutDirection, .rightToLeft)
        }
      } compactLeading: {
        Image(systemName: "record.circle").foregroundColor(Palette.green)
      } compactTrailing: {
        ShiftTimer(state: context.state)
          .font(.system(size: 14, weight: .semibold).monospacedDigit())
          .foregroundColor(Palette.green)
          .frame(maxWidth: 64)
      } minimal: {
        Image(systemName: "record.circle").foregroundColor(Palette.green)
      }
      .widgetURL(WidgetLink.openApp)
    }
  }
}

enum ShiftText {
  static func title(_ attributes: ShiftActivityAttributes) -> String {
    attributes.jobName.isEmpty ? "במשמרת" : "במשמרת · \(attributes.jobName)"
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

/// Clock-in time, and a bar toward today's target when there is one.
struct ShiftDetails: View {
  let state: ShiftActivityAttributes.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if let target = state.targetAt, target > state.timerStart {
        ProgressView(timerInterval: state.timerStart...target, countsDown: false) {
          EmptyView()
        } currentValueLabel: {
          EmptyView()
        }
        .tint(Palette.green)
        .environment(\.layoutDirection, .leftToRight)
      }
      HStack {
        Text("התחלה \(Fmt.clock(state.clockStart))")
        Spacer()
        if let note = note { Text(note) }
      }
      .font(.system(size: 13))
      .foregroundColor(.white.opacity(0.75))
    }
  }

  private var note: String? {
    if let target = state.targetAt { return "יעד ב-\(Fmt.clock(target))" }
    if let at = state.alertAt, let hours = state.alertHours {
      return "\(Fmt.number(hours)) שעות ב-\(Fmt.clock(at))"
    }
    return nil
  }
}

struct ShiftLockScreenView: View {
  let context: ActivityViewContext<ShiftActivityAttributes>

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        Label {
          Text(ShiftText.title(context.attributes)).lineLimit(1)
        } icon: {
          Image(systemName: "record.circle").foregroundColor(Palette.green)
        }
        .font(.system(size: 15, weight: .semibold))
        .foregroundColor(.white)
        Spacer()
        ShiftTimer(state: context.state)
          .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
          .foregroundColor(Palette.green)
          .frame(maxWidth: 150, alignment: .trailing)
      }
      ShiftDetails(state: context.state)
    }
    .padding(16)
  }
}
