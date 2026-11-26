package expo.modules.routinealarm

import android.content.Context
import android.os.PowerManager
import android.util.Log

/**
 * Shared CPU & screen WakeLock handoff between AlarmReceiver / RoutineAlarmMessagingService
 * and AlarmRingingService.
 *
 * IMPORTANT: Call `acquireCpuOnly()` BEFORE posting the `setFullScreenIntent` notification
 * so Android still sees `!powerManager.isInteractive` when the screen is off and launches
 * `AlarmActivity` full-screen instead of downgrading to a banner notification.
 * Call `wakeScreenAfterFsi()` AFTER posting `setFullScreenIntent`.
 */
object AlarmWakeLock {
  private const val TAG = "AlarmWakeLock"
  private const val CPU_TIMEOUT_MS = 10 * 60 * 1000L // 10 min safety ceiling
  private const val SCREEN_TIMEOUT_MS = 20_000L

  private val lock = Any()
  private var cpuWakeLock: PowerManager.WakeLock? = null
  private var screenWakeLock: PowerManager.WakeLock? = null

  fun acquireCpuOnly(context: Context) {
    synchronized(lock) {
      val pm = context.applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
      try {
        if (cpuWakeLock == null || cpuWakeLock?.isHeld != true) {
          cpuWakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "GoRoutine::AlarmCpuWakeLock"
          ).apply {
            setReferenceCounted(false)
            acquire(CPU_TIMEOUT_MS)
          }
        } else {
          cpuWakeLock?.acquire(CPU_TIMEOUT_MS)
        }
      } catch (e: Exception) {
        Log.w(TAG, "CPU wake lock failed: ${e.message}")
      }
    }
  }

  fun wakeScreenAfterFsi(context: Context) {
    synchronized(lock) {
      val pm = context.applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
      try {
        if (!pm.isInteractive) {
          @Suppress("DEPRECATION")
          screenWakeLock?.let { if (it.isHeld) it.release() }
          @Suppress("DEPRECATION")
          screenWakeLock = pm.newWakeLock(
            PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
              PowerManager.ACQUIRE_CAUSES_WAKEUP or
              PowerManager.ON_AFTER_RELEASE,
            "GoRoutine::AlarmScreenWakeLock"
          ).apply {
            setReferenceCounted(false)
            acquire(SCREEN_TIMEOUT_MS)
          }
        }
      } catch (e: Exception) {
        Log.w(TAG, "Screen wake lock failed: ${e.message}")
      }
    }
  }

  fun releaseAll() {
    synchronized(lock) {
      try {
        screenWakeLock?.let { if (it.isHeld) it.release() }
      } catch (_: Exception) {
      } finally {
        screenWakeLock = null
      }

      try {
        cpuWakeLock?.let { if (it.isHeld) it.release() }
      } catch (_: Exception) {
      } finally {
        cpuWakeLock = null
      }
    }
  }
}
