package expo.modules.salarywidget

import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app hand the home screen widget its data (Android side). */
class SalaryWidgetBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SalaryWidgetBridge")

    /** Stores the snapshot (JSON) where the widget reads it and redraws it. */
    Function("setSnapshot") { json: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        false
      } else {
        WidgetStore.saveSnapshot(context, json)
        SalaryWidgetProvider.updateAll(context)
        true
      }
    }

    /** Every app's widget, one feed, for the "אפליקציות בית" widget. */
    Function("setAppWidgets") { json: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        false
      } else {
        if (WidgetStore.saveAppWidgets(context, json)) AppsWidgetProvider.updateAll(context)
        true
      }
    }

    /**
     * Asks the launcher to pin a home screen icon that opens `url` (a mini
     * app's salarypro://app?id=... link). The launcher shows its own
     * "Add to home screen?" prompt. iconBase64 is a PNG. Returns false when
     * the launcher can't pin icons.
     */
    Function("pinShortcut") { id: String, label: String, url: String, iconBase64: String? ->
      val context = appContext.reactContext?.applicationContext
      if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        false
      } else {
        val manager = context.getSystemService(ShortcutManager::class.java)
        if (manager == null || !manager.isRequestPinShortcutSupported) {
          false
        } else {
          val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            setPackage(context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
          }
          val builder = ShortcutInfo.Builder(context, "miniapp-$id")
            .setShortLabel(label.take(25).ifEmpty { "App" })
            .setLongLabel(label.take(50).ifEmpty { "App" })
            .setIntent(intent)
          val bitmap = try {
            iconBase64?.let {
              val bytes = Base64.decode(it, Base64.DEFAULT)
              BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }
          } catch (e: Exception) {
            null
          }
          if (bitmap != null) {
            ShortcutBadges.keepIcon(context, id, bitmap)
            builder.setIcon(Icon.createWithAdaptiveBitmap(bitmap))
          } else {
            builder.setIcon(Icon.createWithResource(context, context.applicationInfo.icon))
          }
          manager.requestPinShortcut(builder.build(), null)
        }
      }
    }

    /** Each pinned app icon's badge: JSON { appId: count }. Returns how many icons changed. */
    Function("setShortcutBadges") { json: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) 0 else {
        val counts = mutableMapOf<String, Int>()
        try {
          val obj = org.json.JSONObject(json)
          for (key in obj.keys()) counts[key] = obj.optInt(key, 0)
        } catch (_: Exception) {}
        ShortcutBadges.apply(context, counts)
      }
    }

    /** Every app inside בית (src/bayit/engine/appSystem.js), kept for the widget and the share menu. */
    Function("setAppIndex") { json: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) false else {
        BayitSystem.saveIndex(context, json)
        true
      }
    }

    /** An app's "Live Activity": an ongoing notification (null ends it). */
    Function("setAppActivity") { appId: String, json: String? ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) false else BayitSystem.setActivity(context, appId, json)
    }

    /** Siri / Shortcuts are iPhone only: nothing waits here. */
    Function("takePendingLink") { "" }

    /** Things shared to בית from the share menu (JSON), read once. */
    Function("takeSharedItems") {
      val context = appContext.reactContext?.applicationContext
      if (context == null) null else {
        BayitSystem.takeIntent(context, appContext.currentActivity?.intent)
        BayitSystem.takeShares(context)
      }
    }

    /** Asks the launcher to add the "אפליקציות בית" widget already showing this app. */
    Function("pinAppWidget") { appId: String ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) false else BayitSystem.pinAppWidget(context, appId)
    }

    /** What this build's native parts can do, checked on the phone (JSON). */
    Function("selfTest") {
      val context = appContext.reactContext?.applicationContext
      if (context == null) "[]" else BayitSystem.selfTest(context)
    }

    Events("onShared", "onPendingLink")

    // A share while בית is already open arrives as a new intent.
    OnNewIntent { intent ->
      val context = appContext.reactContext?.applicationContext
      if (context != null && BayitSystem.takeIntent(context, intent)) sendEvent("onShared", mapOf<String, Any>())
    }

    /** Android needs no App Group: the widget runs in the app's own process. */
    Function("getAppGroup") {
      WidgetStore.PREFS
    }
  }
}
