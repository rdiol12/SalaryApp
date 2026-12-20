package expo.modules.salarywidget

import org.json.JSONArray
import org.json.JSONObject

/**
 * Every app's widget as בית wrote it (src/bayit/engine/appWidgets.js):
 * items already filled in, per size. Read by AppsWidgetProvider.
 */
data class AppWidgetFeed(val rtl: Boolean, val apps: List<App>) {
  data class Row(val label: String, val value: String)

  data class Item(
    val type: String,
    val text: String,
    val color: String?,
    val muted: Boolean,
    val rows: List<Row>,
    val value: Double,
    val label: String?,
    val url: String?,
  )

  data class App(
    val id: String,
    val name: String,
    val emoji: String,
    val color: String?,
    val background: String?,
    val link: String?,
    val small: List<Item>,
    val medium: List<Item>,
    val large: List<Item>,
  )

  companion object {
    fun parse(json: String): AppWidgetFeed? = try {
      val o = JSONObject(json)
      val list = o.optJSONArray("apps") ?: JSONArray()
      val apps = (0 until list.length()).mapNotNull { i -> list.optJSONObject(i)?.let(::app) }
      AppWidgetFeed(o.optBoolean("rtl", true), apps)
    } catch (e: Exception) {
      null
    }

    private fun str(o: JSONObject, key: String): String? =
      if (o.has(key) && !o.isNull(key)) o.optString(key) else null

    private fun app(o: JSONObject): App? {
      val id = str(o, "id") ?: return null
      val sizes = o.optJSONObject("sizes") ?: JSONObject()
      val small = items(sizes.optJSONArray("small"))
      val medium = items(sizes.optJSONArray("medium"))
      val large = items(sizes.optJSONArray("large"))
      return App(
        id = id,
        name = str(o, "name") ?: "",
        emoji = str(o, "emoji") ?: "",
        color = str(o, "color"),
        background = str(o, "background"),
        link = str(o, "link"),
        small = small.ifEmpty { medium },
        medium = medium.ifEmpty { small },
        large = large.ifEmpty { medium },
      )
    }

    private fun items(a: JSONArray?): List<Item> {
      if (a == null) return emptyList()
      return (0 until a.length()).mapNotNull { i ->
        val o = a.optJSONObject(i) ?: return@mapNotNull null
        val rowsJson = o.optJSONArray("items")
        val rows = if (rowsJson == null) emptyList() else (0 until rowsJson.length()).mapNotNull { k ->
          rowsJson.optJSONObject(k)?.let { Row(it.optString("label"), it.optString("value")) }
        }
        Item(
          type = o.optString("type"),
          text = o.optString("text"),
          color = str(o, "color"),
          muted = o.optBoolean("muted", false),
          rows = rows,
          value = o.optDouble("value", 0.0).let { if (it.isNaN()) 0.0 else it },
          label = str(o, "label"),
          url = str(o, "url"),
        )
      }
    }
  }
}
