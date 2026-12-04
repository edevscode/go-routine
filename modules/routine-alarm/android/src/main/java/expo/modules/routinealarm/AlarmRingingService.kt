package expo.modules.routinealarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.Ringtone
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat

class AlarmRingingService : Service() {
  companion object {
    const val CHANNEL_ID = "go_routine_fullscreen_alarm_v2"
    const val NOTIFICATION_ID = 77_001
    const val ACTION_START = "expo.modules.routinealarm.ACTION_START_RINGING"
    const val ACTION_STOP = "expo.modules.routinealarm.ACTION_STOP_RINGING"
    const val ACTION_SNOOZE = "expo.modules.routinealarm.ACTION_SNOOZE_RINGING"
    const val ACTION_MARK_DONE = "expo.modules.routinealarm.ACTION_MARK_DONE_RINGING"
    const val ACTION_DISMISS_ACTIVITY = "expo.modules.routinealarm.ACTION_DISMISS_ACTIVITY"
    const val SNOOZE_MINUTES = 10
    private const val TAG = "AlarmRingingService"

    @Volatile
    var isRinging: Boolean = false
      private set

    @Volatile
    var activeRoutineId: String? = null
      private set

    @Volatile
    var activeTitle: String? = null
      private set

    fun startIntent(context: Context, routineId: String, title: String, isSnooze: Boolean = false): Intent =
      Intent(context.applicationContext, AlarmRingingService::class.java).apply {
        action = ACTION_START
        putExtra(AlarmReceiver.EXTRA_ROUTINE_ID, routineId)
        putExtra(AlarmReceiver.EXTRA_TITLE, title)
        putExtra(AlarmReceiver.EXTRA_IS_SNOOZE, isSnooze)
      }

    fun stopIntent(context: Context): Intent =
      Intent(context.applicationContext, AlarmRingingService::class.java).apply {
        action = ACTION_STOP
      }
  }

