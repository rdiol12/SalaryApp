package expo.modules.salarywidget

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.os.SystemClock
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * The phone's own places for the apps inside בית (src/bayit/engine/appSystem.js),
 * Android side: an app's "Live Activity" as an ongoing notification (a
 * status bar chip on Android 16), things shared to בית from the share menu,
 * and adding the "אפליקציות בית" widget already showing one app.
 * (Search and the icon's long-press menu come from expo-quick-actions.)
 */
object BayitSystem {
  private const val PREFS = "bayit_system"
  private const val CHANNEL = "bayit-live"
  private const val SHARES_KEY = "shares"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun saveIndex(context: Context, json: String) {
    prefs(context).edit().putString("appIndex", json).apply()
  }

  // ---- Live Activity as an ongoing notification ----

  private fun parseDate(text: String?): Long? {
    if (text.isNullOrEmpty()) return null
    for (pattern in listOf("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'")) {
      try {
        val f = SimpleDateFormat(pattern, Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        return f.parse(text)?.time
      } catch (e: Exception) {
        // next pattern
      }
    }
    return null
  }

  private fun notificationId(appId: String) = 0x4A00000 + (appId.hashCode() and 0xFFFFF)

  private fun viewIntent(context: Context, link: String, code: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    var flags = PendingIntent.FLAG_UPDATE_CURRENT
    if (Build.VERSION.SDK_INT >= 23) flags = flags or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getActivity(context, code, intent, flags)
  }

  /** Shows or updates an app's ongoing notification, or removes it (json null). */
  fun setActivity(context: Context, appId: String, json: String?): Boolean {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val id = notificationId(appId)
    if (json == null) {
      manager.cancel(id)
      return true
    }
    if (Build.VERSION.SDK_INT >= 24 && !manager.areNotificationsEnabled()) return false
    val p = try { JSONObject(json) } catch (e: Exception) { return false }
    if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
      val channel = NotificationChannel(CHANNEL, "פעילות חיה של אפליקציות", NotificationManager.IMPORTANCE_LOW)
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    @Suppress("DEPRECATION")
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else Notification.Builder(context)
    val name = listOf(p.optString("emoji"), p.optString("name")).filter { it.isNotEmpty() }.joinToString(" ")
    val title = p.optString("title")
    val value = p.optString("value").takeIf { it.isNotEmpty() && it != "null" }
    val subtitle = p.optString("subtitle").takeIf { it.isNotEmpty() && it != "null" }
    b.setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(listOf(title, value).filterNotNull().filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { name })
      .setContentText(subtitle ?: name)
      .setSubText(name)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setContentIntent(viewIntent(context, p.optString("link"), id))
    try {
      b.setColor(Color.parseColor(p.optString("color", "#3E8ED0")))
    } catch (e: Exception) {
      // keep the default color
    }
    if (p.has("progress") && !p.isNull("progress")) {
      b.setProgress(1000, (p.optDouble("progress", 0.0).coerceIn(0.0, 1.0) * 1000).toInt(), false)
    }
    val end = parseDate(p.optString("timerEnd").takeIf { !p.isNull("timerEnd") })
    val start = parseDate(p.optString("timerStart").takeIf { !p.isNull("timerStart") })
    if (end != null && Build.VERSION.SDK_INT >= 24) {
      b.setWhen(end).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
    } else if (start != null) {
      b.setWhen(start).setShowWhen(true).setUsesChronometer(true)
    }
    val label = p.optString("buttonLabel").takeIf { !p.isNull("buttonLabel") && it.isNotEmpty() }
    val link = p.optString("buttonLink").takeIf { !p.isNull("buttonLink") && it.isNotEmpty() }
    if (label != null && link != null) {
      @Suppress("DEPRECATION")
      b.addAction(Notification.Action.Builder(0, label, viewIntent(context, link, id + 1)).build())
    }
    // Android 16 shows a promoted ongoing notification as a status bar chip (Live Updates).
    b.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
    manager.notify(id, b.build())
    return true
  }

  // ---- The share menu ----

  /** Keeps what an ACTION_SEND / SEND_MULTIPLE intent carries; true when it was a share. */
  fun takeIntent(context: Context, intent: Intent?): Boolean {
    if (intent == null) return false
    val action = intent.action
    if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return false
    if (intent.getBooleanExtra("bayitTaken", false)) return false
    intent.putExtra("bayitTaken", true)
    val stamp = System.currentTimeMillis()
    val shareId = "$stamp-${(Math.random() * 1e6).toInt()}"
    val dir = File(context.cacheDir, "shared/$shareId").apply { mkdirs() }
    val items = JSONArray()
    val streams = mutableListOf<Uri>()
    @Suppress("DEPRECATION")
    if (action == Intent.ACTION_SEND) {
      (intent.getParcelableExtra<Parcelable>(Intent.EXTRA_STREAM) as? Uri)?.let { streams.add(it) }
    } else {
      intent.getParcelableArrayListExtra<Parcelable>(Intent.EXTRA_STREAM)?.forEach { (it as? Uri)?.let(streams::add) }
    }
    streams.take(20).forEachIndexed { i, uri ->
      copyStream(context, uri, dir, i)?.let { items.put(it) }
    }
    intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() }?.let { text ->
      val trimmed = text.trim()
      val item = JSONObject()
      if (Regex("^https?://\\S+$").matches(trimmed)) item.put("kind", "url").put("url", trimmed)
      else item.put("kind", "text").put("text", text)
      intent.getStringExtra(Intent.EXTRA_SUBJECT)?.let { item.put("name", it) }
      items.put(item)
    }
    if (items.length() == 0) return false
    val share = JSONObject().put("id", shareId).put("at", stamp).put("items", items)
    val list = try { JSONArray(prefs(context).getString(SHARES_KEY, "[]")) } catch (e: Exception) { JSONArray() }
    list.put(share)
    prefs(context).edit().putString(SHARES_KEY, list.toString()).apply()
    return true
  }

  private fun copyStream(context: Context, uri: Uri, dir: File, index: Int): JSONObject? {
    return try {
      val resolver = context.contentResolver
      var name = uri.lastPathSegment ?: "file-$index"
      var size: Long? = null
      resolver.query(uri, null, null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (n >= 0) c.getString(n)?.let { name = it }
          val s = c.getColumnIndex(OpenableColumns.SIZE)
          if (s >= 0 && !c.isNull(s)) size = c.getLong(s)
        }
      }
      val safe = "$index-" + name.replace(Regex("[\\\\/:*?\"<>|]"), "_")
      val out = File(dir, safe)
      resolver.openInputStream(uri)?.use { input -> out.outputStream().use { input.copyTo(it) } } ?: return null
      val mime = resolver.getType(uri) ?: ""
      JSONObject()
        .put("kind", if (mime.startsWith("image/")) "image" else "file")
        .put("file", Uri.fromFile(out).toString())
        .put("name", name)
        .put("mime", mime)
        .put("size", size ?: out.length())
    } catch (e: Exception) {
      null
    }
  }

  /** Every share not yet handed to an app, as JSON, and forgets them. */
  fun takeShares(context: Context): String? {
    val text = prefs(context).getString(SHARES_KEY, null) ?: return null
    prefs(context).edit().remove(SHARES_KEY).apply()
    return if (text == "[]") null else text
  }

  // ---- The "אפליקציות בית" widget, already showing one app ----

  fun pinAppWidget(context: Context, appId: String): Boolean {
    if (Build.VERSION.SDK_INT < 26) return false
    val manager = context.getSystemService(AppWidgetManager::class.java) ?: return false
    if (!manager.isRequestPinAppWidgetSupported) return false
    val done = Intent(context, AppsWidgetPinnedReceiver::class.java).putExtra("appId", appId)
    // The launcher adds the new widget's id, so the intent must stay changeable.
    var flags = PendingIntent.FLAG_UPDATE_CURRENT
    if (Build.VERSION.SDK_INT >= 31) flags = flags or PendingIntent.FLAG_MUTABLE
    val callback = PendingIntent.getBroadcast(context, appId.hashCode(), done, flags)
    return manager.requestPinAppWidget(ComponentName(context, AppsWidgetProvider::class.java), null, callback)
  }

  // ---- Self-check ----

  fun selfTest(context: Context): String {
    val rows = JSONArray()
    fun add(name: String, ok: Boolean, note: String = "") {
      rows.put(JSONObject().put("name", name).put("ok", ok).put("note", note))
    }
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    add("Notifications", Build.VERSION.SDK_INT < 24 || manager.areNotificationsEnabled())
    add("Pin widget", Build.VERSION.SDK_INT >= 26 &&
      context.getSystemService(AppWidgetManager::class.java)?.isRequestPinAppWidgetSupported == true)
    add("Share target", context.packageManager.queryIntentActivities(
      Intent(Intent.ACTION_SEND).setType("text/plain").setPackage(context.packageName), 0).isNotEmpty())
    add("Live Updates (Android 16)", Build.VERSION.SDK_INT >= 36, "SDK ${Build.VERSION.SDK_INT}")
    add("Native bridge (java)", try {
      Class.forName("expo.modules.nativeplugins.JavaRuntime"); true
    } catch (e: Throwable) { false })
    return rows.toString()
  }
}

/** The launcher added a pinned "אפליקציות בית" widget: show the app it was added for. */
class AppsWidgetPinnedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val appId = intent.getStringExtra("appId") ?: return
    val widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
    WidgetStore.chooseApp(context, widgetId, appId)
    AppsWidgetProvider.render(context, AppWidgetManager.getInstance(context), widgetId, WidgetStore.appWidgets(context))
  }
}
