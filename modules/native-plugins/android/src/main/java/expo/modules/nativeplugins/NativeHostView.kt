package expo.modules.nativeplugins

import android.content.Context
import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Holds one native View from the runtime bridge, filling this view. */
class NativeHostView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var hosted: View? = null

  fun attach(refId: String?) {
    hosted?.let { removeView(it) }
    hosted = null
    val v = refId?.let { JavaRuntime.objectFor(it) } as? View ?: return
    (v.parent as? ViewGroup)?.removeView(v)
    addView(v, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    hosted = v
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    hosted?.let {
      it.measure(MeasureSpec.makeMeasureSpec(r - l, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(b - t, MeasureSpec.EXACTLY))
      it.layout(0, 0, r - l, b - t)
    }
  }
}
