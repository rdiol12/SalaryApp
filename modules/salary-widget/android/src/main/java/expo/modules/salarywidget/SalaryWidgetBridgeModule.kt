package expo.modules.salarywidget

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app hand the home screen widget its data (Android side). */
class SalaryWidgetBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SalaryWidgetBridge")

    /** Stores the snapshot (JSON) where the widget reads it and redraws it. */
    Function("setSnapshot") { json: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        false
      } else {
        WidgetStore.saveSnapshot(context, json)
        SalaryWidgetProvider.updateAll(context)
        true
      }
    }

    /** Android needs no App Group: the widget runs in the app's own process. */
    Function("getAppGroup") {
      WidgetStore.PREFS
    }
  }
}
