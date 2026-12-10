package expo.modules.salarywidget

import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** The JSON the app writes (src/utils/widgetData.js), as the widget reads it. */
class WidgetSnapshot(
  val date: String,
  /** Hours logged today at one job (the running shift's, else the active one). */
  val todayHours: Double,
  /** That job's name when there are several jobs, else "". */
  val todayJob: String,
  val clockStart: Date?,
  val monthLabel: String,
  val monthNet: Double,
  val monthHours: Double,
  val forecastNet: Double?,
  val weekHours: Double?,
  val jobs: List<Job>,
  val target: Target?,
  val alert: Alert?,
  val actions: List<Action>,
) {
  class Job(val name: String, val net: Double, val hours: Double, val today: Double, val global: Boolean)

  class Target(
    val hours: Double,
    val reachAt: Date?,
    val met: Boolean,
    val basis: String?,
    val minimum: Double?,
    val worked: Double?,
  )

  class Alert(val hours: Double, val at: Date)

  /** Start/end shift button: a link that opens the app, which runs it. */
  class Action(val title: String, val url: String) {
    val isEnd: Boolean get() = url.contains("shift-end")
  }

  /** The snapshot was made today (local time). */
  fun isFor(day: Date): Boolean =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(day) == date

  /** Hours logged today, 0 once the day the snapshot was made is over. */
  fun loggedToday(now: Date): Double = if (isFor(now)) todayHours else 0.0

  companion object {
    fun parse(json: String): WidgetSnapshot? = try {
      from(JSONObject(json))
    } catch (e: Exception) {
      null
    }

    private fun from(o: JSONObject): WidgetSnapshot {
      val jobs = o.optJSONArray("jobs")?.let { a ->
        (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map {
          Job(
            it.optString("name"),
            it.optDouble("net", 0.0),
            it.optDouble("hours", 0.0),
            it.optDouble("today", 0.0),
            it.optBoolean("global"),
          )
        }
      } ?: emptyList()
      val target = o.obj("target")?.let {
        Target(
          it.optDouble("hours", 0.0),
          it.date("reachAt"),
          it.optBoolean("met"),
          it.str("basis"),
          it.num("minimum"),
          it.num("worked"),
        )
      }
      val alert = o.obj("alert")?.let { a ->
        a.date("at")?.let { Alert(a.optDouble("hours", 0.0), it) }
      }
      val actions = o.optJSONArray("actions")?.let { a ->
        (0 until a.length()).mapNotNull { a.optJSONObject(it) }
          .map { Action(it.optString("title"), it.optString("url")) }
          .filter { it.url.isNotEmpty() }
      } ?: emptyList()
      return WidgetSnapshot(
        date = o.optString("date"),
        todayHours = o.optDouble("todayHours", 0.0),
        todayJob = o.str("todayJob") ?: "",
        clockStart = o.date("clockStart"),
        monthLabel = o.optString("monthLabel"),
        monthNet = o.optDouble("monthNet", 0.0),
        monthHours = o.optDouble("monthHours", 0.0),
        forecastNet = o.num("forecastNet"),
        weekHours = o.num("weekHours"),
        jobs = jobs,
        target = target,
        alert = alert,
        actions = actions,
      )
    }

    private fun JSONObject.obj(key: String): JSONObject? = if (isNull(key)) null else optJSONObject(key)
    private fun JSONObject.str(key: String): String? = if (isNull(key)) null else optString(key)
    private fun JSONObject.num(key: String): Double? =
      if (isNull(key)) null else optDouble(key).takeUnless { it.isNaN() }
    private fun JSONObject.date(key: String): Date? = str(key)?.let { parseIso(it) }

    /** "2026-12-05T21:32:03.000Z" (Date.toISOString), with or without millis. */
    private fun parseIso(s: String): Date? {
      for (pattern in listOf("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'")) {
        val f = SimpleDateFormat(pattern, Locale.US)
        f.timeZone = TimeZone.getTimeZone("UTC")
        try {
          return f.parse(s)
        } catch (e: Exception) {
          // try the next pattern
        }
      }
      return null
    }
  }
}
