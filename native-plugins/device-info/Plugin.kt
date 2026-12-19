// A SalaryApp plugin: the class salaryapp.plugin.Plugin, JSON text in and out.
package salaryapp.plugin

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import org.json.JSONObject

class Plugin(private val context: Context) {
  fun info(): String = JSONObject()
    .put("name", "device-info").put("version", "1.0.0").put("language", "Kotlin")
    .put("methods", org.json.JSONArray(listOf("device", "battery")))
    .toString()

  fun call(input: String): String {
    val args = try { JSONObject(input) } catch (e: Exception) { JSONObject() }
    return when (args.optString("method", "device")) {
      "battery" -> {
        val i = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = i?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = i?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = i?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        JSONObject().put("level", if (level >= 0) level.toDouble() / scale else -1.0)
          .put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
          .toString()
      }
      else -> JSONObject()
        .put("model", Build.MODEL).put("system", "Android").put("version", Build.VERSION.RELEASE)
        .put("name", Build.MANUFACTURER).put("processors", Runtime.getRuntime().availableProcessors())
        .toString()
    }
  }
}
