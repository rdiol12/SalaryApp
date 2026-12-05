package expo.modules.salarywidget

import android.content.Context
import android.content.SharedPreferences

/** The app's snapshot and each widget's page, kept in SharedPreferences. */
object WidgetStore {
  const val PREFS = "salary_widget"
  private const val SNAPSHOT_KEY = "widgetSnapshot"
  private const val PAGE_COUNT = 3

  private fun prefs(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun saveSnapshot(context: Context, json: String) {
    prefs(context).edit().putString(SNAPSHOT_KEY, json).apply()
  }

  fun snapshot(context: Context): WidgetSnapshot? =
    prefs(context).getString(SNAPSHOT_KEY, null)?.let { WidgetSnapshot.parse(it) }

  /** Medium widget page: today / month by job / target and forecast. */
  fun page(context: Context, widgetId: Int): Int =
    prefs(context).getInt("page_$widgetId", 0).takeIf { it in 0 until PAGE_COUNT } ?: 0

  fun nextPage(context: Context, widgetId: Int) {
    prefs(context).edit().putInt("page_$widgetId", (page(context, widgetId) + 1) % PAGE_COUNT).apply()
  }

  fun forget(context: Context, widgetIds: IntArray) {
    val edit = prefs(context).edit()
    widgetIds.forEach { edit.remove("page_$it") }
    edit.apply()
  }
}
