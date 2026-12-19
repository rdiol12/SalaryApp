// native-lab: a bigger SalaryApp plugin. The class salaryapp.plugin.Plugin, JSON text in and out.
// Methods: system, torch, haptic, hash, bench.
package salaryapp.plugin

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import android.os.StatFs
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

class Plugin(private val context: Context) {
  fun info(): String = JSONObject()
    .put("name", "native-lab").put("version", "1.0.0").put("language", "Kotlin")
    .put("methods", JSONArray(listOf("system", "torch", "haptic", "hash", "bench")))
    .toString()

  fun call(input: String): String {
    val args = try { JSONObject(input) } catch (e: Exception) { JSONObject() }
    val out = when (args.optString("method", "system")) {
      "torch" -> torch(args)
      "haptic" -> haptic(args)
      "hash" -> hash(args)
      "bench" -> bench(args)
      else -> system()
    }
    return out.toString()
  }

  private fun now() = System.nanoTime() / 1_000_000.0

  private fun system(): JSONObject {
    val bat = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = bat?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = bat?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val status = bat?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
    val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
    val fs = StatFs(context.filesDir.absolutePath)
    val thermal = if (Build.VERSION.SDK_INT >= 29) when (pm.currentThermalStatus) {
      PowerManager.THERMAL_STATUS_NONE, PowerManager.THERMAL_STATUS_LIGHT -> "nominal"
      PowerManager.THERMAL_STATUS_MODERATE -> "fair"
      PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      else -> "critical"
    } else "unknown"
    val cores = Runtime.getRuntime().availableProcessors()
    return JSONObject()
      .put("model", Build.MODEL).put("system", "Android").put("version", Build.VERSION.RELEASE)
      .put("battery", if (level >= 0) level.toDouble() / scale else -1.0)
      .put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
      .put("processors", cores).put("activeProcessors", cores)
      .put("memoryGB", mem.totalMem / 1_073_741_824.0)
      .put("appMemoryMB", Debug.getPss() / 1024.0)
      .put("uptime", SystemClock.elapsedRealtime() / 1000.0)
      .put("thermal", thermal)
      .put("lowPower", pm.isPowerSaveMode)
      .put("disk", JSONObject().put("freeGB", fs.availableBytes / 1_073_741_824.0).put("totalGB", fs.totalBytes / 1_073_741_824.0))
      .put("language", "Kotlin")
  }

  private fun torch(args: JSONObject): JSONObject {
    val on = args.optBoolean("on", true)
    return try {
      val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
        ?: return JSONObject().put("ok", false).put("error", "no flashlight")
      val level = args.optDouble("level", 1.0).coerceIn(0.05, 1.0)
      val max = if (Build.VERSION.SDK_INT >= 33) cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_STRENGTH_MAXIMUM_LEVEL) ?: 1 else 1
      if (on && Build.VERSION.SDK_INT >= 33 && max > 1) cm.turnOnTorchWithStrengthLevel(id, (level * max).toInt().coerceIn(1, max))
      else cm.setTorchMode(id, on)
      JSONObject().put("ok", true).put("on", on).put("level", if (on) level else 0.0)
    } catch (e: Exception) {
      JSONObject().put("ok", false).put("error", e.message ?: e.toString())
    }
  }

  @Suppress("DEPRECATION")
  private fun haptic(args: JSONObject): JSONObject {
    val style = args.optString("style", "medium")
    val v = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    val ms = when (style) { "light", "selection", "soft" -> 12L; "heavy", "rigid" -> 45L; "error" -> 90L; else -> 25L }
    return try {
      if (style == "success" || style == "warning" || style == "error") v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, ms, 60, ms), -1))
      else v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
      JSONObject().put("ok", true).put("style", style)
    } catch (e: Exception) {
      JSONObject().put("ok", false).put("error", e.message ?: e.toString())
    }
  }

  private fun hash(args: JSONObject): JSONObject {
    val rounds = args.optInt("rounds", 1).coerceIn(1, 1_000_000)
    val t0 = now()
    val md = MessageDigest.getInstance("SHA-256")
    var data = args.optString("text", "").toByteArray(Charsets.UTF_8)
    repeat(rounds) { data = md.digest(data) }
    return JSONObject().put("hex", data.joinToString("") { "%02x".format(it) }).put("rounds", rounds).put("ms", now() - t0)
  }

  private fun bench(args: JSONObject): JSONObject {
    val test = args.optString("test", "primes")
    val n = args.optInt("n", 0)
    val t0 = now()
    val result: Double = when (test) {
      "matrix" -> {
        val size = if (n > 0) minOf(n, 400) else 160
        val a = DoubleArray(size * size) { (it % 7) * 0.5 }
        val b = DoubleArray(size * size) { (it % 5) * 0.25 }
        val c = DoubleArray(size * size)
        for (i in 0 until size) for (k in 0 until size) { val x = a[i * size + k]; for (j in 0 until size) c[i * size + j] += x * b[k * size + j] }
        c.sum()
      }
      "mandelbrot" -> {
        val w = if (n > 0) minOf(n, 800) else 300
        var inside = 0
        for (py in 0 until w) for (px in 0 until w) {
          val x0 = px.toDouble() / w * 3.5 - 2.5; val y0 = py.toDouble() / w * 2 - 1
          var x = 0.0; var y = 0.0; var it = 0
          while (x * x + y * y <= 4 && it < 200) { val t = x * x - y * y + x0; y = 2 * x * y + y0; x = t; it++ }
          if (it == 200) inside++
        }
        inside.toDouble()
      }
      else -> {
        val limit = if (n > 0) minOf(n, 50_000_000) else 5_000_000
        val sieve = BooleanArray(limit + 1) { it >= 2 }
        var i = 2
        while (i.toLong() * i <= limit) { if (sieve[i]) { var j = i * i; while (j <= limit) { sieve[j] = false; j += i } }; i++ }
        sieve.count { it }.toDouble()
      }
    }
    return JSONObject().put("test", test).put("result", result).put("ms", now() - t0)
  }
}
