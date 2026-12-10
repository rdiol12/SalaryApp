package expo.modules.salarywidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Home screen widget: today's hours and this month's pay so far, with
 * start/end shift buttons. The Android twin of targets/widget (iOS).
 *
 * The app writes a JSON snapshot every time shifts, settings or the shift
 * clock change (src/utils/widgetData.js, saved by SalaryWidgetBridgeModule).
 * The widget only formats it; a running shift is counted live by a
 * Chronometer.
 *
 * One resizable widget with three layouts: about 2x2 is small, 4x2 medium
 * (with a page button: today / month by job / target and forecast) and 4x3
 * or more large. A button opens the app with a salarypro://shift link, which
 * the app runs like the app icon's quick actions (useShiftShortcuts); a tap
 * anywhere else opens salarypro://open?view=stats.
 */
class SalaryWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val snapshot = WidgetStore.snapshot(context)
    ids.forEach { render(context, manager, it, snapshot) }
    scheduleRefresh(context, snapshot)
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    manager: AppWidgetManager,
    id: Int,
    options: Bundle,
  ) {
    render(context, manager, id, WidgetStore.snapshot(context))
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    WidgetStore.forget(context, ids)
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_NEXT_PAGE -> {
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        if (id != AppWidgetManager.INVALID_APPWIDGET_ID) {
          WidgetStore.nextPage(context, id)
          render(context, AppWidgetManager.getInstance(context), id, WidgetStore.snapshot(context))
        }
      }
      ACTION_REFRESH -> updateAll(context)
      else -> super.onReceive(context, intent)
    }
  }

  companion object {
    private const val ACTION_NEXT_PAGE = "expo.modules.salarywidget.NEXT_PAGE"
    private const val ACTION_REFRESH = "expo.modules.salarywidget.REFRESH"
    private const val OPEN_APP = "salarypro://open?view=stats"

    // Sizes (dp) from which each layout is used.
    private const val MEDIUM_MIN_WIDTH = 220f
    private const val LARGE_MIN_HEIGHT = 280f

    private val ACCENT = Color.parseColor("#3E8ED0")
    private val GREEN = Color.parseColor("#2FA84F")
    private val ORANGE = Color.parseColor("#F0AD4E")
    private val MUTED = Color.parseColor("#6B7280")
    private val DOT_OFF = Color.parseColor("#596B7280")

    /** Redraws every widget on the home screen (after the app saved data). */
    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, SalaryWidgetProvider::class.java))
      val snapshot = WidgetStore.snapshot(context)
      ids.forEach { render(context, manager, it, snapshot) }
      if (ids.isNotEmpty()) scheduleRefresh(context, snapshot)
    }

    private enum class Size { SMALL, MEDIUM, LARGE }

    private fun render(context: Context, manager: AppWidgetManager, id: Int, snapshot: WidgetSnapshot?) {
      val now = Date()
      val views = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        // Android 12+: the launcher picks the layout that fits as it resizes.
        RemoteViews(
          mapOf(
            SizeF(0f, 0f) to build(context, id, snapshot, now, Size.SMALL),
            SizeF(MEDIUM_MIN_WIDTH, 0f) to build(context, id, snapshot, now, Size.MEDIUM),
            SizeF(MEDIUM_MIN_WIDTH, LARGE_MIN_HEIGHT) to build(context, id, snapshot, now, Size.LARGE),
          ),
        )
      } else {
        build(context, id, snapshot, now, sizeOf(manager.getAppWidgetOptions(id)))
      }
      manager.updateAppWidget(id, views)
    }

    /** Before Android 12: the size the launcher reports (portrait). */
    private fun sizeOf(options: Bundle?): Size {
      val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
      val height = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
      return when {
        width == 0 -> Size.MEDIUM
        width >= MEDIUM_MIN_WIDTH && height >= LARGE_MIN_HEIGHT -> Size.LARGE
        width >= MEDIUM_MIN_WIDTH -> Size.MEDIUM
        else -> Size.SMALL
      }
    }

    private fun build(context: Context, id: Int, s: WidgetSnapshot?, now: Date, size: Size): RemoteViews {
      if (s == null) {
        return RemoteViews(context.packageName, R.layout.salary_widget_message).apply {
          setOnClickPendingIntent(android.R.id.background, link(context, OPEN_APP, id, 0))
        }
      }
      val v = when (size) {
        Size.SMALL -> small(context, id, s, now)
        Size.MEDIUM -> medium(context, id, s, now)
        Size.LARGE -> large(context, id, s, now)
      }
      v.setOnClickPendingIntent(android.R.id.background, link(context, OPEN_APP, id, 0))
      return v
    }

    // MARK: layouts

    private fun small(context: Context, id: Int, s: WidgetSnapshot, now: Date) =
      RemoteViews(context.packageName, R.layout.salary_widget_small).apply {
        header(this, s, now, Ids.SMALL, idle = "היום")
        setTextViewText(R.id.s_month_label, "נטו ${s.monthLabel}")
        setTextViewText(R.id.s_month_net, Fmt.money(s.monthNet))
        // A small widget has room for one button: the first one.
        actions(context, this, id, s, listOf(R.id.s_action1))
      }

    private fun medium(context: Context, id: Int, s: WidgetSnapshot, now: Date) =
      RemoteViews(context.packageName, R.layout.salary_widget_medium).apply {
        val page = WidgetStore.page(context, id)
        setViewVisibility(R.id.m_page0, if (page == 0) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.m_page1, if (page == 1) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.m_page2, if (page == 2) View.VISIBLE else View.GONE)
        when (page) {
          1 -> {
            // Month by job, and the total to the bank.
            setTextViewText(R.id.j_title, "${s.monthLabel} לפי עבודה")
            jobs(this, s, Ids.JOBS_PAGE)
            setTextViewText(R.id.j_total_hours, "${Fmt.hours(s.monthHours)} ש׳")
            setTextViewText(R.id.j_total_net, Fmt.money(s.monthNet))
          }
          2 -> {
            // Contract minimum (or today's status), week, month, forecast.
            val hasMinimum = (s.target?.minimum ?: 0.0) > 0
            status(this, R.id.t_status, s, now, keep = !hasMinimum)
            target(this, s, now, Ids.TARGET_PAGE)
            tiles(this, s, Ids.TARGET_PAGE)
          }
          else -> {
            header(this, s, now, Ids.MEDIUM, idle = "שעות היום")
            setTextViewText(R.id.m_month_label, "נטו ${s.monthLabel} עד עכשיו")
            setTextViewText(R.id.m_month_net, Fmt.money(s.monthNet))
            setTextViewText(R.id.m_month_hours, "${Fmt.hours(s.monthHours)} שעות ב${s.monthLabel}")
            setViewVisibility(R.id.m_month_hours, if (s.jobs.isEmpty()) View.VISIBLE else View.GONE)
            jobs(this, s, Ids.MEDIUM)
          }
        }
        actions(context, this, id, s, listOf(R.id.m_action1, R.id.m_action2))
        setTextViewText(R.id.m_page, pageLabel(page))
        val next = Intent(context, SalaryWidgetProvider::class.java)
          .setAction(ACTION_NEXT_PAGE)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
        setOnClickPendingIntent(
          R.id.m_page,
          PendingIntent.getBroadcast(context, id, next, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
        )
      }

    private fun large(context: Context, id: Int, s: WidgetSnapshot, now: Date) =
      RemoteViews(context.packageName, R.layout.salary_widget_large).apply {
        header(this, s, now, Ids.LARGE, idle = "שעות היום")
        setTextViewText(R.id.l_month_label, "נטו ${s.monthLabel} עד עכשיו")
        setTextViewText(R.id.l_month_net, Fmt.money(s.monthNet))
        target(this, s, now, Ids.LARGE)
        tiles(this, s, Ids.LARGE)
        jobs(this, s, Ids.LARGE)
        actions(context, this, id, s, listOf(R.id.l_action1, R.id.l_action2))
      }

    // MARK: pieces

    /** "במשמרת" with a green dot and a live clock, or today's hours; status line. */
    private fun header(v: RemoteViews, s: WidgetSnapshot, now: Date, ids: Ids, idle: String) {
      val start = s.clockStart
      val logged = s.loggedToday(now)
      v.setViewVisibility(ids.dot, if (start != null) View.VISIBLE else View.GONE)
      v.setTextViewText(ids.label, if (start != null) "במשמרת" else idle)
      if (start != null) {
        // Counts up from the shift start, plus hours already logged today.
        val countFrom = start.time - (logged * 3_600_000).toLong()
        val base = SystemClock.elapsedRealtime() - (System.currentTimeMillis() - countFrom)
        v.setChronometer(ids.timer, base, null, true)
        v.setViewVisibility(ids.timer, View.VISIBLE)
        v.setViewVisibility(ids.hours, View.GONE)
      } else {
        v.setChronometer(ids.timer, SystemClock.elapsedRealtime(), null, false)
        v.setViewVisibility(ids.timer, View.GONE)
        v.setViewVisibility(ids.hours, View.VISIBLE)
        v.setTextViewText(ids.hours, Fmt.hours(logged))
      }
      ids.status?.let { status(v, it, s, now) }
    }

    /** Target / alert line under today's hours; hidden when there is none. */
    private fun status(v: RemoteViews, viewId: Int, s: WidgetSnapshot, now: Date, keep: Boolean = true) {
      val line = if (keep) statusLine(s, now) else null
      if (line == null) {
        v.setViewVisibility(viewId, View.GONE)
      } else {
        v.setViewVisibility(viewId, View.VISIBLE)
        v.setTextViewText(viewId, line.first)
        v.setTextColor(viewId, line.second)
      }
    }

    private fun statusLine(s: WidgetSnapshot, now: Date): Pair<String, Int>? {
      val alert = s.alert
      val target = s.target
      if (alert != null && s.clockStart != null) {
        if (!alert.at.after(now)) return "עברת ${Fmt.number(alert.hours)} שעות" to ORANGE
        val reach = target?.reachAt
        if (reach != null && reach.after(now) && reach.before(alert.at)) {
          return "יעד ב-${Fmt.clock(reach)}" to ACCENT
        }
        return "${Fmt.number(alert.hours)} שעות ב-${Fmt.clock(alert.at)}" to MUTED
      }
      if (target == null || (!s.isFor(now) && s.clockStart == null)) return null
      if (target.met) return "עמדת במינימום ✓" to GREEN
      target.reachAt?.let { reach ->
        return if (!reach.after(now)) "הגעת ליעד ✓" to GREEN else "יעד ב-${Fmt.clock(reach)}" to ACCENT
      }
      return "יעד היום ${Fmt.hours(target.hours)}" to ACCENT
    }

    /** Progress toward the weekly/monthly contract minimum. */
    private fun target(v: RemoteViews, s: WidgetSnapshot, now: Date, ids: Ids) {
      val t = s.target
      val minimum = t?.minimum ?: 0.0
      val container = ids.target ?: return
      if (t == null || minimum <= 0) {
        v.setViewVisibility(container, View.GONE)
        return
      }
      val done = (t.worked ?: 0.0) + s.loggedToday(now)
      v.setViewVisibility(container, View.VISIBLE)
      v.setTextViewText(ids.targetLabel!!, if (t.basis == "monthly") "מינימום חודשי" else "מינימום שבועי")
      v.setTextViewText(ids.targetValue!!, "${Fmt.hours(done)} / ${Fmt.hours(minimum)}")
      val max = (minimum * 60).roundToInt()
      val progress = (minimum.coerceAtMost(done) * 60).roundToInt()
      val met = done >= minimum
      val bar = ids.bar!!
      val barDone = ids.barDone!!
      v.setViewVisibility(bar, if (met) View.GONE else View.VISIBLE)
      v.setViewVisibility(barDone, if (met) View.VISIBLE else View.GONE)
      v.setProgressBar(if (met) barDone else bar, max, progress, false)
    }

    /** Week hours, month hours, month-end forecast. */
    private fun tiles(v: RemoteViews, s: WidgetSnapshot, ids: Ids) {
      v.setTextViewText(ids.week!!, Fmt.hours(s.weekHours ?: 0.0))
      v.setTextViewText(ids.monthHoursTitle!!, "שעות ב${s.monthLabel}")
      v.setTextViewText(ids.monthHours!!, Fmt.hours(s.monthHours))
      v.setTextViewText(ids.forecast!!, Fmt.money(s.forecastNet ?: s.monthNet))
    }

    /** One row per job: name, hours this month, net this month (and today's hours on the large widget). */
    private fun jobs(v: RemoteViews, s: WidgetSnapshot, ids: Ids) {
      ids.jobs.forEachIndexed { i, row ->
        val job = s.jobs.getOrNull(i)
        if (job == null) {
          v.setViewVisibility(row.row, View.GONE)
        } else {
          v.setViewVisibility(row.row, View.VISIBLE)
          // Today's hours right beside the name: "אורט · היום 5:33".
          if (ids.jobToday && job.today > 0) {
            val today = "היום ${Fmt.hours(job.today)}"
            val text = SpannableStringBuilder("${job.name} · $today")
            text.setSpan(
              ForegroundColorSpan(ACCENT),
              text.length - today.length,
              text.length,
              Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
            v.setTextViewText(row.name, text)
          } else {
            v.setTextViewText(row.name, job.name)
          }
          v.setTextViewText(row.hours, "${Fmt.hours(job.hours)} ש׳")
          v.setTextViewText(row.net, Fmt.money(job.net))
        }
      }
    }

    /** Start/end shift buttons: each opens the app with its link. */
    private fun actions(context: Context, v: RemoteViews, id: Int, s: WidgetSnapshot, buttons: List<Int>) {
      buttons.forEachIndexed { i, button ->
        val action = s.actions.getOrNull(i)
        if (action == null) {
          v.setViewVisibility(button, View.GONE)
        } else {
          v.setViewVisibility(button, View.VISIBLE)
          v.setTextViewText(button, (if (action.isEnd) "■ " else "▶ ") + action.title)
          v.setInt(
            button,
            "setBackgroundResource",
            if (action.isEnd) R.drawable.salary_widget_btn_end else R.drawable.salary_widget_btn_start,
          )
          v.setOnClickPendingIntent(button, link(context, action.url, id, i + 1))
        }
      }
    }

    /** "●○○ ‹": which page is showing, tap for the next. */
    private fun pageLabel(page: Int): CharSequence {
      val text = SpannableStringBuilder()
      for (i in 0 until 3) {
        val start = text.length
        text.append("●")
        text.setSpan(
          ForegroundColorSpan(if (i == page) ACCENT else DOT_OFF),
          start,
          text.length,
          Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
        )
      }
      return text.append(" ‹")
    }

    private fun link(context: Context, url: String, widgetId: Int, slot: Int): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      return PendingIntent.getActivity(
        context,
        widgetId * 10 + slot,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    /**
     * Redraw at midnight ("today" starts over) and, on a running shift, when
     * the target or the alert hour is reached.
     */
    private fun scheduleRefresh(context: Context, s: WidgetSnapshot?) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val now = System.currentTimeMillis()
      val midnight = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR, 1)
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 5)
        set(Calendar.MILLISECOND, 0)
      }.timeInMillis
      var next = midnight
      if (s?.clockStart != null) {
        listOfNotNull(s.target?.reachAt?.time, s.alert?.at?.time)
          .filter { it > now }
          .minOrNull()
          ?.let { if (it < next) next = it }
      }
      val intent = Intent(context, SalaryWidgetProvider::class.java).setAction(ACTION_REFRESH)
      val pending = PendingIntent.getBroadcast(
        context,
        0,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      try {
        alarms.set(AlarmManager.RTC, next, pending)
      } catch (e: Exception) {
        // The 30-minute update period still redraws it.
      }
    }
  }

  // MARK: view ids of each layout

  private class JobRow(val row: Int, val name: Int, val hours: Int, val net: Int)

  private class Ids(
    val dot: Int = 0,
    val label: Int = 0,
    val timer: Int = 0,
    val hours: Int = 0,
    val status: Int? = null,
    val target: Int? = null,
    val targetLabel: Int? = null,
    val targetValue: Int? = null,
    val bar: Int? = null,
    val barDone: Int? = null,
    val week: Int? = null,
    val monthHoursTitle: Int? = null,
    val monthHours: Int? = null,
    val forecast: Int? = null,
    val jobs: List<JobRow> = emptyList(),
    /** Job rows show today's hours too. */
    val jobToday: Boolean = false,
  ) {
    companion object {
      val SMALL = Ids(R.id.s_dot, R.id.s_label, R.id.s_timer, R.id.s_hours, R.id.s_status)
      val MEDIUM = Ids(
        R.id.m_dot, R.id.m_label, R.id.m_timer, R.id.m_hours, R.id.m_status,
        jobs = listOf(
          JobRow(R.id.m_job1, R.id.m_job1_name, R.id.m_job1_hours, R.id.m_job1_net),
          JobRow(R.id.m_job2, R.id.m_job2_name, R.id.m_job2_hours, R.id.m_job2_net),
        ),
      )
      val JOBS_PAGE = Ids(
        jobs = listOf(
          JobRow(R.id.j_job1, R.id.j_job1_name, R.id.j_job1_hours, R.id.j_job1_net),
          JobRow(R.id.j_job2, R.id.j_job2_name, R.id.j_job2_hours, R.id.j_job2_net),
          JobRow(R.id.j_job3, R.id.j_job3_name, R.id.j_job3_hours, R.id.j_job3_net),
        ),
      )
      val TARGET_PAGE = Ids(
        target = R.id.t_target, targetLabel = R.id.t_target_label, targetValue = R.id.t_target_value,
        bar = R.id.t_bar, barDone = R.id.t_bar_done,
        week = R.id.t_week, monthHoursTitle = R.id.t_mhours_title, monthHours = R.id.t_mhours,
        forecast = R.id.t_forecast,
      )
      val LARGE = Ids(
        R.id.l_dot, R.id.l_label, R.id.l_timer, R.id.l_hours, R.id.l_status,
        target = R.id.l_target, targetLabel = R.id.l_target_label, targetValue = R.id.l_target_value,
        bar = R.id.l_bar, barDone = R.id.l_bar_done,
        week = R.id.l_week, monthHoursTitle = R.id.l_mhours_title, monthHours = R.id.l_mhours,
        forecast = R.id.l_forecast,
        jobs = listOf(
          JobRow(R.id.l_job1, R.id.l_job1_name, R.id.l_job1_hours, R.id.l_job1_net),
          JobRow(R.id.l_job2, R.id.l_job2_name, R.id.l_job2_hours, R.id.l_job2_net),
          JobRow(R.id.l_job3, R.id.l_job3_name, R.id.l_job3_hours, R.id.l_job3_net),
        ),
        jobToday = true,
      )
    }
  }
}

/** Same formats as the iOS widget. */
private object Fmt {
  fun hours(h: Double): String {
    val total = (h * 60).roundToInt()
    return String.format(Locale.US, "%d:%02d", total / 60, total % 60)
  }

  /** 8 -> "8", 8.5 -> "8.5" */
  fun number(h: Double): String =
    if (h == Math.rint(h)) h.toLong().toString() else String.format(Locale.US, "%.1f", h)

  fun clock(d: Date): String = SimpleDateFormat("HH:mm", Locale.US).format(d)

  fun money(v: Double): String {
    val f = NumberFormat.getIntegerInstance(Locale("he", "IL"))
    return "₪" + f.format(Math.round(v))
  }
}
