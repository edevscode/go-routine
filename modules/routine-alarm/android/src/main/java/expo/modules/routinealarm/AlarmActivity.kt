package expo.modules.routinealarm

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextClock
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmActivity : Activity() {
  companion object {
    const val EXTRA_AUTO_RING = "auto_ring"

    @Volatile
    var isVisible: Boolean = false
      private set
  }

  private var routineId: String = "routine"
  private var routineTitle: String = "Routine Alarm"
  private var isSnooze: Boolean = false
  private var titleView: TextView? = null
  private var subtitleView: TextView? = null
  private var pulseAnimator: ObjectAnimator? = null

  private val dismissReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      finish()
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    configureLockScreenWindow()

    extractExtras(intent)
    setContentView(buildAlarmUi())

    ContextCompat.registerReceiver(
      this,
      dismissReceiver,
      IntentFilter(AlarmRingingService.ACTION_DISMISS_ACTIVITY),
      ContextCompat.RECEIVER_NOT_EXPORTED
    )

    // Cancel any pending immediate kick now that the full-screen alarm screen is open
    AlarmTriggerHelper.cancelImmediateActivityKick(this)

    // If background FGS start was blocked by OEM and fullScreenIntent/AlarmClock opened
    // this Activity instead, start AlarmRingingService now from foreground so looping sound rings!
    ensureRingingIfNeeded(intent)
  }

  override fun onResume() {
    super.onResume()
    isVisible = true
    AlarmTriggerHelper.cancelImmediateActivityKick(this)
  }

  override fun onPause() {
    isVisible = false
    super.onPause()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    extractExtras(intent)
    titleView?.text = routineTitle
    subtitleView?.text = if (isSnooze) "Snoozed alarm — time to start!" else "Time to complete your routine"
    ensureRingingIfNeeded(intent)
  }

  private fun ensureRingingIfNeeded(intent: Intent) {
    if (intent.getBooleanExtra(EXTRA_AUTO_RING, false) && !AlarmRingingService.isRinging) {
      try {
        val svc = AlarmRingingService.startIntent(this, routineId, routineTitle, isSnooze)
        ContextCompat.startForegroundService(this, svc)
      } catch (_: Exception) {
      }
    }
  }

  override fun onDestroy() {
    isVisible = false
    pulseAnimator?.cancel()
    try {
      unregisterReceiver(dismissReceiver)
    } catch (_: Exception) {
    }
    super.onDestroy()
  }

  @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
  override fun onBackPressed() {
    // Prevent accidental back dismissal while alarm is ringing — require explicit Snooze or Stop
  }

  private fun configureLockScreenWindow() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    }
    @Suppress("DEPRECATION")
    window.addFlags(
      WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
        WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
    )
    @Suppress("DEPRECATION")
    window.statusBarColor = Color.parseColor("#0F0E17")
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.parseColor("#0F0E17")
  }

  private fun extractExtras(intent: Intent) {
    routineId = intent.getStringExtra(AlarmReceiver.EXTRA_ROUTINE_ID)
      ?: AlarmRingingService.activeRoutineId
      ?: "routine"
    routineTitle = intent.getStringExtra(AlarmReceiver.EXTRA_TITLE)
      ?: AlarmRingingService.activeTitle
      ?: "Routine Alarm"
    isSnooze = intent.getBooleanExtra(AlarmReceiver.EXTRA_IS_SNOOZE, false)
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()

  private fun pillDrawable(fillHex: String, strokeHex: String? = null, radiusDp: Int = 999): GradientDrawable =
    GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(radiusDp).toFloat()
      setColor(Color.parseColor(fillHex))
      if (strokeHex != null) {
        setStroke(dp(1), Color.parseColor(strokeHex))
      }
    }

  private fun circleDrawable(fillHex: String): GradientDrawable =
    GradientDrawable().apply {
      shape = GradientDrawable.OVAL
      setColor(Color.parseColor(fillHex))
    }

  private fun buildAlarmUi(): View {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(Color.parseColor("#0F0E17"))
      setPadding(dp(24), dp(52), dp(24), dp(36))
    }

    // ── Top brand badge ──────────────────────────────────────────────────
    val brandPill = TextView(this).apply {
      text = "GO ROUTINE  •  ALARM"
      setTextColor(Color.parseColor("#9492FF"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      letterSpacing = 0.14f
      background = pillDrawable("#2D2A4A", "#4545C8", 999)
      setPadding(dp(18), dp(8), dp(18), dp(8))
    }
    root.addView(brandPill, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.WRAP_CONTENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ))

    // ── Center visual & clock ────────────────────────────────────────────
    val centerCol = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
    }

    // Pulsing glow emblem
    val pulseContainer = FrameLayout(this).apply {
      layoutParams = LinearLayout.LayoutParams(dp(120), dp(120)).apply {
        bottomMargin = dp(20)
      }
    }
    val outerGlow = View(this).apply {
      background = circleDrawable("#2E7C7AFF")
    }
    pulseContainer.addView(outerGlow, FrameLayout.LayoutParams(dp(116), dp(116), Gravity.CENTER))

    val innerCircle = FrameLayout(this).apply {
      background = circleDrawable("#7C7AFF")
    }
    val bellGlyph = TextView(this).apply {
      text = "⏰"
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 34f)
      gravity = Gravity.CENTER
    }
    innerCircle.addView(bellGlyph, FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.MATCH_PARENT
    ))
    pulseContainer.addView(innerCircle, FrameLayout.LayoutParams(dp(76), dp(76), Gravity.CENTER))

    pulseAnimator = ObjectAnimator.ofPropertyValuesHolder(
      outerGlow,
      PropertyValuesHolder.ofFloat(View.SCALE_X, 0.88f, 1.24f),
      PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.88f, 1.24f),
      PropertyValuesHolder.ofFloat(View.ALPHA, 0.85f, 0.12f)
    ).apply {
      duration = 1100L
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      start()
    }
    centerCol.addView(pulseContainer)

    // Live digital clock
    val clockRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
    }
    val clockTime = TextClock(this).apply {
      format12Hour = "h:mm"
      format24Hour = "h:mm"
      setTextColor(Color.parseColor("#F2F2F7"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 68f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val clockAmPm = TextClock(this).apply {
      format12Hour = " a"
      format24Hour = " a"
      setTextColor(Color.parseColor("#9492FF"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      setPadding(0, 0, 0, dp(10))
    }
    clockRow.addView(clockTime)
    clockRow.addView(clockAmPm)
    centerCol.addView(clockRow)

    // Current date
    val dateLabel = TextView(this).apply {
      text = SimpleDateFormat("EEEE, MMM d", Locale.getDefault()).format(Date())
      setTextColor(Color.parseColor("#AEAEB2"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      setPadding(0, dp(4), 0, dp(28))
    }
    centerCol.addView(dateLabel)

    // Routine info card
    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = pillDrawable("#1C1B2E", "#2D2A4A", 22)
      setPadding(dp(22), dp(20), dp(22), dp(20))
    }
    val rTitle = TextView(this).apply {
      text = routineTitle
      setTextColor(Color.parseColor("#F2F2F7"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
    }
    val rSub = TextView(this).apply {
      text = if (isSnooze) "Snoozed alarm — time to start!" else "Time to complete your routine"
      setTextColor(Color.parseColor("#AEAEB2"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      gravity = Gravity.CENTER
      setPadding(0, dp(6), 0, 0)
    }
    titleView = rTitle
    subtitleView = rSub
    card.addView(rTitle)
    card.addView(rSub)
    centerCol.addView(card, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ))

    root.addView(centerCol, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      0,
      1f
    ))

    // ── Bottom Action Controls ───────────────────────────────────────────
    val actionsCol = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
    }

    // Primary CTA: Mark Done & Stop
    val markDoneBtn = TextView(this).apply {
      text = "✓   Mark Done & Stop"
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      background = pillDrawable("#7C7AFF", null, 999)
      setOnClickListener {
        sendBroadcast(AlarmActionReceiver.markDoneIntent(this@AlarmActivity, routineId))
        finish()
      }
    }
    actionsCol.addView(markDoneBtn, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(58)
    ).apply {
      bottomMargin = dp(12)
    })

    // Secondary row: Snooze 10m | Stop
    val secondaryRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
    }

    val snoozeBtn = TextView(this).apply {
      text = "Snooze ${AlarmRingingService.SNOOZE_MINUTES}m"
      setTextColor(Color.parseColor("#9492FF"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      background = pillDrawable("#252437", "#7C7AFF", 999)
      setOnClickListener {
        sendBroadcast(AlarmActionReceiver.snoozeIntent(this@AlarmActivity, routineId, routineTitle))
        finish()
      }
    }
    val stopBtn = TextView(this).apply {
      text = "Stop"
      setTextColor(Color.parseColor("#FF453A"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      background = pillDrawable("#3A0A08", "#FF453A", 999)
      setOnClickListener {
        sendBroadcast(AlarmActionReceiver.stopIntent(this@AlarmActivity))
        finish()
      }
    }

    secondaryRow.addView(snoozeBtn, LinearLayout.LayoutParams(0, dp(54), 1f).apply {
      marginEnd = dp(6)
    })
    secondaryRow.addView(stopBtn, LinearLayout.LayoutParams(0, dp(54), 1f).apply {
      marginStart = dp(6)
    })
    actionsCol.addView(secondaryRow, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ))

    root.addView(actionsCol, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ))

    return root
  }
}
