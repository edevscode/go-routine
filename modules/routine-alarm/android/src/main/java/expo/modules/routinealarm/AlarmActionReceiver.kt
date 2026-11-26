package expo.modules.routinealarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles Stop / Snooze / Mark Done actions from BOTH the notification shade buttons and
 * AlarmActivity safely via BroadcastReceiver (never hits Android 12+ background startService errors).
 */
class AlarmActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_STOP = "expo.modules.routinealarm.BROADCAST_STOP"
    const val ACTION_SNOOZE = "expo.modules.routinealarm.BROADCAST_SNOOZE"
    const val ACTION_MARK_DONE = "expo.modules.routinealarm.BROADCAST_MARK_DONE"

    fun stopIntent(context: Context): Intent =
      Intent(context.applicationContext, AlarmActionReceiver::class.java).apply {
        action = ACTION_STOP
      }

    fun snoozeIntent(context: Context, routineId: String, title: String): Intent =
      Intent(context.applicationContext, AlarmActionReceiver::class.java).apply {
        action = ACTION_SNOOZE
        putExtra(AlarmReceiver.EXTRA_ROUTINE_ID, routineId)
        putExtra(AlarmReceiver.EXTRA_TITLE, title)
      }

    fun markDoneIntent(context: Context, routineId: String): Intent =
      Intent(context.applicationContext, AlarmActionReceiver::class.java).apply {
        action = ACTION_MARK_DONE
        putExtra(AlarmReceiver.EXTRA_ROUTINE_ID, routineId)
      }
  }

  override fun onReceive(context: Context, intent: Intent) {
    val appCtx = context.applicationContext
    when (intent.action) {
      ACTION_SNOOZE -> {
        val id = intent.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID)
          ?: AlarmRingingService.activeRoutineId
        val title = intent.getStringExtra(AlarmReceiver.EXTRA_TITLE)
          ?: AlarmRingingService.activeTitle
          ?: "Routine Alarm"
        if (!id.isNullOrEmpty()) {
          AlarmScheduler.scheduleSnooze(appCtx, id, title, AlarmRingingService.SNOOZE_MINUTES)
        }
      }
      ACTION_MARK_DONE -> {
        val id = intent.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID)
          ?: AlarmRingingService.activeRoutineId
        if (!id.isNullOrEmpty()) {
          AlarmStorage.addPendingCompletion(appCtx, id)
        }
      }
    }

    // Cancel any queued immediate AlarmClock Activity kick
    AlarmTriggerHelper.cancelImmediateActivityKick(appCtx)

    // Stop ringing service safely (stopService is always allowed in background)
    appCtx.stopService(Intent(appCtx, AlarmRingingService::class.java))

    // Cancel any active or fallback alarm notification
    val nm = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(AlarmRingingService.NOTIFICATION_ID)

    // Dismiss AlarmActivity if open
    appCtx.sendBroadcast(
      Intent(AlarmRingingService.ACTION_DISMISS_ACTIVITY).setPackage(appCtx.packageName)
    )

    AlarmWakeLock.releaseAll()
  }
}
