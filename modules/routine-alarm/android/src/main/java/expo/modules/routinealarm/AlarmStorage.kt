package expo.modules.routinealarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class StoredAlarm(
  val routineId: String,
  val title: String,
  val hour: Int,
  val minute: Int,
  val recurrenceDays: List<Int>
)

data class PendingCompletion(
  val routineId: String,
  val date: String
)

object AlarmStorage {
  private const val PREFS_NAME = "go_routine_native_alarms"
  private const val KEY_ALARMS = "alarms_map"
  private const val KEY_PENDING_DONE = "pending_completed"
  private const val KEY_RECENT_TRIGGERS = "recent_triggers"
  private const val DEDUPE_WINDOW_MS = 3 * 60 * 1000L // 3 minutes

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun saveAlarm(context: Context, alarm: StoredAlarm) {
    val map = loadRawMap(context)
    map.put(alarm.routineId, serializeAlarm(alarm))
    prefs(context).edit().putString(KEY_ALARMS, map.toString()).apply()
  }

  /** Batched single-write replacement used by syncAlarms (avoids N disk writes on startup). */
  fun replaceAllAlarms(context: Context, alarms: List<StoredAlarm>) {
    val map = JSONObject()
    alarms.forEach { alarm ->
      map.put(alarm.routineId, serializeAlarm(alarm))
    }
    prefs(context).edit().putString(KEY_ALARMS, map.toString()).apply()
  }

  fun removeAlarm(context: Context, routineId: String) {
    val map = loadRawMap(context)
    if (map.has(routineId)) {
      map.remove(routineId)
      prefs(context).edit().putString(KEY_ALARMS, map.toString()).apply()
    }
  }

  fun clearAllAlarms(context: Context) {
    prefs(context).edit().remove(KEY_ALARMS).apply()
  }

  private fun serializeAlarm(alarm: StoredAlarm): JSONObject = JSONObject().apply {
    put("routineId", alarm.routineId)
    put("title", alarm.title)
    put("hour", alarm.hour)
    put("minute", alarm.minute)
    val daysArr = JSONArray()
    alarm.recurrenceDays.forEach { daysArr.put(it) }
    put("recurrenceDays", daysArr)
  }

  fun getAlarm(context: Context, routineId: String): StoredAlarm? {
    val map = loadRawMap(context)
    val obj = map.optJSONObject(routineId) ?: return null
    return parseAlarm(obj)
  }

  fun getAllAlarms(context: Context): List<StoredAlarm> {
    val map = loadRawMap(context)
    val list = mutableListOf<StoredAlarm>()
    val keys = map.keys()
    while (keys.hasNext()) {
      val k = keys.next()
      map.optJSONObject(k)?.let { list.add(parseAlarm(it)) }
    }
    return list
  }

  /**
   * Synchronized check-and-mark dedupe between local AlarmManager and high-priority FCM backup.
   * Returns true if this trigger is a duplicate that should be skipped.
   */
  @Synchronized
  fun markFiredOrSkipDuplicate(
    context: Context,
    routineId: String,
    localDate: String,
    scheduledMinute: String,
    isSnooze: Boolean
  ): Boolean {
    if (isSnooze) return false

    val now = System.currentTimeMillis()
    val key = "$routineId::$localDate::$scheduledMinute"
    val recent = loadRecentTriggers(context)

    // Prune stale entries older than DEDUPE_WINDOW_MS
    val pruned = JSONObject()
    val keys = recent.keys()
    while (keys.hasNext()) {
      val k = keys.next()
      val ts = recent.optLong(k, 0L)
      if (now - ts < DEDUPE_WINDOW_MS) {
        pruned.put(k, ts)
      }
    }

    val alreadyFiredAt = pruned.optLong(key, 0L)
    if (alreadyFiredAt > 0L && now - alreadyFiredAt < DEDUPE_WINDOW_MS) {
      return true
    }

    // Also skip if AlarmRingingService is already actively ringing for this exact routine
    if (AlarmRingingService.isRinging && AlarmRingingService.activeRoutineId == routineId) {
      return true
    }

    pruned.put(key, now)
    prefs(context).edit().putString(KEY_RECENT_TRIGGERS, pruned.toString()).commit()
    return false
  }

  fun addPendingCompletion(context: Context, routineId: String) {
    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val arr = loadPendingArray(context)
    for (i in 0 until arr.length()) {
      val item = arr.optJSONObject(i) ?: continue
      if (item.optString("routineId") == routineId && item.optString("date") == today) {
        return
      }
    }
    arr.put(JSONObject().apply {
      put("routineId", routineId)
      put("date", today)
    })
    prefs(context).edit().putString(KEY_PENDING_DONE, arr.toString()).commit()
  }

  fun getPendingCompletions(context: Context): List<PendingCompletion> {
    val arr = loadPendingArray(context)
    val out = mutableListOf<PendingCompletion>()
    for (i in 0 until arr.length()) {
      val obj = arr.optJSONObject(i) ?: continue
      val id = obj.optString("routineId")
      val date = obj.optString("date")
      if (id.isNotEmpty() && date.isNotEmpty()) {
        out.add(PendingCompletion(id, date))
      }
    }
    return out
  }

  fun clearPendingCompletions(context: Context) {
    prefs(context).edit().remove(KEY_PENDING_DONE).commit()
  }

  private fun loadRawMap(context: Context): JSONObject {
    val str = prefs(context).getString(KEY_ALARMS, null) ?: return JSONObject()
    return try {
      JSONObject(str)
    } catch (_: Exception) {
      JSONObject()
    }
  }

  private fun loadRecentTriggers(context: Context): JSONObject {
    val str = prefs(context).getString(KEY_RECENT_TRIGGERS, null) ?: return JSONObject()
    return try {
      JSONObject(str)
    } catch (_: Exception) {
      JSONObject()
    }
  }

  private fun loadPendingArray(context: Context): JSONArray {
    val str = prefs(context).getString(KEY_PENDING_DONE, null) ?: return JSONArray()
    return try {
      JSONArray(str)
    } catch (_: Exception) {
      JSONArray()
    }
  }

  private fun parseAlarm(obj: JSONObject): StoredAlarm {
    val days = mutableListOf<Int>()
    val arr = obj.optJSONArray("recurrenceDays")
    if (arr != null) {
      for (i in 0 until arr.length()) {
        days.add(arr.optInt(i))
      }
    }
    return StoredAlarm(
      routineId = obj.optString("routineId"),
      title = obj.optString("title", "Routine Alarm"),
      hour = obj.optInt("hour", 8),
      minute = obj.optInt("minute", 0),
      recurrenceDays = days
    )
  }
}
