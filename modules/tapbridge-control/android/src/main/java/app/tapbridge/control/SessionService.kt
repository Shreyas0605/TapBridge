package app.tapbridge.control

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/** Keeps the session, and the microphone when it is used, running while other apps are in front. */
class SessionService : Service() {
  companion object {
    private const val CHANNEL = "tapbridge_session"
    private const val ID = 4210
    private const val STOP = "app.tapbridge.control.STOP"

    internal fun start(context: Context) {
      val i = Intent(context, SessionService::class.java)
      runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(i) else context.startService(i)
      }
    }

    internal fun stop(context: Context) {
      runCatching { context.stopService(Intent(context, SessionService::class.java)) }
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP) {
      Session.stopPressed()
      stopSelf()
      return START_NOT_STICKY
    }
    val note = notification()
    val sdk = Build.VERSION.SDK_INT
    val mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    var type = 0
    if (sdk >= Build.VERSION_CODES.R && mic) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
    if (sdk >= Build.VERSION_CODES.Q && type != 0) {
      try {
        startForeground(ID, note, type)
      } catch (e: SecurityException) {
        if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          startForeground(ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
          startForeground(ID, note)
        }
      }
    } else {
      startForeground(ID, note)
    }
    return START_NOT_STICKY
  }

  private fun notification(): Notification {
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel(CHANNEL, "TapBridge", NotificationManager.IMPORTANCE_LOW))
      Notification.Builder(this, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val stop = PendingIntent.getService(
      this, 1, Intent(this, SessionService::class.java).setAction(STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 2, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    return b.setSmallIcon(R.drawable.ic_notification)
      .setContentTitle(Session.labels.helping)
      .setContentText(Session.labels.note)
      .setContentIntent(open)
      .setOngoing(true)
      .addAction(Notification.Action.Builder(null, Session.labels.stop, stop).build())
      .build()
  }
}
