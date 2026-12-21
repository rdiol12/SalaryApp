// The running shift's Live Activity (lock screen and Dynamic Island).
//
// This file is used twice, like SharedGroup.swift: the app starts, updates
// and ends the activity (SalaryWidgetBridge pod) and the widget extension
// draws it (the config plugin copies this file into ios/SalaryWidget).
// ActivityKit matches the two sides by this type's name and fields, so keep
// one copy only.
import Foundation
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.1, *)
struct ShiftActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// Counting up from here gives today's hours: the shift start minus the
    /// hours already logged earlier today (the same as the widget's timer).
    var timerStart: Date
    /// When the running shift was clocked in.
    var clockStart: Date
    /// When today's hours target is reached, or nil.
    var targetAt: Date?
    /// Hours the alert is set for and when it fires, or nil.
    var alertHours: Double?
    var alertAt: Date?
  }

  /// The job the shift is clocked in for ("" with a single job).
  var jobName: String

  /// The job name of the test activity that בית's phone check starts. The
  /// widget draws that one as plain text, to tell a drawing problem in the
  /// real timer from one in iOS.
  static let testJobName = "בדיקת הטלפון"
}
#endif
