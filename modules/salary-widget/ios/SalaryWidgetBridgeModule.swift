import ExpoModulesCore
#if canImport(WidgetKit)
import WidgetKit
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
