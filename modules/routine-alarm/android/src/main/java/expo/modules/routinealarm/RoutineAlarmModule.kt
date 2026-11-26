package expo.modules.routinealarm

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

class RoutineAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RoutineAlarm")

    AsyncFunction("scheduleAlarm") { routineId: String, title: String, hour: Int, minute: Int, recurrenceDays: List<Int> ->
      val alarm = StoredAlarm(
        routineId = routineId,
        title = title,
        hour = hour,
        minute = minute,
        recurrenceDays = recurrenceDays
      )
      AlarmScheduler.scheduleAlarm(context, alarm)
    }

    AsyncFunction("syncAlarmsJson") { alarmsJson: String ->
      val arr = JSONArray(alarmsJson)
      val list = mutableListOf<StoredAlarm>()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val id = obj.optString("routineId")
        if (id.isEmpty()) continue
        val days = mutableListOf<Int>()
        val daysArr = obj.optJSONArray("recurrenceDays")
        if (daysArr != null) {
          for (j in 0 until daysArr.length()) {
            days.add(daysArr.optInt(j))
          }
        }
        list.add(
          StoredAlarm(
            routineId = id,
            title = obj.optString("title", "Routine Alarm"),
            hour = obj.optInt("hour", 8),
            minute = obj.optInt("minute", 0),
            recurrenceDays = days
          )
        )
      }
      AlarmScheduler.syncAlarms(context, list)
      true
    }

    AsyncFunction("cancelAlarm") { routineId: String ->
      AlarmScheduler.cancelAlarm(context, routineId)
      if (AlarmRingingService.isRinging && AlarmRingingService.activeRoutineId == routineId) {
        context.sendBroadcast(AlarmActionReceiver.stopIntent(context))
      }
    }

    AsyncFunction("cancelAllAlarms") {
      AlarmScheduler.cancelAll(context)
      if (AlarmRingingService.isRinging) {
        context.sendBroadcast(AlarmActionReceiver.stopIntent(context))
      }
    }

    AsyncFunction("stopActiveAlarm") {
      if (AlarmRingingService.isRinging) {
        context.sendBroadcast(AlarmActionReceiver.stopIntent(context))
      }
    }

    AsyncFunction("getPendingCompletions") {
      AlarmStorage.getPendingCompletions(context).map {
        mapOf("routineId" to it.routineId, "date" to it.date)
      }
    }

    AsyncFunction("clearPendingCompletions") {
      AlarmStorage.clearPendingCompletions(context)
    }
  }
}
