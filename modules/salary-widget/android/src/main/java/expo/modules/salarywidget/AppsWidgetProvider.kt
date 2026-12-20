package expo.modules.salarywidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews

/**
 * "אפליקציות בית": the widget of any app inside בית, drawn from the feed
 * בית writes (WidgetStore.appWidgets). Each widget shows the app picked for
 * it in AppsWidgetConfigureActivity, or the first app. The Android twin of
 * targets/widget/AppsWidget.swift.
 */
class AppsWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val feed = WidgetStore.appWidgets(context)
    ids.forEach { render(context, manager, it, feed) }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    render(context, manager, id, WidgetStore.appWidgets(context))
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    WidgetStore.forget(context, ids)
  }

  companion object {
    private const val MEDIUM_MIN_WIDTH = 220f
    private const val LARGE_MIN_HEIGHT = 280f
    private val ACCENT = Color.parseColor("#3E8ED0")

    private enum class Size { SMALL, MEDIUM, LARGE }

    /** Redraws every "אפליקציות בית" widget (after בית saved a new feed). */
    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, AppsWidgetProvider::class.java))
      val feed = WidgetStore.appWidgets(context)
      ids.forEach { render(context, manager, it, feed) }
    }

    fun render(context: Context, manager: AppWidgetManager, id: Int, feed: AppWidgetFeed?) {
      val chosen = WidgetStore.chosenApp(context, id)
      val app = feed?.apps?.firstOrNull { it.id == chosen } ?: feed?.apps?.firstOrNull()
      val rtl = feed?.rtl ?: true
      val views = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        RemoteViews(
          mapOf(
            SizeF(0f, 0f) to build(context, id, app, rtl, Size.SMALL),
            SizeF(MEDIUM_MIN_WIDTH, 0f) to build(context, id, app, rtl, Size.MEDIUM),
            SizeF(MEDIUM_MIN_WIDTH, LARGE_MIN_HEIGHT) to build(context, id, app, rtl, Size.LARGE),
          ),
        )
      } else {
        build(context, id, app, rtl, sizeOf(manager.getAppWidgetOptions(id)))
      }
      manager.updateAppWidget(id, views)
    }

    private fun sizeOf(options: Bundle?): Size {
      val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
      val height = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
      return when {
        width == 0 -> Size.SMALL
        width >= MEDIUM_MIN_WIDTH && height >= LARGE_MIN_HEIGHT -> Size.LARGE
        width >= MEDIUM_MIN_WIDTH -> Size.MEDIUM
        else -> Size.SMALL
      }
    }

    private fun parse(hex: String?, fallback: Int): Int = try {
      if (hex != null && hex.length == 7 && hex.startsWith("#")) Color.parseColor(hex) else fallback
    } catch (e: Exception) {
      fallback
    }

    private fun build(context: Context, widgetId: Int, app: AppWidgetFeed.App?, rtl: Boolean, size: Size): RemoteViews {
      val pkg = context.packageName
      val root = RemoteViews(pkg, if (rtl) R.layout.apps_widget_rtl else R.layout.apps_widget)
      root.removeAllViews(R.id.apps_items)
      if (app == null) {
        root.addView(R.id.apps_items, text(pkg, R.layout.apps_widget_title, "בית", null))
        root.addView(R.id.apps_items, text(pkg, R.layout.apps_widget_text, "אין עדיין אפליקציה עם ווידג׳ט. באפליקציות שבונים בבית אפשר להוסיף ווידג׳ט, והוא יופיע כאן.", null))
        root.setOnClickPendingIntent(android.R.id.background, link(context, "salarypro://open", widgetId, 0))
        return root
      }
      val accent = parse(app.color, ACCENT)
      app.background?.let { root.setInt(android.R.id.background, "setBackgroundColor", parse(it, Color.WHITE)) }
      val items = when (size) {
        Size.SMALL -> app.small
        Size.MEDIUM -> app.medium
        Size.LARGE -> app.large
      }
      var slot = 1
      var firstButton: String? = null
      for (item in items) {
        val color = item.color?.let { parse(it, accent) }
        when (item.type) {
          "title" -> {
            val label = listOf(app.emoji, item.text.ifEmpty { app.name }).filter { it.isNotEmpty() }.joinToString(" ")
            root.addView(R.id.apps_items, text(pkg, R.layout.apps_widget_title, label, color))
          }
          "value" -> root.addView(R.id.apps_items, text(pkg, R.layout.apps_widget_value, item.text, color ?: accent))
          "text" -> {
            val v = text(pkg, R.layout.apps_widget_text, item.text, color)
            if (item.muted && color == null) v.setTextColor(R.id.apps_text, Color.parseColor("#6B7280"))
            root.addView(R.id.apps_items, v)
          }
          "stats" -> {
            val row = RemoteViews(pkg, R.layout.apps_widget_stats)
            item.rows.forEach { r ->
              val cell = RemoteViews(pkg, R.layout.apps_widget_stat)
              cell.setTextViewText(R.id.apps_label, r.label)
              cell.setTextViewText(R.id.apps_value, r.value)
              row.addView(R.id.apps_row, cell)
            }
            root.addView(R.id.apps_items, row)
          }
          "list" -> item.rows.forEach { r ->
            val line = RemoteViews(pkg, R.layout.apps_widget_line)
            line.setTextViewText(R.id.apps_label, r.label)
            line.setTextViewText(R.id.apps_value, r.value)
            line.setTextColor(R.id.apps_value, color ?: accent)
            root.addView(R.id.apps_items, line)
          }
          "progress" -> {
            val bar = RemoteViews(pkg, R.layout.apps_widget_progress)
            item.label?.takeIf { it.isNotEmpty() }?.let {
              bar.setTextViewText(R.id.apps_label, it)
              bar.setViewVisibility(R.id.apps_label, View.VISIBLE)
            }
            bar.setProgressBar(R.id.apps_bar, 1000, (item.value.coerceIn(0.0, 1.0) * 1000).toInt(), false)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && (color ?: accent) != ACCENT) {
              bar.setColorStateList(R.id.apps_bar, "setProgressTintList", ColorStateList.valueOf(color ?: accent))
            }
            root.addView(R.id.apps_items, bar)
          }
          "button" -> {
            val url = item.url ?: continue
            if (firstButton == null) firstButton = url
            val b = text(pkg, R.layout.apps_widget_button, item.text, Color.WHITE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && (color ?: accent) != ACCENT) {
              b.setColorStateList(R.id.apps_text, "setBackgroundTintList", ColorStateList.valueOf(color ?: accent))
            }
            b.setOnClickPendingIntent(R.id.apps_text, link(context, url, widgetId, slot++))
            root.addView(R.id.apps_items, b)
          }
          "spacer" -> root.addView(R.id.apps_items, RemoteViews(pkg, R.layout.apps_widget_spacer))
        }
      }
      // A small widget is one tap target: its first button, like on iPhone.
      val tap = if (size == Size.SMALL && firstButton != null) firstButton else app.link ?: "salarypro://open"
      root.setOnClickPendingIntent(android.R.id.background, link(context, tap, widgetId, 0))
      return root
    }

    private fun text(pkg: String, layout: Int, value: String, color: Int?): RemoteViews {
      val v = RemoteViews(pkg, layout)
      v.setTextViewText(R.id.apps_text, value)
      if (color != null) v.setTextColor(R.id.apps_text, color)
      return v
    }

    private fun link(context: Context, url: String, widgetId: Int, slot: Int): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      return PendingIntent.getActivity(
        context,
        widgetId * 100 + 50 + slot,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }
  }
}
