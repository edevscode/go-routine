-- ============================================================
--  GO ROUTINE — OPTIONAL ROUTINE ALARM & HOURLY HABIT NUDGE MIGRATION
--  Run this in the Supabase SQL Editor AFTER push_notifications_migration.sql
--  Safe to re-run (idempotent).
-- ============================================================

-- 1. Optional alarm toggle per routine (users can choose to enable or disable the ringing alarm)
ALTER TABLE routines
  ADD COLUMN IF NOT EXISTS alarm_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Track app visits & hourly habit-inactivity nudges per user
ALTER TABLE notification_settings
  ADD COLUMN IF NOT EXISTS last_app_visit_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS is_app_active        BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_habit_nudge_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS device_platform      TEXT        NOT NULL DEFAULT 'android';

-- 3. Update routine push RPC:
--    - Only fire for routines with alarm_enabled = TRUE
--    - Returns device_platform so the Edge Function sends a PURE DATA-ONLY high-priority FCM
--      wake-up to Android (preventing Android System Tray from hijacking the push into a plain
--      notification so RoutineAlarmMessagingService ALWAYS opens the full-screen ringing alarm)
--      while sending standard alert pushes to iOS.
DROP FUNCTION IF EXISTS get_due_routine_pushes();

CREATE OR REPLACE FUNCTION get_due_routine_pushes()
RETURNS TABLE (
  user_id         UUID,
  expo_push_token TEXT,
  device_platform TEXT,
  routine_id      UUID,
  routine_name    TEXT,
  local_date      DATE,
  local_minute    TEXT
)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = public AS $$
  WITH user_time AS (
    SELECT
      ns.user_id,
      ns.expo_push_token,
      ns.device_platform,
      safe_local_timestamp(ns.timezone) AS local_ts
    FROM notification_settings ns
    WHERE ns.push_enabled = TRUE
      AND ns.delivery_mode IN ('hybrid', 'push')
      AND ns.expo_push_token IS NOT NULL
      AND ns.expo_push_token LIKE 'ExponentPushToken[%'
  )
  SELECT
    ut.user_id,
    ut.expo_push_token,
    ut.device_platform,
    r.id                              AS routine_id,
    r.name                            AS routine_name,
    ut.local_ts::DATE                 AS local_date,
    to_char(ut.local_ts, 'HH24:MI')   AS local_minute
  FROM user_time ut
  JOIN routines r
    ON r.user_id = ut.user_id
   AND r.is_active = TRUE
   AND r.alarm_enabled = TRUE
   AND r.start_time IS NOT NULL
  WHERE to_char(r.start_time, 'HH24:MI') = to_char(ut.local_ts, 'HH24:MI')
    AND (
      r.recurrence_days IS NULL
      OR cardinality(r.recurrence_days) = 0
      OR ((EXTRACT(ISODOW FROM ut.local_ts)::INTEGER - 1) = ANY(r.recurrence_days))
    )
    AND NOT EXISTS (
      SELECT 1 FROM routine_completions rc
      WHERE rc.routine_id = r.id
        AND rc.completed_date = ut.local_ts::DATE
    )
    AND NOT EXISTS (
      SELECT 1 FROM push_dispatch_log dl
      WHERE dl.routine_id = r.id
        AND dl.sent_date = ut.local_ts::DATE
        AND dl.sent_minute = to_char(ut.local_ts, 'HH24:MI')
    );
$$;

-- 4. 4-Hour Habit Inactivity Nudge RPC (service_role only):
--    Triggers every 4 hours while the user is NOT actively using the app
--    and still has >= 1 incomplete scheduled habit for today.
--    Uses 239-minute threshold so pg_cron's 1-minute ticks never drift later each cycle.
--    Resets automatically whenever the user opens/uses the app, and rolls over
--    into every new calendar day automatically.
CREATE OR REPLACE FUNCTION get_due_habit_nudges()
RETURNS TABLE (
  user_id           UUID,
  expo_push_token   TEXT,
  remaining_habits  BIGINT,
  sample_habit_name TEXT
)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = public AS $$
  WITH eligible_users AS (
    SELECT
      ns.user_id,
      ns.expo_push_token,
      safe_local_timestamp(ns.timezone) AS local_ts
    FROM notification_settings ns
    WHERE ns.push_enabled = TRUE
      AND ns.expo_push_token IS NOT NULL
      AND ns.expo_push_token LIKE 'ExponentPushToken[%'
      -- Skip users currently active inside the app (heartbeat refreshes every 4 min)
      AND NOT (
        ns.is_app_active = TRUE
        AND ns.last_app_visit_at > NOW() - INTERVAL '6 minutes'
      )
      -- At least 4 hours (~239m to prevent pg_cron tick drift) since last visit & last nudge
      AND NOW() - GREATEST(
        ns.last_app_visit_at,
        COALESCE(ns.last_habit_nudge_at, to_timestamp(0))
      ) >= INTERVAL '239 minutes'
  ),
  pending_habits AS (
    SELECT
      eu.user_id,
      eu.expo_push_token,
      ci.name,
      ci.sort_order
    FROM eligible_users eu
    JOIN check_ins ci
      ON ci.user_id = eu.user_id
     AND ci.is_active = TRUE
    WHERE (
      ci.recurrence_days IS NULL
      OR cardinality(ci.recurrence_days) = 0
      OR ((EXTRACT(ISODOW FROM eu.local_ts)::INTEGER - 1) = ANY(ci.recurrence_days))
    )
    AND (
      SELECT COUNT(*)
      FROM check_in_logs l
      WHERE l.check_in_id = ci.id
        AND l.logged_date = eu.local_ts::DATE
    ) < ci.target_count
  )
  SELECT
    ph.user_id,
    ph.expo_push_token,
    COUNT(*)::BIGINT AS remaining_habits,
    (ARRAY_AGG(ph.name ORDER BY ph.sort_order))[1] AS sample_habit_name
  FROM pending_habits ph
  GROUP BY ph.user_id, ph.expo_push_token;
$$;

REVOKE ALL ON FUNCTION get_due_routine_pushes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION get_due_habit_nudges()   FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_due_routine_pushes() TO service_role;
GRANT EXECUTE ON FUNCTION get_due_habit_nudges()   TO service_role;
