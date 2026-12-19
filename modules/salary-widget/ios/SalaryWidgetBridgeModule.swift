import ExpoModulesCore
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Lets the app hand the home screen widget its data.
public class SalaryWidgetBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SalaryWidgetBridge")

    /// Stores the snapshot (JSON) where the widget reads it and refreshes the
    /// widget. Returns false when there is no shared App Group to write to.
    Function("setSnapshot") { (json: String) -> Bool in
      guard let defaults = SalarySharedGroup.defaults() else { return false }
      defaults.set(json, forKey: SalarySharedGroup.snapshotKey)
      Self.reloadWidgets()
      return true
    }

    /// Shows, updates or ends the running shift's Live Activity. Pass the
    /// activity as JSON ({ jobName, timerStart, clockStart, targetAt,
    /// alertHours, alertAt }, dates as ISO strings) while a shift is clocked
    /// in, or null to end it. Returns false when Live Activities are off or
    /// unavailable. Needs no App Group.
    Function("setShiftActivity") { (json: String?) -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        return ShiftActivity.set(json)
      }
      #endif
      return false
    }

    /// The App Group in use, or nil: shows whether the widget can get data.
    Function("getAppGroup") { () -> String? in
      SalarySharedGroup.resolve()
    }
  }

  private static func reloadWidgets() {
    #if canImport(WidgetKit)
    if #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadAllTimelines()
    }
    #endif
  }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
enum ShiftActivity {
  private struct Payload: Decodable {
    let jobName: String?
    let timerStart: Date
    let clockStart: Date
    let targetAt: Date?
    let alertHours: Double?
    let alertAt: Date?
  }

  static func set(_ json: String?) -> Bool {
    let running = Activity<ShiftActivityAttributes>.activities
    guard let json = json, let data = json.data(using: .utf8), let payload = decode(data) else {
      end(running)
      return true
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      end(running)
      return false
    }

    let attributes = ShiftActivityAttributes(jobName: payload.jobName ?? "")
    let state = ShiftActivityAttributes.ContentState(
      timerStart: payload.timerStart,
      clockStart: payload.clockStart,
      targetAt: payload.targetAt,
      alertHours: payload.alertHours,
      alertAt: payload.alertAt)

    // Same shift: update it in place. Another job: end it and start anew.
    if let current = running.first(where: { $0.attributes.jobName == attributes.jobName }) {
      end(running.filter { $0.id != current.id })
      if current.content.state != state {
        Task { await current.update(ActivityContent(state: state, staleDate: nil)) }
      }
      return true
    }
    end(running)
    do {
      _ = try Activity.request(
        attributes: attributes,
        content: ActivityContent(state: state, staleDate: nil),
        pushType: nil)
      return true
    } catch {
      NSLog("SalaryWidgetBridge: could not start the shift Live Activity: \(error)")
      return false
    }
  }

  private static func end(_ activities: [Activity<ShiftActivityAttributes>]) {
    for activity in activities {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }

  private static func decode(_ data: Data) -> Payload? {
    let decoder = JSONDecoder()
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let plain = ISO8601DateFormatter()
    decoder.dateDecodingStrategy = .custom { d in
      let text = try d.singleValueContainer().decode(String.self)
      if let date = iso.date(from: text) ?? plain.date(from: text) { return date }
      throw DecodingError.dataCorrupted(.init(codingPath: d.codingPath, debugDescription: text))
    }
    return try? decoder.decode(Payload.self, from: data)
  }
}
#endif
