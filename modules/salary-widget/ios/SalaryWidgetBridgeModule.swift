import Foundation
import ExpoModulesCore
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Lets the app hand the home screen widget its data.
public class SalaryWidgetBridgeModule: Module {
  private var stopObserver: NSObjectProtocol?
  private var linkObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SalaryWidgetBridge")

    /// "סיים משמרת" was tapped on the Live Activity (ShiftStopIntent.swift).
    Events("onShiftStopRequested", "onPendingLink", "onShared")

    OnCreate {
      ShiftStopRequest.observe()
    }

    OnStartObserving {
      if self.linkObserver == nil {
        self.linkObserver = NotificationCenter.default.addObserver(
          forName: BayitSystem.pendingLinkNotice, object: nil, queue: .main
        ) { [weak self] _ in
          self?.sendEvent("onPendingLink", [:])
        }
      }
      if self.stopObserver != nil { return }
      self.stopObserver = NotificationCenter.default.addObserver(
        forName: ShiftStopRequest.notice, object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onShiftStopRequested", [:])
      }
    }

    OnStopObserving {
      if let observer = self.stopObserver {
        NotificationCenter.default.removeObserver(observer)
        self.stopObserver = nil
      }
      if let observer = self.linkObserver {
        NotificationCenter.default.removeObserver(observer)
        self.linkObserver = nil
      }
    }

    /// When the Live Activity's stop button was tapped (ISO 8601), or nil.
    /// Cleared once read, so each tap ends one shift.
    Function("takePendingShiftEnd") { () -> String? in
      ShiftStopRequest.take()
    }

    /// Stores the snapshot (JSON) where the widget reads it and refreshes the
    /// widget. Returns false when there is no shared App Group to write to.
    Function("setSnapshot") { (json: String) -> Bool in
      guard let defaults = SalarySharedGroup.defaults() else { return false }
      defaults.set(json, forKey: SalarySharedGroup.snapshotKey)
      Self.reloadWidgets()
      return true
    }

