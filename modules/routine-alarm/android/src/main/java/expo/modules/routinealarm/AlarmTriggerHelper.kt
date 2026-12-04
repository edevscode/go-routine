package expo.modules.routinealarm

import android.app.ActivityOptions
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Unified alarm launcher invoked by BOTH:
 *   1. AlarmReceiver (local AlarmManager.setAlarmClock)
 *   2. RoutineAlarmMessagingService (high-priority data-only FCM wake-up)
 *
 * Works consistently across Android brands (Pixel, Samsung, Xiaomi, Tecno HiOS, Oppo, Vivo):
 * - Keeps CPU awake WITHOUT waking screen prematurely before `setFullScreenIntent`.
 * - Opts into Android 14/15/16 Background Activity Launch (`ActivityOptions`) on PendingIntents.
 * - Uses `AlarmManager.setAlarmClock` direct Activity kick if `AlarmActivity` is not yet visible
 *   (e.g. when user is actively in another app or on Home screen).
 * - Falls back cleanly to an insistent `CATEGORY_ALARM` full-screen notification + foreground
 *   audio takeover if an OEM restricts background `startForegroundService()`.
 */
object AlarmTriggerHelper {
  private const val TAG = "AlarmTriggerHelper"
  const val FALLBACK_CHANNEL_ID = "go_routine_alarm_fallback_v1"
  private const val KICK_REQUEST_CODE = 79_001

  fun buildBalOptionsBundle(): Bundle? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return null
    val opts = ActivityOptions.makeBasic()
    try {
      opts.setPendingIntentBackgroundActivityStartMode(
        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
      )
    } catch (_: Throwable) {
    }
    // Android 15+ (API 35) creator BAL opt-in (reflection keeps compile compatibility across SDK 34-36)
    if (Build.VERSION.SDK_INT >= 35) {
      try {
        val m = ActivityOptions::class.java.getMethod(
          "setPendingIntentCreatorBackgroundActivityStartMode",
          Int::class.javaPrimitiveType
        )
        m.invoke(opts, ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
      } catch (_: Throwable) {
      }
    }
    return opts.toBundle()
  }

  fun buildAlarmActivityIntent(
    context: Context,
    routineId: String,
    title: String,
    isSnooze: Boolean,
    autoRing: Boolean = true
  ): Intent = Intent(context.applicationContext, AlarmActivity::class.java).apply {
    addFlags(
      Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_CLEAR_TOP or
        Intent.FLAG_ACTIVITY_SINGLE_TOP or
        Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
    )
    putExtra(AlarmReceiver.EXTRA_ROUTINE_ID, routineId)
    putExtra(AlarmReceiver.EXTRA_TITLE, title)
    putExtra(AlarmReceiver.EXTRA_IS_SNOOZE, isSnooze)
    putExtra(AlarmActivity.EXTRA_AUTO_RING, autoRing)
  }

  fun buildFullScreenPendingIntent(
    context: Context,
    requestCode: Int,
    routineId: String,
    title: String,
    isSnooze: Boolean,
    autoRing: Boolean = true
  ): PendingIntent {
    val appCtx = context.applicationContext
    val intent = buildAlarmActivityIntent(appCtx, routineId, title, isSnooze, autoRing)
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val balBundle = buildBalOptionsBundle()
    return if (balBundle != null) {
      PendingIntent.getActivity(appCtx, requestCode, intent, piFlags, balBundle)
    } else {
      PendingIntent.getActivity(appCtx, requestCode, intent, piFlags)
    }
  }

  fun triggerAlarm(
    context: Context,
    routineId: String,
    title: String,
    isSnooze: Boolean
  ) {
    val appCtx = context.applicationContext
    // Hold CPU wake lock only — do NOT wake screen yet so setFullScreenIntent fires on lock screen!
    AlarmWakeLock.acquireCpuOnly(appCtx)

    val serviceIntent = AlarmRingingService.startIntent(appCtx, routineId, title, isSnooze)
    try {
      ContextCompat.startForegroundService(appCtx, serviceIntent)
    } catch (e: Exception) {
      Log.w(TAG, "startForegroundService restricted (${e.javaClass.simpleName}: ${e.message}); using direct full-screen fallback")
      postFallbackAlarmNotificationAndActivity(appCtx, routineId, title, isSnooze)
    }
  }

