// A Live Activity for any app inside בית (lock screen and Dynamic Island):
// a title, a value, a progress bar and/or a timer, and one button.
//
// Used twice, like ShiftActivityAttributes.swift: the app starts, updates
// and ends it (SalaryWidgetBridge pod, BayitSystem.swift), and the widget
// extension draws it (targets/widget/AppLiveActivity.swift). Keep one copy.
import Foundation
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.1, *)
struct AppActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var title: String
    var subtitle: String?
    var value: String?
    /// 0...1, or nil for no bar.
    var progress: Double?
    /// Counts up from timerStart, or down to timerEnd (the system draws it).
    var timerStart: Date?
    var timerEnd: Date?
    var buttonLabel: String?
    /// salarypro://app?id=..&action=..
    var buttonLink: String?
    /// "#RRGGBB"
    var color: String
  }

  var appId: String
  var name: String
  var emoji: String
  /// salarypro://app?id=..
  var link: String
  /// The app's icon color ("#RRGGBB"), so the lock screen and the Dynamic
  /// Island show the app's own icon. Optional: activities started by an
  /// older build don't have it.
  var iconColor: String? = nil
}
#endif
