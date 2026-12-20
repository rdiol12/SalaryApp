package expo.modules.salarywidget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Shown when an "אפליקציות בית" widget is added (and from its settings on
 * Android 12+): the apps that have a widget, from the feed בית wrote. Picking
 * one saves it for that widget. Built in code, so it needs no layout file.
 */
class AppsWidgetConfigureActivity : Activity() {
  private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
      ?: AppWidgetManager.INVALID_APPWIDGET_ID
    // Leaving without a choice cancels adding the widget.
    setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
      finish()
      return
    }
    val apps = WidgetStore.appWidgets(this)?.apps.orEmpty()
    if (apps.size <= 1) {
      // Nothing to choose: show the only app (or the empty message).
      apps.firstOrNull()?.let { WidgetStore.chooseApp(this, widgetId, it.id) }
      done()
      return
    }

    val dp = { v: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt() }
    val list = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(16), dp(16), dp(16), dp(8))
      layoutDirection = View.LAYOUT_DIRECTION_RTL
    }
    list.addView(TextView(this).apply {
      text = "איזו אפליקציה להציג?"
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      setTextColor(Color.parseColor("#2B2F33"))
      setPadding(0, 0, 0, dp(8))
    })
    apps.forEach { app ->
      list.addView(TextView(this).apply {
        text = listOf(app.emoji, app.name).filter { it.isNotEmpty() }.joinToString("  ")
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
        setTextColor(Color.parseColor("#2B2F33"))
        gravity = Gravity.CENTER_VERTICAL or Gravity.START
        setPadding(dp(4), dp(12), dp(4), dp(12))
        isClickable = true
        setOnClickListener {
          WidgetStore.chooseApp(this@AppsWidgetConfigureActivity, widgetId, app.id)
          done()
        }
      })
    }
    setContentView(ScrollView(this).apply { addView(list) })
  }

  private fun done() {
    val manager = AppWidgetManager.getInstance(this)
    AppsWidgetProvider.render(this, manager, widgetId, WidgetStore.appWidgets(this))
    setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    finish()
  }
}
