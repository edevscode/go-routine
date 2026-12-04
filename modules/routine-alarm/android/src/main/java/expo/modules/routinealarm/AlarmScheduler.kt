package expo.modules.routinealarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.AlarmManagerCompat
import java.util.Calendar

object AlarmScheduler {
  private const val TAG = "RoutineAlarmScheduler"

  private fun requestCode(routineId: String, isSnooze: Boolean): Int {
    val base = routineId.hashCode() and 0x3FFFFFFF
    return if (isSnooze) base or 0x40000000 else base
  }

  // App DOW convention: 0=Mon..6=Sun; empty = every day.
  // Java Calendar.DAY_OF_WEEK: 1=Sun, 2=Mon..7=Sat -> appDow = (calDow + 5) % 7.
  fun computeNextTriggerMillis(
    hour: Int,
    minute: Int,
    recurrenceDays: List<Int>,
    nowMillis: Long = System.currentTimeMillis()
  ): Long {
    val candidate = Calendar.getInstance().apply {
      timeInMillis = nowMillis
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }

    if (recurrenceDays.isEmpty()) {
      if (candidate.timeInMillis <= nowMillis) {
        candidate.add(Calendar.DAY_OF_YEAR, 1)
      }
      return candidate.timeInMillis
    }

    val daySet = recurrenceDays.toSet()
    for (offset in 0..7) {
      val c = Calendar.getInstance().apply {
        timeInMillis = nowMillis
        add(Calendar.DAY_OF_YEAR, offset)
        set(Calendar.HOUR_OF_DAY, hour)
        set(Calendar.MINUTE, minute)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val appDow = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7
      if (daySet.contains(appDow) && c.timeInMillis > nowMillis) {
        return c.timeInMillis
      }
    }

    // Defensive fallback: tomorrow
    if (candidate.timeInMillis <= nowMillis) {
      candidate.add(Calendar.DAY_OF_YEAR, 1)
    }
    return candidate.timeInMillis
  }

  fun scheduleAlarm(context: Context, alarm: StoredAlarm, minNowMillis: Long = System.currentTimeMillis()): Boolean {
    AlarmStorage.saveAlarm(context, alarm)
    val triggerAt = computeNextTriggerMillis(alarm.hour, alarm.minute, alarm.recurrenceDays, minNowMillis)
    return armExactClock(context, alarm.routineId, alarm.title, triggerAt, isSnooze = false)
  }

  fun scheduleSnooze(context: Context, routineId: String, title: String, minutes: Int = 10): Boolean {
    val triggerAt = System.currentTimeMillis() + minutes * 60_000L
    return armExactClock(context, routineId, title, triggerAt, isSnooze = true)
  }

  fun cancelAlarm(context: Context, routineId: String) {
    AlarmStorage.removeAlarm(context, routineId)
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    cancelIntent(context, am, routineId, isSnooze = false)
    cancelIntent(context, am, routineId, isSnooze = true)
  }

  /**
   * Non-destructive reconciliation used on app startup:
   * - Cancels ONLY stale alarms that were deleted or had `alarmEnabled` unchecked.
   * - Re-arms every active alarm WITHOUT wiping active snoozes or stopping a ringing alarm.
   */
  fun syncAlarms(context: Context, activeAlarms: List<StoredAlarm>) {
    val activeIds = activeAlarms.map { it.routineId }.toSet()
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    AlarmStorage.getAllAlarms(context).forEach { existing ->
      if (!activeIds.contains(existing.routineId)) {
        cancelIntent(context, am, existing.routineId, isSnooze = false)
        cancelIntent(context, am, existing.routineId, isSnooze = true)
      }
    }

    // Persist the entire alarm map in a single non-blocking write instead of N disk commits
    AlarmStorage.replaceAllAlarms(context, activeAlarms)

    val now = System.currentTimeMillis()
    activeAlarms.forEach { alarm ->
      try {
        val triggerAt = computeNextTriggerMillis(alarm.hour, alarm.minute, alarm.recurrenceDays, now)
        armExactClock(context, alarm.routineId, alarm.title, triggerAt, isSnooze = false)
      } catch (e: Exception) {
        Log.w(TAG, "syncAlarms failed for ${alarm.routineId}: ${e.message}")
      }
    }
  }

  fun cancelAll(context: Context) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    AlarmStorage.getAllAlarms(context).forEach { alarm ->
      cancelIntent(context, am, alarm.routineId, isSnooze = false)
      cancelIntent(context, am, alarm.routineId, isSnooze = true)
    }
    AlarmStorage.clearAllAlarms(context)
  }

  fun rescheduleAllSaved(context: Context) {
    AlarmStorage.getAllAlarms(context).forEach { alarm ->
      try {
        scheduleAlarm(context, alarm)
      } catch (e: Exception) {
        Log.w(TAG, "Failed to reschedule ${alarm.routineId}: ${e.message}")
      }
    }
  }

  private fun armExactClock(
    context: Context,
    routineId: String,
    title: String,
    triggerAtMillis: Long,
    isSnooze: Boolean
  ): Boolean {
    val appCtx = context.applicationContext
    val am = appCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

    val receiverIntent = Intent(appCtx, AlarmReceiver::class.java).apply {
      action = AlarmReceiver.ACTION_ALARM_FIRED
      putExtra(AlarmReceiver.EXTRA_ROUTINE_ID, routineId)
      putExtra(AlarmReceiver.EXTRA_TITLE, title)
      putExtra(AlarmReceiver.EXTRA_IS_SNOOZE, isSnooze)
    }
    val operationPi = PendingIntent.getBroadcast(
      appCtx,
      requestCode(routineId, isSnooze),
      receiverIntent,
      flags
    )

    // Tapping Android's status-bar next-alarm icon should open Go Routine (not a silent AlarmActivity)
    val launchIntent = appCtx.packageManager.getLaunchIntentForPackage(appCtx.packageName)
      ?: Intent(appCtx, AlarmActivity::class.java)
    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val showPi = PendingIntent.getActivity(
      appCtx,
      requestCode(routineId, isSnooze),
      launchIntent,
      flags
    )

    return try {
      val info = AlarmManager.AlarmClockInfo(triggerAtMillis, showPi)
      am.setAlarmClock(info, operationPi)
      true
    } catch (e: SecurityException) {
      Log.w(TAG, "setAlarmClock security exception, falling back: ${e.message}")
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
          AlarmManagerCompat.setExactAndAllowWhileIdle(am, AlarmManager.RTC_WAKEUP, triggerAtMillis, operationPi)
        } else {
          AlarmManagerCompat.setAndAllowWhileIdle(am, AlarmManager.RTC_WAKEUP, triggerAtMillis, operationPi)
        }
        true
      } catch (e2: Exception) {
        Log.e(TAG, "Fallback alarm scheduling failed: ${e2.message}")
        false
      }
    } catch (e: Exception) {
      Log.e(TAG, "Alarm scheduling failed: ${e.message}")
      false
    }
  }

  private fun cancelIntent(context: Context, am: AlarmManager, routineId: String, isSnooze: Boolean) {
    val intent = Intent(context.applicationContext, AlarmReceiver::class.java).apply {
      action = AlarmReceiver.ACTION_ALARM_FIRED
    }
    val pi = PendingIntent.getBroadcast(
      context.applicationContext,
      requestCode(routineId, isSnooze),
      intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (pi != null) {
      am.cancel(pi)
      pi.cancel()
    }
  }
}