    /// Every app's widget, as one feed (src/bayit/engine/appWidgets.js), for
    /// the "אפליקציות בית" widget. Reloads only that widget.
    Function("setAppWidgets") { (json: String) -> Bool in
      guard let defaults = SalarySharedGroup.defaults() else { return false }
      if defaults.string(forKey: SalarySharedGroup.appWidgetsKey) == json { return true }
      defaults.set(json, forKey: SalarySharedGroup.appWidgetsKey)
      #if canImport(WidgetKit)
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadTimelines(ofKind: "BayitApps")
      }
      #endif
      return true
    }

    /// Each app's icon picture for the widgets ({ appId: "file:///…png" }),
    /// see BayitAppIconFiles.swift.
    Function("setAppIcons") { (json: String) -> Bool in
      BayitAppIconFiles.save(json)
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

    /// A notification from an app inside Bayit, shown with that app's picture
    /// as the main icon (an iOS communication notification). See AppNotification.swift.
    AsyncFunction("scheduleAppNotification") { (json: String, promise: Promise) in
      AppNotification.schedule(json) { result, error in
        if let result = result { promise.resolve(result) }
        else { promise.reject("ERR_APP_NOTIFICATION", error ?? "failed") }
      }
    }

    /// Every app inside בית (src/bayit/engine/appSystem.js): iPhone search,
    /// Siri / Shortcuts and each app's own entry in the widget list.
    Function("setAppIndex") { (json: String) -> Bool in
      BayitSystem.setIndex(json)
    }

    /// An app's Live Activity (lock screen, Dynamic Island), or nil to end it.
    Function("setAppActivity") { (appId: String, json: String?) -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        return AppActivity.set(appId: appId, json: json)
      }
      #endif
      return false
    }

    /// A link Siri, Shortcuts or a search result left for בית, read once.
    Function("takePendingLink") { () -> String? in
      BayitSystem.takePendingLink()
    }

    /// Things shared to בית from the share menu, as JSON, read once.
    Function("takeSharedItems") { () -> String? in
      BayitSystem.takeShared()
    }

    /// Serves a file on the phone itself (127.0.0.1) for a few minutes and
    /// answers with its address, so Safari can hand a home screen icon's
    /// profile straight to Settings (LocalFileServer.swift).
    AsyncFunction("serveFile") { (text: String, mime: String, name: String, promise: Promise) in
      LocalFileServer.shared.serve(Data(text.utf8), mime: mime, name: name) { url in
        promise.resolve(url)
      }
    }

    /// What this build's native parts can do, checked on the phone (JSON).
    Function("selfTest") { () -> String in
      BayitSystem.selfTest()
    }

    /// Reloads every widget and answers which steps the widget extension
    /// reported in the next `seconds` ("" = it never started).
    AsyncFunction("probeWidgets") { (seconds: Double, promise: Promise) in
      BayitSystem.probeWidgets(seconds: seconds) { promise.resolve($0) }
    }

    /// How the installed widget extension is signed, which widgets are on
    /// screens, and a 5 second test Live Activity (text, one fact per line).
    AsyncFunction("widgetDiagnostics") { (promise: Promise) in
      BayitSystem.widgetDiagnostics { promise.resolve($0) }
    }

    /// The App Group in use, or nil: shows whether the widget can get data.
    Function("getAppGroup") { () -> String? in
      SalarySharedGroup.resolve()
    }

    /// A file opened with "Open with SalaryPro" (from the Files app it is
    /// opened in place, so it needs security-scoped access). Copies it into
    /// the caches folder and returns the copy's file:// URL, or nil.
    Function("copyOpenedFile") { (urlString: String) -> String? in
      guard let url = URL(string: urlString), url.isFileURL else { return nil }
      let scoped = url.startAccessingSecurityScopedResource()
      defer { if scoped { url.stopAccessingSecurityScopedResource() } }
      let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("opened", isDirectory: true)
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let target = dir.appendingPathComponent(url.lastPathComponent)
      try? FileManager.default.removeItem(at: target)
      var copied = false
      var coordError: NSError?
      NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordError) { readURL in
        copied = (try? FileManager.default.copyItem(at: readURL, to: target)) != nil
      }
      return copied ? target.absoluteString : nil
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

  /// What the last call did, for בית's phone check ("בדיקת הטלפון").
  static let lastKey = "shiftActivity.last"
  static let testName = ShiftActivityAttributes.testJobName

  private static func note(_ text: String) {
    let time = DateFormatter()
    time.dateFormat = "HH:mm:ss"
    UserDefaults.standard.set("\(time.string(from: Date())) \(text)", forKey: lastKey)
  }

  /// What iOS did with each activity after it started (active, ended,
  /// dismissed…), newest last, for the phone check.
  static let statesKey = "shiftActivity.states"

  static func watch(_ activity: Activity<ShiftActivityAttributes>, as name: String) {
    Task {
      for await state in activity.activityStateUpdates {
        let time = DateFormatter()
        time.dateFormat = "HH:mm:ss"
        var lines = UserDefaults.standard.stringArray(forKey: statesKey) ?? []
        lines.append("\(time.string(from: Date())) \(name) \(state)")
        UserDefaults.standard.set(Array(lines.suffix(8)), forKey: statesKey)
      }
    }
  }

  /// Ends the phone check's test activities that are over a minute old.
  static func endOldTests() {
    for activity in Activity<ShiftActivityAttributes>.activities
    where activity.attributes.jobName == testName
      && activity.content.state.clockStart.timeIntervalSinceNow < -60 {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }

  static func set(_ json: String?) -> Bool {
    endOldTests()
    // An activity that ended or was swiped away can stay in the list for a
    // while; updating it shows nothing, so only live ones count.
    // (The phone check's own test activity is left alone.)
    let all = Activity<ShiftActivityAttributes>.activities.filter { $0.attributes.jobName != ShiftActivity.testName }
    let running = all.filter { $0.activityState != .ended && $0.activityState != .dismissed }
    end(all.filter { a in !running.contains { $0.id == a.id } })
    guard let json = json else {
      end(running)
      note("no shift running (ended \(running.count))")
      return true
    }
    guard let data = json.data(using: .utf8), let payload = decode(data) else {
      end(running)
      note("could not read the shift: \(json.prefix(160))")
      return true
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else {
      end(running)
      note("Live Activities are off in Settings")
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
        note("updated")
      } else {
        note("running, nothing to change")
      }
      return true
    }
    end(running)
    do {
      let activity = try Activity.request(
        attributes: attributes,
        content: ActivityContent(state: state, staleDate: nil),
        pushType: nil)
      watch(activity, as: "shift")
      note("started")
      return true
    } catch {
      NSLog("SalaryWidgetBridge: could not start the shift Live Activity: \(error)")
      note("could not start: \(error)")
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
