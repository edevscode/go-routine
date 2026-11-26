-- ============================================================
-- GO ROUTINE — CHECK-IN TABLES
-- Run this in the Supabase SQL Editor AFTER schema.sql
-- ============================================================

-- Check-in definitions: repeatable daily habits with a count target
-- 5NF: id is sole candidate key; all attrs depend only on id
CREATE TABLE IF NOT EXISTS check_ins (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name          TEXT        NOT NULL,
  description   TEXT        NOT NULL DEFAULT '',   -- unit label e.g. "glasses" or "min daily"
  icon          TEXT        NOT NULL DEFAULT 'checkmark-circle-outline',
  color         TEXT        NOT NULL DEFAULT '#10B981',
  bg_color      TEXT        NOT NULL DEFAULT '#D1FAE5',
  target_count  INTEGER     NOT NULL DEFAULT 1 CHECK (target_count >= 1),
  xp_per_log    INTEGER     NOT NULL DEFAULT 25   CHECK (xp_per_log  >= 0),
  is_active     BOOLEAN     NOT NULL DEFAULT TRUE,
  sort_order    INTEGER     NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_checkin_name CHECK (char_length(trim(name)) > 0)
);

-- Individual log entries: one row per CHECK IN tap per day
-- The count for a (check_in, date) pair = COUNT(*) of rows grouped by those two cols.
-- Storing one row per tap (instead of a count column) keeps the table append-only
-- and makes undo trivially safe (delete the last row).
CREATE TABLE IF NOT EXISTS check_in_logs (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  check_in_id  UUID        NOT NULL REFERENCES check_ins(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  logged_date  DATE        NOT NULL DEFAULT CURRENT_DATE,
  logged_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indexes ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_check_ins_user_active
  ON check_ins(user_id, is_active, sort_order);

-- "How many taps today for check-in X?" — used on home screen load
CREATE INDEX IF NOT EXISTS idx_checkin_logs_checkin_date
  ON check_in_logs(check_in_id, logged_date);

-- "All taps by user today / this week / this month"
CREATE INDEX IF NOT EXISTS idx_checkin_logs_user_date
  ON check_in_logs(user_id, logged_date DESC);

-- ── Trigger: auto-bump updated_at & verify check_in ownership ─
-- touch_updated_at() is already defined in schema.sql
CREATE OR REPLACE TRIGGER trg_check_ins_updated_at
  BEFORE UPDATE ON check_ins
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE FUNCTION check_checkin_log_user_id()
RETURNS TRIGGER LANGUAGE plpgsql
SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM check_ins
    WHERE id = NEW.check_in_id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION
      'check_in_log.user_id (%) does not match check_in owner', NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_checkin_logs_check_user
  BEFORE INSERT OR UPDATE ON check_in_logs
  FOR EACH ROW EXECUTE FUNCTION check_checkin_log_user_id();

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE check_ins     ENABLE ROW LEVEL SECURITY;
ALTER TABLE check_in_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "check_ins: own rows" ON check_ins;
CREATE POLICY "check_ins: own rows"
  ON check_ins     FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "check_in_logs: own rows" ON check_in_logs;
CREATE POLICY "check_in_logs: own rows"
  ON check_in_logs FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ── Grants ────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON check_ins     TO authenticated;
GRANT SELECT, INSERT, DELETE         ON check_in_logs TO authenticated;

-- ── View: today's count per check-in per user (security_invoker) ─
CREATE OR REPLACE VIEW todays_checkin_counts
WITH (security_invoker = true) AS
SELECT check_in_id, user_id, COUNT(*) AS count
FROM   check_in_logs
WHERE  user_id = auth.uid()
  AND  logged_date = CURRENT_DATE
GROUP  BY check_in_id, user_id;
