package expo.modules.routinealarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * High-priority FCM bridge (manifest priority=100 > ExpoFirebaseMessagingService priority=-1).
 *
 * - For `routine_alarm` pushes (data-only): wakes up the device EVEN on aggressive OEM ROMs
 *   (Tecno HiOS, Xiaomi HyperOS/MIUI, Oppo/Realme ColorOS, Vivo), dedupes against local
 *   AlarmReceiver, and launches the full-screen looping AlarmRingingService + AlarmActivity.
 * - For all other pushes (e.g. hourly `habit_nudge` reminders): ensures the gentle standard
 *   notification channel `habit-reminders-v2` (USAGE_NOTIFICATION, never USAGE_ALARM) exists
 *   before delegating cleanly to Expo's FirebaseMessagingDelegate.
 */
class RoutineAlarmMessagingService : FirebaseMessagingService() {
  companion object {
    private const val TAG = "RoutineAlarmFCM"
    private const val HABIT_CHANNEL_ID = "habit-reminders-v2"
    private const val EXPO_DELEGATE_CLASS =
      "expo.modules.notifications.service.delegates.FirebaseMessagingDelegate"
  }

  private val expoDelegate: Any? by lazy {
    try {
      val cls = Class.forName(EXPO_DELEGATE_CLASS)
      val ctor = cls.getConstructor(Context::class.java)
      ctor.newInstance(this)
    } catch (e: Exception) {
      Log.w(TAG, "Expo FirebaseMessagingDelegate unavailable: ${e.message}")
      null
    }
  }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    if (tryHandleRoutineAlarmPush(remoteMessage)) {
      return
    }
    ensureHabitNotificationChannel()
    delegateOnMessageReceived(remoteMessage)
  }

  override fun onNewToken(token: String) {
    super.onNewToken(token)
    try {
      val delegate = expoDelegate ?: return
      val m = delegate.javaClass.getMethod("onNewToken", String::class.java)
      m.invoke(delegate, token)
    } catch (e: Exception) {
      Log.w(TAG, "Delegate onNewToken failed: ${e.message}")
    }
  }

  override fun onDeletedMessages() {
    super.onDeletedMessages()
    try {
      val delegate = expoDelegate ?: return
      val m = delegate.javaClass.getMethod("onDeletedMessages")
      m.invoke(delegate)
    } catch (e: Exception) {
      Log.w(TAG, "Delegate onDeletedMessages failed: ${e.message}")
    }
  }

  private fun delegateOnMessageReceived(remoteMessage: RemoteMessage) {
    try {
      val delegate = expoDelegate ?: return
      val m = delegate.javaClass.getMethod("onMessageReceived", RemoteMessage::class.java)
      m.invoke(delegate, remoteMessage)
    } catch (e: Exception) {
      Log.w(TAG, "Delegate onMessageReceived failed: ${e.message}")
    }
  }

  private fun ensureHabitNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    try {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(HABIT_CHANNEL_ID) != null) return

      val notifUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

      val channel = NotificationChannel(
        HABIT_CHANNEL_ID,
        "Habit Check-In Reminders",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Hourly notifications when you have incomplete habits and have not visited the app"
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setBypassDnd(false)
        setSound(notifUri, attrs)
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 180)
        enableLights(true)
      }
      nm.createNotificationChannel(channel)
    } catch (e: Exception) {
      Log.w(TAG, "ensureHabitNotificationChannel failed: ${e.message}")
    }
  }

  private fun tryHandleRoutineAlarmPush(remoteMessage: RemoteMessage): Boolean {
    val data = remoteMessage.data
    if (data.isEmpty()) return false

    // Expo Push Service serializes `message.data` as JSON inside `remoteMessage.data["body"]`
    val bodyJson: JSONObject? = data["body"]?.let { raw ->
      try {
        JSONObject(raw)
      } catch (_: Exception) {
        null
      }
    }

    val type = bodyJson?.optString("type")?.takeIf { it.isNotEmpty() }
      ?: data["type"]?.takeIf { it.isNotEmpty() }
      ?: return false

    // Strictly ONLY trigger the full-screen ringing alarm for explicit `routine_alarm` pushes.
    // Never trigger alarms for `habit_nudge` or any other notification type.
    if (type != "routine_alarm") {
      return false
    }

    val routineId = bodyJson?.optString("routineId")?.takeIf { it.isNotEmpty() }
      ?: data["routineId"]?.takeIf { it.isNotEmpty() }
      ?: "routine_fcm"

    val rawTitle = bodyJson?.optString("routineText")?.takeIf { it.isNotEmpty() }
      ?: data["routineText"]?.takeIf { it.isNotEmpty() }
      ?: data["title"]?.replace(Regex("^[⏰🔔💤🔥]\\s*(Snoozed:\\s*)?"), "")?.trim()
        ?.takeIf { it.isNotEmpty() }
      ?: "Routine Alarm"

    val now = Date()
    val localDate = bodyJson?.optString("localDate")?.takeIf { it.isNotEmpty() }
      ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
    val scheduledMinute = bodyJson?.optString("scheduledMinute")?.takeIf { it.isNotEmpty() }
      ?: SimpleDateFormat("HH:mm", Locale.US).format(now)
    val isSnooze = bodyJson?.optBoolean("isSnooze", false) ?: false

    // Restore local saved alarms while awake (recovers if OEM Phone Master wiped them)
    try {
      AlarmScheduler.rescheduleAllSaved(this)
    } catch (_: Exception) {
    }

    // Dedupe: if local AlarmReceiver already fired for this routine & minute, skip silently!
    if (AlarmStorage.markFiredOrSkipDuplicate(this, routineId, localDate, scheduledMinute, isSnooze)) {
      Log.d(TAG, "Skipping duplicate FCM routine_alarm for $routineId @ $scheduledMinute")
      return true
    }

    AlarmTriggerHelper.triggerAlarm(this, routineId, rawTitle, isSnooze)
    return true
  }
}
