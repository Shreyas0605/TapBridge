package app.tapbridge.control

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Taps, swipes and types for the helper, and shows the banner with the Stop button. */
class ControlService : AccessibilityService() {
  companion object {
    @Volatile
    internal var instance: ControlService? = null
      private set

    internal fun screenSize(context: Context): Point {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val b = wm.maximumWindowMetrics.bounds
        return Point(b.width(), b.height())
      }
      val p = Point()
      @Suppress("DEPRECATION")
      wm.defaultDisplay.getRealSize(p)
      return p
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private var banner: View? = null
  private var timer: TextView? = null
  private var ring: View? = null

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
    Session.emit("onAccess", mapOf("on" to true))
    if (Session.active) showBanner()
  }

  override fun onDestroy() {
    hideBanner()
    if (instance === this) instance = null
    Session.emit("onAccess", mapOf("on" to false))
    super.onDestroy()
  }

  // Screen contents are never read here. The system requires the method.
  override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit

  override fun onInterrupt() = Unit

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    if (Session.active) Session.emit("onScreen")
  }

  // ---- acting on the phone ----

  internal data class Finger(val points: List<Double>, val start: Long, val duration: Long)

  internal fun gesture(fingers: List<Finger>): Boolean {
    if (!Session.active || fingers.isEmpty()) return false
    val size = screenSize(this)
    fun x(v: Double) = min(size.x - 1f, max(0f, (v * size.x).toFloat()))
    fun y(v: Double) = min(size.y - 1f, max(0f, (v * size.y).toFloat()))
    val g = GestureDescription.Builder()
    for (f in fingers) {
      val path = Path()
      path.moveTo(x(f.points[0]), y(f.points[1]))
      for (i in 2 until f.points.size - 1 step 2) path.lineTo(x(f.points[i]), y(f.points[i + 1]))
      g.addStroke(GestureDescription.StrokeDescription(path, f.start, max(1, f.duration)))
    }
    val first = fingers[0].points
    main.post { flash(x(first[0]), y(first[1]), 350) }
    return dispatchGesture(g.build(), null, null)
  }

  internal fun key(name: String): Boolean {
    if (!Session.active) return false
    val action = when (name) {
      "back" -> GLOBAL_ACTION_BACK
      "home" -> GLOBAL_ACTION_HOME
      "recents" -> GLOBAL_ACTION_RECENTS
      "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
      "quick" -> GLOBAL_ACTION_QUICK_SETTINGS
      else -> return false
    }
    return performGlobalAction(action)
  }

  internal fun point(px: Double, py: Double) {
    if (!Session.active) return
    val size = screenSize(this)
    main.post { flash((px * size.x).toFloat(), (py * size.y).toFloat(), 1500) }
  }

  internal fun type(text: String): Boolean {
    if (!Session.active) return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val line = inputMethod?.currentInputConnection
      if (inputMethod?.currentInputStarted == true && line != null) {
        line.commitText(text, 1, null)
        return true
      }
    }
    return edit { old, from, to -> Pair(old.substring(0, from) + text + old.substring(to), from + text.length) }
  }

  internal fun erase(): Boolean {
    if (!Session.active) return false
    if (press(KeyEvent.KEYCODE_DEL)) return true
    return edit { old, from, to ->
      val start = if (from == to) max(0, from - 1) else from
      Pair(old.substring(0, start) + old.substring(to), start)
    }
  }

  internal fun enter(): Boolean {
    if (!Session.active) return false
    if (press(KeyEvent.KEYCODE_ENTER)) return true
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
    val node = findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
    return node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
  }

  private fun press(code: Int): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false
    val line = inputMethod?.currentInputConnection
    if (inputMethod?.currentInputStarted != true || line == null) return false
    line.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
    line.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    return true
  }

  /** Older phones: replace the text of the box that has the cursor. */
  private fun edit(change: (old: String, from: Int, to: Int) -> Pair<String, Int>): Boolean {
    val node = findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
    if (!node.isEditable) return false
    // A password box only gives back dots, and a hint is not real text.
    val hint = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.isShowingHintText
    val old = if (node.isPassword || hint) "" else node.text?.toString().orEmpty()
    val a = node.textSelectionStart.let { if (it in 0..old.length) it else old.length }
    val b = node.textSelectionEnd.let { if (it in 0..old.length) it else old.length }
    val (text, cursor) = change(old, min(a, b), max(a, b))
    val ok = node.performAction(
      AccessibilityNodeInfo.ACTION_SET_TEXT,
      Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text) }
    )
    node.performAction(
      AccessibilityNodeInfo.ACTION_SET_SELECTION,
      Bundle().apply {
        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, cursor)
        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, cursor)
      }
    )
    return ok
  }

  // ---- what the owner sees ----

  private val density get() = resources.displayMetrics.density
  private fun dp(v: Int) = (v * density).roundToInt()
  private val windows get() = getSystemService(Context.WINDOW_SERVICE) as WindowManager

  private val count = object : Runnable {
    override fun run() {
      val t = timer ?: return
      val s = (System.currentTimeMillis() - Session.startedAt) / 1000
      t.text = String.format("%d:%02d", s / 60, s % 60)
      main.postDelayed(this, 1000)
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  internal fun showBanner() {
    hideBanner()
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(16), dp(6), dp(6), dp(6))
      background = GradientDrawable().apply {
        cornerRadius = dp(28).toFloat()
        setColor(Color.parseColor("#F2101312"))
        setStroke(dp(2), Color.parseColor("#FFB627"))
      }
    }
    val words = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    words.addView(TextView(this).apply {
      text = Session.labels.helping
      setTextColor(Color.WHITE)
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
      maxWidth = dp(190)
      ellipsize = android.text.TextUtils.TruncateAt.END
    })
    timer = TextView(this).apply {
      setTextColor(Color.parseColor("#B8C1BB"))
      textSize = 12f
    }
    words.addView(timer)
    row.addView(words, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(14) })
    row.addView(TextView(this).apply {
      text = Session.labels.stop
      setTextColor(Color.WHITE)
      textSize = 16f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      minWidth = dp(84)
      minHeight = dp(48)
      setPadding(dp(18), 0, dp(18), 0)
      background = GradientDrawable().apply {
        cornerRadius = dp(24).toFloat()
        setColor(Color.parseColor("#D92D3A"))
      }
      setOnClickListener { Session.stopPressed() }
    })

    val at = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
      y = dp(8)
    }
    // Drag it up or down when it covers something.
    var fromY = 0
    var touchY = 0f
    row.setOnTouchListener { v, e ->
      when (e.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          fromY = at.y
          touchY = e.rawY
        }
        MotionEvent.ACTION_MOVE -> {
          val limit = screenSize(this).y - v.height - dp(48)
          at.y = min(max(0, limit), max(0, fromY + (e.rawY - touchY).roundToInt()))
          runCatching { windows.updateViewLayout(v, at) }
        }
      }
      true
    }
    runCatching { windows.addView(row, at) }.onSuccess {
      banner = row
      main.removeCallbacks(count)
      main.post(count)
    }
  }

  internal fun hideBanner() {
    main.removeCallbacks(count)
    timer = null
    banner?.let { runCatching { windows.removeView(it) } }
    banner = null
    ring?.let { runCatching { windows.removeView(it) } }
    ring = null
  }

  /** Shows the owner where the helper touched. */
  private fun flash(x: Float, y: Float, forMs: Long) {
    if (!Session.active) return
    val size = dp(56)
    val at = WindowManager.LayoutParams(
      size, size,
      WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      this.x = (x - size / 2f).roundToInt()
      this.y = (y - size / 2f).roundToInt()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }
    val dot = ring ?: View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#55FFB627"))
        setStroke(dp(3), Color.parseColor("#FFB627"))
      }
    }
    runCatching {
      if (ring == null) {
        windows.addView(dot, at)
        ring = dot
      } else {
        windows.updateViewLayout(dot, at)
      }
    }
    dot.animate().cancel()
    dot.alpha = 1f
    dot.animate().alpha(0f).setStartDelay(forMs).setDuration(250).start()
  }
}
