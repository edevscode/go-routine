-- ============================================================
--  GO ROUTINE — FCM PUSH NOTIFICATIONS & HYBRID ALARM MIGRATION
--  Run this in the Supabase SQL Editor AFTER schema.sql
--  Safe to re-run (idempotent).
-- ============================================================

-- 1. Extend notification_settings with timezone, delivery mode, and daily reminder state
ALTER TABLE notification_settings
  ADD COLUMN IF NOT EXISTS timezone                TEXT        NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS delivery_mode           TEXT        NOT NULL DEFAULT 'hybrid',
  ADD COLUMN IF NOT EXISTS daily_reminder_enabled  BOOLEAN     NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS last_daily_sent_date    DATE,
  ADD COLUMN IF NOT EXISTS token_updated_at        TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_notification_delivery_mode'
  ) THEN
    ALTER TABLE notification_settings
      ADD CONSTRAINT chk_notification_delivery_mode
      CHECK (delivery_mode IN ('hybrid', 'push', 'local'));
  END IF;
END $$;

-- Index to quickly find users eligible for FCM push delivery
CREATE INDEX IF NOT EXISTS idx_notification_settings_push_ready
  ON notification_settings (push_enabled, delivery_mode)
  WHERE push_enabled = TRUE AND expo_push_token IS NOT NULL AND delivery_mode <> 'local';

-- 2. Idempotent dispatch log so server cron never sends duplicate pushes for the same minute
CREATE TABLE IF NOT EXISTS push_dispatch_log (
  routine_id  UUID        NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
  sent_date   DATE        NOT NULL,
  sent_minute TEXT        NOT NULL,   -- 'HH24:MI' in user's local timezone
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (routine_id, sent_date, sent_minute)
);

CREATE INDEX IF NOT EXISTS idx_push_dispatch_log_sent_at
  ON push_dispatch_log (sent_at);

-- Lock down push_dispatch_log: service_role only (no client access)
ALTER TABLE push_dispatch_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON push_dispatch_log FROM PUBLIC, anon, authenticated;

-- 3. Safe timezone helper (invalid timezone string falls back to UTC instead of crashing cron)
CREATE OR REPLACE FUNCTION safe_local_timestamp(p_tz TEXT)
RETURNS TIMESTAMP
LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN NOW() AT TIME ZONE COALESCE(NULLIF(trim(p_tz), ''), 'UTC');
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN NOW() AT TIME ZONE 'UTC';
END;
$$;

-- 4. RPC: fetch all due routine alarms for the current local minute (service_role only)
CREATE OR REPLACE FUNCTION get_due_routine_pushes()
RETURNS TABLE (
  user_id         UUID,
  expo_push_token TEXT,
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
    r.id                              AS routine_id,
    r.name                            AS routine_name,
    ut.local_ts::DATE                 AS local_date,
    to_char(ut.local_ts, 'HH24:MI')   AS local_minute
  FROM user_time ut
  JOIN routines r
    ON r.user_id = ut.user_id
   AND r.is_active = TRUE
   AND r.start_time IS NOT NULL
  WHERE to_char(r.start_time, 'HH24:MI') = to_char(ut.local_ts, 'HH24:MI')
    -- App DOW convention: 0=Mon..6=Sun; PostgreSQL ISODOW is 1=Mon..7=Sun
    AND (
      r.recurrence_days IS NULL
      OR cardinality(r.recurrence_days) = 0
      OR ((EXTRACT(ISODOW FROM ut.local_ts)::INTEGER - 1) = ANY(r.recurrence_days))
    )
    -- Skip if already completed today in the user's local timezone
    AND NOT EXISTS (
      SELECT 1 FROM routine_completions rc
      WHERE rc.routine_id = r.id
        AND rc.completed_date = ut.local_ts::DATE
    )
    -- Skip if already dispatched for this minute
    AND NOT EXISTS (
      SELECT 1 FROM push_dispatch_log dl
      WHERE dl.routine_id = r.id
        AND dl.sent_date = ut.local_ts::DATE
        AND dl.sent_minute = to_char(ut.local_ts, 'HH24:MI')
    );
$$;

-- 5. RPC: fetch all due daily check-in reminders for the current local minute (service_role only)
CREATE OR REPLACE FUNCTION get_due_daily_reminders()
RETURNS TABLE (
  user_id         UUID,
  expo_push_token TEXT,
  local_date      DATE,
  local_minute    TEXT,
  remaining_count BIGINT
)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = public AS $$
  WITH user_time AS (
    SELECT
      ns.user_id,
      ns.expo_push_token,
      ns.reminder_time,
      ns.last_daily_sent_date,
      safe_local_timestamp(ns.timezone) AS local_ts
    FROM notification_settings ns
    WHERE ns.push_enabled = TRUE
      AND ns.daily_reminder_enabled = TRUE
      AND ns.delivery_mode IN ('hybrid', 'push')
      AND ns.expo_push_token IS NOT NULL
      AND ns.expo_push_token LIKE 'ExponentPushToken[%'
  )
  SELECT
    ut.user_id,
    ut.expo_push_token,
    ut.local_ts::DATE                 AS local_date,
    to_char(ut.local_ts, 'HH24:MI')   AS local_minute,
    (
      SELECT COUNT(*)
      FROM routines r
      WHERE r.user_id = ut.user_id
        AND r.is_active = TRUE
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
    ) AS remaining_count
  FROM user_time ut
  WHERE to_char(ut.reminder_time, 'HH24:MI') = to_char(ut.local_ts, 'HH24:MI')
    AND (ut.last_daily_sent_date IS NULL OR ut.last_daily_sent_date < ut.local_ts::DATE);
$$;

-- Restrict RPCs strictly to service_role (never callable by authenticated app users)
REVOKE ALL ON FUNCTION safe_local_timestamp(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION get_due_routine_pushes()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION get_due_daily_reminders()  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION safe_local_timestamp(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION get_due_routine_pushes()   TO service_role;
GRANT EXECUTE ON FUNCTION get_due_daily_reminders()  TO service_role;

-- ============================================================
-- 6. OPTIONAL: SCHEDULE THE EDGE FUNCTION EVERY MINUTE (pg_cron + pg_net + Vault)
--    1. Enable `pg_cron` and `pg_net` in Supabase Dashboard -> Database -> Extensions.
--    2. Deploy `supabase/functions/send-routine-reminders` (Verify JWT: OFF)
--       and set Edge Function secret `CRON_SECRET`.
--    3. In Supabase Dashboard -> Integrations -> Vault, add an encrypted secret:
--         Name:   cron_secret
--         Secret: <same value as CRON_SECRET>
--    4. Run the block below in SQL Editor (no plaintext secret in SQL or cron.job):
-- ============================================================
/*
SELECT cron.schedule(
  'go-routine-send-reminders',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/send-routine-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
*/
