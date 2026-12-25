package app.tapbridge.control

import android.os.Handler
import android.os.Looper
import java.lang.ref.WeakReference

/** What the owner's language calls things on the banner and the notification. */
data class Labels(val helping: String, val stop: String, val note: String)

/**
 * The one help session that can be running. Every action on the phone checks
 * [active] first, so the accessibility service does nothing outside a session.
 */
internal object Session {
  @Volatile
  var active = false
    private set
  var labels = Labels("", "", "")
    private set
  var startedAt = 0L
    private set

  private var listener = WeakReference<TapBridgeControlModule>(null)
  private val main = Handler(Looper.getMainLooper())
  private var lingering = 0

  // Android pauses JavaScript timers while another app is in front, which is
  // exactly when a session is running, so the clock comes from here.
  private val clock = object : Runnable {
    override fun run() {
      emit("onTick")
      if (active || lingering-- > 0) main.postDelayed(this, 1000)
    }
  }

  fun attach(module: TapBridgeControlModule) {
    listener = WeakReference(module)
  }

  fun emit(name: String, body: Map<String, Any?> = emptyMap()) {
    listener.get()?.send(name, body)
  }

  fun begin(l: Labels) = main.post {
    labels = l
    startedAt = System.currentTimeMillis()
    active = true
    main.removeCallbacks(clock)
    main.post(clock)
    ControlService.instance?.showBanner()
  }

  fun end() = main.post {
    active = false
    lingering = 4
    ControlService.instance?.hideBanner()
  }

  /** The Stop button. Control is cut here first, then JavaScript tidies up. */
  fun stopPressed() {
    active = false
    main.post { ControlService.instance?.hideBanner() }
    emit("onStop")
  }
}