  private var mediaPlayer: MediaPlayer? = null
  private var fallbackRingtone: Ringtone? = null
  private var toneGenerator: ToneGenerator? = null
  private var toneHandler: Handler? = null
  private var toneRunnable: Runnable? = null
  private var vibrator: Vibrator? = null
  private var audioFocusRequest: Any? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopEverything()
        return START_NOT_STICKY
      }
      ACTION_SNOOZE -> {
        val id = intent.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID) ?: activeRoutineId
        val title = intent.getStringExtra(AlarmReceiver.EXTRA_TITLE) ?: activeTitle ?: "Routine Alarm"
        if (!id.isNullOrEmpty()) {
          AlarmScheduler.scheduleSnooze(this, id, title, SNOOZE_MINUTES)
        }
        stopEverything()
        return START_NOT_STICKY
      }
      ACTION_MARK_DONE -> {
        val id = intent.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID) ?: activeRoutineId
        if (!id.isNullOrEmpty()) {
          AlarmStorage.addPendingCompletion(this, id)
        }
        stopEverything()
        return START_NOT_STICKY
      }
    }

    val routineId = intent?.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID) ?: "routine"
    val title = intent?.getStringExtra(AlarmReceiver.EXTRA_TITLE) ?: "Routine Alarm"
    val isSnooze = intent?.getBooleanExtra(AlarmReceiver.EXTRA_IS_SNOOZE, false) ?: false

    activeRoutineId = routineId
    activeTitle = title
    isRinging = true

    // Hold CPU wake lock ONLY before posting setFullScreenIntent so Android still sees
    // screen-off state and automatically launches AlarmActivity over the lock screen!
    AlarmWakeLock.acquireCpuOnly(this)
    ensureAlarmChannel()
    val notification = buildAlarmNotification(routineId, title, isSnooze)

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      Log.w(TAG, "startForeground failed (${e.javaClass.simpleName}: ${e.message}); posting direct notification")
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.notify(NOTIFICATION_ID, notification)
    }

    startLoopingRingtone()
    startLoopingVibration()
    launchFullScreenActivity(routineId, title, isSnooze)
    AlarmWakeLock.wakeScreenAfterFsi(this)

    // If AlarmActivity still hasn't appeared after 200ms (e.g. user is actively in another app
    // and Android BAL blocked direct startActivity), use setAlarmClock Activity kick!
    Handler(Looper.getMainLooper()).postDelayed({
      if (isRinging && !AlarmActivity.isVisible) {
        AlarmTriggerHelper.scheduleImmediateActivityKick(this, routineId, title, isSnooze)
      }
    }, 200L)

    return START_STICKY
  }

  private fun ensureAlarmChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return

    val channel = NotificationChannel(
      CHANNEL_ID,
      "Go Routine Full-Screen Alarms",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Full-screen ringing alarms for your scheduled routines"
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
      // Sound is driven continuously by MediaPlayer; keep a brief vibration enabled on the
      // channel itself so OEM SystemUI (HiOS / MIUI / One UI) never treats it as silent/low-priority.
      setSound(null, null)
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 200)
      enableLights(true)
    }
    nm.createNotificationChannel(channel)
  }

  private fun buildAlarmNotification(routineId: String, title: String, isSnooze: Boolean): Notification {
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val fullScreenPi = AlarmTriggerHelper.buildFullScreenPendingIntent(
      this,
      701,
      routineId,
      title,
      isSnooze,
      autoRing = true
    )

    // BroadcastReceiver PendingIntents never throw Android 12+ background startService exceptions
    val snoozePi = PendingIntent.getBroadcast(
      this,
      702,
      AlarmActionReceiver.snoozeIntent(this, routineId, title),
      piFlags
    )
    val stopPi = PendingIntent.getBroadcast(
      this,
      703,
      AlarmActionReceiver.stopIntent(this),
      piFlags
    )
    val donePi = PendingIntent.getBroadcast(
      this,
      704,
      AlarmActionReceiver.markDoneIntent(this, routineId),
      piFlags
    )

    val header = if (isSnooze) "Snoozed Alarm • $title" else title

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_goroutine)
      .setColor(0xFF5E5CE6.toInt())
      .setContentTitle(header)
      .setContentText("Go Routine alarm ringing — tap to open or choose an action")
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(fullScreenPi)
      .setFullScreenIntent(fullScreenPi, true)
      .addAction(0, "Mark Done", donePi)
      .addAction(0, "Snooze ${SNOOZE_MINUTES}m", snoozePi)
      .addAction(0, "Stop", stopPi)
      .build()
  }

  private fun launchFullScreenActivity(routineId: String, title: String, isSnooze: Boolean) {
    try {
      val pi = AlarmTriggerHelper.buildFullScreenPendingIntent(
        this,
        705,
        routineId,
        title,
        isSnooze,
        autoRing = true
      )
      pi.send()
    } catch (_: Exception) {
      try {
        startActivity(AlarmTriggerHelper.buildAlarmActivityIntent(this, routineId, title, isSnooze, autoRing = true))
      } catch (e: Exception) {
        Log.w(TAG, "Direct startActivity skipped (fullScreenIntent active): ${e.message}")
      }
    }
  }

  private fun startLoopingRingtone() {
    stopRingtone()

    val alarmAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    try {
      val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
          .setAudioAttributes(alarmAttrs)
          .build()
        am.requestAudioFocus(req)
        audioFocusRequest = req
      } else {
        @Suppress("DEPRECATION")
        am.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
      }
    } catch (e: Exception) {
      Log.w(TAG, "Audio focus request failed: ${e.message}")
    }

    val candidateUris: List<Uri> = listOfNotNull(
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
      Settings.System.DEFAULT_ALARM_ALERT_URI
    ).distinct()

    // Tier 1: MediaPlayer with USAGE_ALARM + looping across every fallback URI
    for (uri in candidateUris) {
      try {
        val mp = MediaPlayer().apply {
          setAudioAttributes(alarmAttrs)
          setDataSource(this@AlarmRingingService, uri)
          isLooping = true
          prepare()
          start()
        }
        mediaPlayer = mp
        return
      } catch (e: Exception) {
        Log.w(TAG, "MediaPlayer failed for $uri: ${e.message}")
      }
    }

    // Tier 2: System Ringtone fallback
    for (uri in candidateUris) {
      try {
        val rt = RingtoneManager.getRingtone(this, uri) ?: continue
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
          rt.audioAttributes = alarmAttrs
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          rt.isLooping = true
        }
        rt.play()
        fallbackRingtone = rt
        return
      } catch (e: Exception) {
        Log.w(TAG, "Ringtone fallback failed for $uri: ${e.message}")
      }
    }

    // Tier 3: Built-in ToneGenerator alarm beep loop so it NEVER fails silently
    try {
      val tg = ToneGenerator(AudioManager.STREAM_ALARM, 100)
      toneGenerator = tg
      val handler = Handler(Looper.getMainLooper())
      toneHandler = handler
      val runnable = object : Runnable {
        override fun run() {
          if (!isRinging) return
          try {
            tg.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 650)
          } catch (_: Exception) {
          }
          handler.postDelayed(this, 1_100L)
        }
      }
      toneRunnable = runnable
      handler.post(runnable)
    } catch (e: Exception) {
      Log.e(TAG, "All alarm audio tiers failed: ${e.message}")
    }
  }

  private fun startLoopingVibration() {
    stopVibration()
    try {
      val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      vibrator = v
      val pattern = longArrayOf(0, 600, 350, 600, 350, 800)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val attrs = VibrationAttributes.Builder()
          .setUsage(VibrationAttributes.USAGE_ALARM)
          .build()
        v.vibrate(VibrationEffect.createWaveform(pattern, 0), attrs)
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        @Suppress("DEPRECATION")
        v.vibrate(VibrationEffect.createWaveform(pattern, 0), attrs)
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(pattern, 0)
      }
    } catch (e: Exception) {
      Log.w(TAG, "Vibration failed: ${e.message}")
    }
  }

  private fun stopRingtone() {
    try {
      mediaPlayer?.apply {
        if (isPlaying) stop()
        release()
      }
    } catch (_: Exception) {
    } finally {
      mediaPlayer = null
    }

    try {
      fallbackRingtone?.stop()
    } catch (_: Exception) {
    } finally {
      fallbackRingtone = null
    }

    try {
      toneRunnable?.let { toneHandler?.removeCallbacks(it) }
      toneGenerator?.stopTone()
      toneGenerator?.release()
    } catch (_: Exception) {
    } finally {
      toneRunnable = null
      toneHandler = null
      toneGenerator = null
    }

    try {
      val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        (audioFocusRequest as? AudioFocusRequest)?.let { am.abandonAudioFocusRequest(it) }
        audioFocusRequest = null
      }
    } catch (_: Exception) {
    }
  }

  private fun stopVibration() {
    try {
      vibrator?.cancel()
    } catch (_: Exception) {
    } finally {
      vibrator = null
    }
  }

  private fun stopEverything() {
    isRinging = false
    activeRoutineId = null
    activeTitle = null
    stopRingtone()
    stopVibration()

    sendBroadcast(Intent(ACTION_DISMISS_ACTIVITY).setPackage(packageName))

    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(NOTIFICATION_ID)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    AlarmWakeLock.releaseAll()
    stopSelf()
  }

  override fun onDestroy() {
    isRinging = false
    activeRoutineId = null
    activeTitle = null
    stopRingtone()
    stopVibration()
    AlarmWakeLock.releaseAll()
    super.onDestroy()
  }
}
