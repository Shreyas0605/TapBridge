package app.tapbridge.control

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.TextUtils
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class StrokeRecord : Record {
  @Field val p: List<Double> = emptyList()
  @Field val o: Double = 0.0
  @Field val d: Double = 1.0
}

class LabelsRecord : Record {
  @Field val helping: String = ""
  @Field val stop: String = ""
  @Field val note: String = ""
}

class TapBridgeControlModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  internal fun send(name: String, body: Map<String, Any?>) {
    runCatching { sendEvent(name, body) }
  }

  override fun definition() = ModuleDefinition {
    Name("TapBridgeControl")

    Events("onTick", "onStop", "onScreen", "onAccess")

    OnCreate {
      Session.attach(this@TapBridgeControlModule)
      // The WebRTC library only starts its screen-sharing service when asked to.
      runCatching {
        val c = Class.forName("com.oney.WebRTCModule.WebRTCModuleOptions")
        val options = c.getMethod("getInstance").invoke(null)
        c.getField("enableMediaProjectionService").setBoolean(options, true)
      }
    }

    OnDestroy {
      Session.end()
      appContext.reactContext?.let { SessionService.stop(it) }
    }

    Function("access") { isOn(context) }

    Function("model") { Build.MODEL ?: "" }

    Function("screen") {
      val p = ControlService.screenSize(context)
      mapOf("w" to p.x, "h" to p.y)
    }

    Function("openAccess") {
      val name = ComponentName(context, ControlService::class.java).flattenToString()
      open(
        Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
          // Many phones use this to scroll to and highlight the right row.
          putExtra(":settings:fragment_args_key", name)
          putExtra(":settings:show_fragment_args", Bundle().apply { putString(":settings:fragment_args_key", name) })
        }
      )
    }

    Function("openAppInfo") {
      open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
    }

    Function("begin") { l: LabelsRecord ->
      Session.begin(Labels(l.helping, l.stop, l.note))
      SessionService.start(context)
    }

    Function("end") {
      Session.end()
      SessionService.stop(context)
    }

    Function("gesture") { strokes: List<StrokeRecord> ->
      val fingers = strokes.filter { it.p.size >= 2 }
        .map { ControlService.Finger(it.p, it.o.toLong(), it.d.toLong()) }
      ControlService.instance?.gesture(fingers) ?: false
    }

    Function("key") { name: String -> ControlService.instance?.key(name) ?: false }

    Function("type") { text: String -> ControlService.instance?.type(text) ?: false }

    Function("erase") { ControlService.instance?.erase() ?: false }

    Function("enter") { ControlService.instance?.enter() ?: false }

    Function("point") { x: Double, y: Double ->
      ControlService.instance?.point(x, y)
      Unit
    }

    Function("speaker") { on: Boolean -> speaker(on) }
  }

  private fun open(intent: Intent) {
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  private fun isOn(context: Context): Boolean {
    if (ControlService.instance != null) return true
    val want = ComponentName(context, ControlService::class.java)
    val list = Settings.Secure.getString(
      context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ) ?: return false
    val split = TextUtils.SimpleStringSplitter(':').apply { setString(list) }
    return split.any { ComponentName.unflattenFromString(it) == want }
  }

  /** Voice through the loudspeaker, unless earphones are connected. */
  private fun speaker(on: Boolean) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (!on) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) audio.clearCommunicationDevice()
      audio.mode = AudioManager.MODE_NORMAL
      return
    }
    // Leave a running phone call alone.
    if (audio.mode == AudioManager.MODE_IN_CALL) return
    audio.mode = AudioManager.MODE_IN_COMMUNICATION
    val private = setOf(
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val devices = audio.availableCommunicationDevices
      val pick = devices.firstOrNull { it.type in private }
        ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
      if (pick != null) audio.setCommunicationDevice(pick)
    } else {
      val worn = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in private }
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = !worn
    }
  }
}