  /**
   * Schedules an immediate (+120ms) AlarmClock Activity PendingIntent with BAL opt-in.
   * Official Android alarm clock mechanism to pop AlarmActivity even when screen is ON / in another app.
   */
  fun scheduleImmediateActivityKick(
    context: Context,
    routineId: String,
    title: String,
    isSnooze: Boolean
  ) {
    if (AlarmActivity.isVisible) return
    val appCtx = context.applicationContext
    try {
      val am = appCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val activityPi = buildFullScreenPendingIntent(
        appCtx,
        KICK_REQUEST_CODE,
        routineId,
        title,
        isSnooze,
        autoRing = true
      )
      val info = AlarmManager.AlarmClockInfo(System.currentTimeMillis() + 120L, activityPi)
      am.setAlarmClock(info, activityPi)
    } catch (e: Exception) {
      Log.w(TAG, "Immediate AlarmClock activity kick skipped: ${e.message}")
    }
  }

  fun cancelImmediateActivityKick(context: Context) {
    val appCtx = context.applicationContext
    try {
      val am = appCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val intent = Intent(appCtx, AlarmActivity::class.java)
      val pi = PendingIntent.getActivity(
        appCtx,
        KICK_REQUEST_CODE,
        intent,
        PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
      )
      if (pi != null) {
        am.cancel(pi)
        pi.cancel()
      }
    } catch (_: Exception) {
    }
  }

  fun postFallbackAlarmNotificationAndActivity(
    context: Context,
    routineId: String,
    title: String,
    isSnooze: Boolean
  ) {
    ensureFallbackAudibleChannel(context)

    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val activityIntent = buildAlarmActivityIntent(context, routineId, title, isSnooze, autoRing = true)
    val fullScreenPi = buildFullScreenPendingIntent(context, 711, routineId, title, isSnooze, autoRing = true)

    val donePi = PendingIntent.getBroadcast(
      context,
      714,
      AlarmActionReceiver.markDoneIntent(context, routineId),
      piFlags
    )
    val snoozePi = PendingIntent.getBroadcast(
      context,
      712,
      AlarmActionReceiver.snoozeIntent(context, routineId, title),
      piFlags
    )
    val stopPi = PendingIntent.getBroadcast(
      context,
      713,
      AlarmActionReceiver.stopIntent(context),
      piFlags
    )

    val header = if (isSnooze) "Snoozed Alarm • $title" else title
    val notification = NotificationCompat.Builder(context, FALLBACK_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_goroutine)
      .setColor(0xFF5E5CE6.toInt())
      .setContentTitle(header)
      .setContentText("Go Routine alarm — tap to open or choose Snooze / Stop")
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(fullScreenPi)
      .setFullScreenIntent(fullScreenPi, true)
      .addAction(0, "Mark Done", donePi)
      .addAction(0, "Snooze ${AlarmRingingService.SNOOZE_MINUTES}m", snoozePi)
      .addAction(0, "Stop", stopPi)
      .build()

    // Make the fallback notification insistently repeat sound/vibration until dismissed
    notification.flags = notification.flags or Notification.FLAG_INSISTENT

    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(AlarmRingingService.NOTIFICATION_ID, notification)

    try {
      fullScreenPi.send()
    } catch (_: Exception) {
      try {
        context.startActivity(activityIntent)
      } catch (e: Exception) {
        Log.w(TAG, "Direct fallback startActivity skipped: ${e.message}")
      }
    }

    scheduleImmediateActivityKick(context, routineId, title, isSnooze)
    AlarmWakeLock.wakeScreenAfterFsi(context)
  }

  private fun ensureFallbackAudibleChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(FALLBACK_CHANNEL_ID) != null) return

    val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      ?: Settings.System.DEFAULT_ALARM_ALERT_URI

    val audioAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val channel = NotificationChannel(
      FALLBACK_CHANNEL_ID,
      "Go Routine Alarm Alerts",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "High-priority full-screen alarm alerts for scheduled routines"
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
      setSound(alarmUri, audioAttrs)
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 600, 350, 600, 350, 800)
      enableLights(true)
    }
    nm.createNotificationChannel(channel)
  }
}
