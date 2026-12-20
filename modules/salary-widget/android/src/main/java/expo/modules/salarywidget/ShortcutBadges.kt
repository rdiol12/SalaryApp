package expo.modules.salarywidget

import android.content.Context
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import java.io.File

/**
 * A badge on the home screen icon of each app inside בית (Android).
 *
 * Android has no per-icon badge API for pinned shortcuts, but a pinned
 * shortcut's picture can be replaced (ShortcutManager.updateShortcuts). So
 * בית keeps the picture each icon was pinned with, and when an app's count
 * changes it draws the red count onto a copy and swaps the icon's picture.
 * Launchers that keep the old picture just show no number.
 */
object ShortcutBadges {
  private fun dir(context: Context) = File(context.filesDir, "shortcut-icons").apply { mkdirs() }
  private fun shortcutId(appId: String) = "miniapp-$appId"
  private fun safe(appId: String) = appId.replace(Regex("[^\\w.-]"), "_")

  /** Keeps the picture an icon was pinned with (pinShortcut). */
  fun keepIcon(context: Context, appId: String, bitmap: Bitmap) {
    try {
      File(dir(context), "${safe(appId)}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    } catch (_: Exception) {}
  }

  private fun baseIcon(context: Context, appId: String): Bitmap? {
    val file = File(dir(context), "${safe(appId)}.png")
    return if (file.exists()) BitmapFactory.decodeFile(file.path) else null
  }

  /** The picture with the count drawn on it (in the adaptive icon's visible part). */
  fun withCount(base: Bitmap, count: Int): Bitmap {
    val out = base.copy(Bitmap.Config.ARGB_8888, true)
    if (count <= 0) return out
    val canvas = Canvas(out)
    val w = out.width.toFloat()
    // Adaptive icons show the middle 72 of 108: keep the badge inside it.
    val r = w * 0.115f
    val cx = w * 0.82f - r
    val cy = w * 0.18f + r
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(255, 59, 48) }
    val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    canvas.drawCircle(cx, cy, r * 1.12f, ring)
    canvas.drawCircle(cx, cy, r, fill)
    val text = if (count > 99) "99+" else count.toString()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      typeface = Typeface.DEFAULT_BOLD
      textAlign = Paint.Align.CENTER
      textSize = r * (if (text.length > 2) 0.85f else if (text.length > 1) 1.05f else 1.3f)
    }
    canvas.drawText(text, cx, cy - (paint.descent() + paint.ascent()) / 2, paint)
    return out
  }

  /**
   * Sets each pinned app icon's count: counts is appId -> number (0 clears).
   * Returns how many icons were changed.
   */
  fun apply(context: Context, counts: Map<String, Int>): Int {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return 0
    val manager = context.getSystemService(ShortcutManager::class.java) ?: return 0
    val prefs = context.getSharedPreferences("bayit_badges", Context.MODE_PRIVATE)
    val pinned = try { manager.pinnedShortcuts.map { it.id }.toSet() } catch (_: Exception) { emptySet() }
    val changed = mutableListOf<ShortcutInfo>()
    for ((appId, raw) in counts) {
      val count = raw.coerceIn(0, 999)
      val id = shortcutId(appId)
      if (id !in pinned) continue
      if (prefs.getInt(id, 0) == count) continue
      val base = baseIcon(context, appId) ?: continue
      changed.add(ShortcutInfo.Builder(context, id).setIcon(Icon.createWithAdaptiveBitmap(withCount(base, count))).build())
      prefs.edit().putInt(id, count).apply()
    }
    if (changed.isEmpty()) return 0
    return try {
      manager.updateShortcuts(changed)
      changed.size
    } catch (_: Exception) {
      0
    }
  }
}
