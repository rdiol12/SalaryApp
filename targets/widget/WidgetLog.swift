// A short log of what the widget extension did, for בית's "בדיקת הטלפון".
//
// Each time iOS asks a widget for its content, one line goes to the App Group
// ("widgetLog"): when, which widget, how it ended, and how long it took.
// בית reads it (BayitSystem.selfTest), so a widget that stays gray can be
// told apart: never asked, no App Group, no data yet, or slow.
import Foundation

enum WidgetLog {
  static let key = "widgetLog"

  /// Reports a step live to בית, without the App Group: a Darwin
  /// notification "com.salarypro.widgetstep.<name>", which בית's phone check
  /// listens for (BayitSystem.probeWidgets). So even a widget that gets
  /// stuck reading the App Group shows how far it got.
  static func step(_ name: String) {
    if SalarySharedGroup.trace == nil {
      SalarySharedGroup.trace = { step($0) }
    }
    CFNotificationCenterPostNotification(
      CFNotificationCenterGetDarwinNotifyCenter(),
      CFNotificationName("com.salarypro.widgetstep.\(name)" as CFString), nil, nil, true)
  }
  private static let keep = 30
  private static let lock = NSLock()

  /// Notes one request. `started` is when it began.
  static func note(_ widget: String, _ result: String, since started: Date) {
    let ms = Int(Date().timeIntervalSince(started) * 1000)
    guard let defaults = SalarySharedGroup.defaults() else { return }
    let line: [String: Any] = [
      "at": Date().timeIntervalSince1970,
      "widget": widget,
      "result": result,
      "ms": ms,
    ]
    lock.lock()
    defer { lock.unlock() }
    var lines = (defaults.array(forKey: key) as? [[String: Any]]) ?? []
    lines.append(line)
    if lines.count > keep { lines.removeFirst(lines.count - keep) }
    defaults.set(lines, forKey: key)
  }

  /// Time spent describing the widget places for iOS's widget list, added
  /// up over all of them; noted once the last place is described.
  private static var listTime: TimeInterval = 0

  static func addListTime(_ slot: Int, since started: Date) {
    lock.lock()
    listTime += Date().timeIntervalSince(started)
    let total = listTime
    if slot == AppSlots.count { listTime = 0 }
    lock.unlock()
    if slot == AppSlots.count {
      note("list", "\(AppSlots.count) places", since: Date().addingTimeInterval(-total))
    }
  }
}

extension WidgetState {
  var isReady: Bool {
    if case .ready = self { return true }
    return false
  }

  var logName: String {
    switch self {
    case .ready: return "ok"
    case .noData: return "no data yet"
    case .noGroup: return "no App Group"
    }
  }
}

extension AppsWidgetState {
  var logName: String {
    switch self {
    case .ready(let app, _): return "ok (\(app.name))"
    case .noApps: return "no apps yet"
    case .noGroup: return "no App Group"
    }
  }
}
