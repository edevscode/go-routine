package expo.modules.routinealarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_ALARM_FIRED = "expo.modules.routinealarm.ACTION_ALARM_FIRED"
    const val EXTRA_ROUTINE_ID = "routine_id"
    const val EXTRA_TITLE = "routine_title"
    const val EXTRA_IS_SNOOZE = "is_snooze"
  }

  override fun onReceive(context: Context, intent: Intent) {
    val routineId = intent.getStringExtra(EXTRA_ROUTINE_ID) ?: return
    val title = intent.getStringExtra(EXTRA_TITLE) ?: "Routine Alarm"
    val isSnooze = intent.getBooleanExtra(EXTRA_IS_SNOOZE, false)

    // Hold shared CPU wake lock ONLY (do not wake screen before setFullScreenIntent)
    AlarmWakeLock.acquireCpuOnly(context)

    val saved = if (!isSnooze) AlarmStorage.getAlarm(context, routineId) else null
    val now = Date()
    val localDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
    val scheduledMinute = if (saved != null) {
      String.format(Locale.US, "%02d:%02d", saved.hour, saved.minute)
    } else {
      SimpleDateFormat("HH:mm", Locale.US).format(now)
    }

    // Re-arm next recurring day immediately so alarms never stop firing
    if (saved != null) {
      AlarmScheduler.scheduleAlarm(context, saved, System.currentTimeMillis() + 65_000L)
    }

    // Dedupe against high-priority FCM wake-up backup for the exact same routine & minute
    if (AlarmStorage.markFiredOrSkipDuplicate(context, routineId, localDate, scheduledMinute, isSnooze)) {
      return
    }

    AlarmTriggerHelper.triggerAlarm(context, routineId, title, isSnooze)
  }
}
