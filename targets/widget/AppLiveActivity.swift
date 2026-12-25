// A Live Activity for any app inside בית (AppActivityAttributes.swift): the
// app's icon and name, a title, a value, a progress bar and/or a timer the
// system counts, and one button that opens the app with an action.
// The app starts, updates and ends it with api.liveActivity.*.
import ActivityKit
import SwiftUI
import WidgetKit

private extension AppActivityAttributes.ContentState {
  var tint: Color { Color(hex: color) ?? Palette.accent }
}

/// The counting timer, up from timerStart or down to timerEnd.
struct AppActivityTimer: View {
  let state: AppActivityAttributes.ContentState

  var body: some View {
    if let end = state.timerEnd {
      Text(timerInterval: Date()...max(end, Date()), countsDown: true)
    } else if let start = state.timerStart {
      Text(start, style: .timer)
    } else {
      Text(state.value ?? "")
    }
  }

  static func shows(_ state: AppActivityAttributes.ContentState) -> Bool {
    state.timerEnd != nil || state.timerStart != nil || !(state.value ?? "").isEmpty
  }
}

/// The app's own icon (BayitAppIconView.swift): its emoji on its color, or
/// the activity's tint for activities started before the color was sent.
struct AppActivityBadge: View {
  let attributes: AppActivityAttributes
  let tint: String
  var size: CGFloat = 34

  var body: some View {
    BayitAppIcon(emoji: attributes.emoji, color: attributes.iconColor ?? tint, size: size)
  }
}

struct AppActivityButton: View {
  let state: AppActivityAttributes.ContentState

  var body: some View {
    if let label = state.buttonLabel, let s = state.buttonLink, let url = URL(string: s) {
      Link(destination: url) {
        Text(label)
          .font(.system(size: 14, weight: .bold))
          .foregroundColor(.white)
          .lineLimit(1)
          .padding(.horizontal, 14)
          .padding(.vertical, 7)
          .background(state.tint)
          .clipShape(Capsule())
      }
    }
  }
}

struct AppActivityLockView: View {
  let context: ActivityViewContext<AppActivityAttributes>

  var body: some View {
    let state = context.state
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 10) {
        AppActivityBadge(attributes: context.attributes, tint: state.color)
        VStack(alignment: .leading, spacing: 1) {
          Text(context.attributes.name)
            .font(.system(size: 12, weight: .semibold))
            .foregroundColor(.secondary)
            .lineLimit(1)
          Text(state.title)
            .font(.system(size: 16, weight: .bold))
            .lineLimit(1)
          if let sub = state.subtitle, !sub.isEmpty {
            Text(sub).font(.system(size: 13)).foregroundColor(.secondary).lineLimit(1)
          }
        }
        Spacer(minLength: 6)
        if AppActivityTimer.shows(state) {
          AppActivityTimer(state: state)
            .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
            .foregroundColor(state.tint)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 130, alignment: .trailing)
        }
      }
      if let p = state.progress {
        ProgressView(value: min(max(p, 0), 1)).tint(state.tint)
      }
      if state.buttonLabel != nil {
        HStack {
          Spacer()
          AppActivityButton(state: state)
        }
      }
    }
    .padding(14)
  }
}

struct AppLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AppActivityAttributes.self) { context in
      AppActivityLockView(context: context)
        .widgetURL(URL(string: context.attributes.link))
    } dynamicIsland: { context in
      let state = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 8) {
            AppActivityBadge(attributes: context.attributes, tint: state.color, size: 30)
            VStack(alignment: .leading, spacing: 1) {
              Text(context.attributes.name).font(.system(size: 12)).foregroundColor(.gray).lineLimit(1)
              Text(state.title).font(.system(size: 14, weight: .bold)).foregroundColor(.white).lineLimit(1)
            }
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if AppActivityTimer.shows(state) {
            AppActivityTimer(state: state)
              .font(.system(size: 24, weight: .bold, design: .rounded).monospacedDigit())
              .foregroundColor(state.tint)
              .multilineTextAlignment(.trailing)
              .frame(maxWidth: 120, alignment: .trailing)
              .padding(.trailing, 4)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 6) {
            if let p = state.progress {
              ProgressView(value: min(max(p, 0), 1)).tint(state.tint)
            }
            AppActivityButton(state: state)
          }
        }
      } compactLeading: {
        AppActivityBadge(attributes: context.attributes, tint: state.color, size: 22)
      } compactTrailing: {
        if AppActivityTimer.shows(state) {
          AppActivityTimer(state: state)
            .monospacedDigit()
            .foregroundColor(state.tint)
            .frame(maxWidth: 56)
        } else if let p = state.progress {
          ProgressView(value: min(max(p, 0), 1)).progressViewStyle(.circular).tint(state.tint)
        }
      } minimal: {
        AppActivityBadge(attributes: context.attributes, tint: state.color, size: 22)
      }
      .widgetURL(URL(string: context.attributes.link))
      .keylineTint(state.tint)
    }
  }
}
