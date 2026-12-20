// "סיים משמרת" on the running shift's Live Activity (lock screen and
// Dynamic Island), iOS 17 and later.
//
// This file is used twice, like ShiftActivityAttributes.swift: the app
// (SalaryWidgetBridge pod) and the widget extension (the config plugin copies
// it into ios/SalaryWidget). A LiveActivityIntent runs in the app when the
// app has it, else in the extension, so perform() only does what works in
// both: it saves when the button was tapped in the App Group, ends the Live
// Activity, and rings a Darwin notification. The app's JS then takes the
// saved time (takePendingShiftEnd) and clocks out at it, right away when it
// is running and otherwise the next time it opens.
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(AppIntents)
import AppIntents
#endif

enum ShiftStopRequest {
  static let key = "pendingShiftEnd"
  static let darwinName = "com.salarypro.app.shiftStopRequested"
  /// Posted in the app's process when the Darwin notification arrives.
  static let notice = Notification.Name("SalaryShiftStopRequested")

  private static func stores() -> [UserDefaults] {
    var all = [UserDefaults.standard]
    if let group = SalarySharedGroup.defaults() { all.insert(group, at: 0) }
    return all
  }

  /// Remembers a stop tapped at `date`, and tells the app.
  static func save(_ date: Date) {
    let text = ISO8601DateFormatter().string(from: date)
    for store in stores() { store.set(text, forKey: key) }
    CFNotificationCenterPostNotification(
      CFNotificationCenterGetDarwinNotifyCenter(),
      CFNotificationName(darwinName as CFString), nil, nil, true)
  }

  /// The saved stop time (ISO 8601), once: it is cleared when read.
  static func take() -> String? {
    var found: String?
    for store in stores() {
      if found == nil { found = store.string(forKey: key) }
      store.removeObject(forKey: key)
    }
    return found
  }

  private final class Token {}
  private static let token = Token()
  private static var observing = false

  /// Turns the Darwin notification into `notice` in this process. Once.
  static func observe() {
    if observing { return }
    observing = true
    CFNotificationCenterAddObserver(
      CFNotificationCenterGetDarwinNotifyCenter(),
      Unmanaged.passUnretained(token).toOpaque(),
      { _, _, _, _, _ in
        DispatchQueue.main.async {
          NotificationCenter.default.post(name: ShiftStopRequest.notice, object: nil)
        }
      },
      darwinName as CFString, nil, .deliverImmediately)
  }
}

#if canImport(AppIntents) && canImport(ActivityKit)
@available(iOS 17.0, *)
struct StopShiftIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "סיים משמרת"
  static var description = IntentDescription("Ends the running shift and saves it.")
  static var isDiscoverable: Bool = false

  init() {}

  func perform() async throws -> some IntentResult {
    ShiftStopRequest.save(Date())
    for activity in Activity<ShiftActivityAttributes>.activities {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
    return .result()
  }
}
#endif
