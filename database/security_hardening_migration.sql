-- ============================================================
--  GO ROUTINE — SECURITY HARDENING MIGRATION
--  Run this in the Supabase SQL Editor to patch existing deployments.
--  Safe to re-run (idempotent).
-- ============================================================

-- 1. Enforce security_invoker + auth.uid() scoping on all views (fixes cross-user RLS bypass)
CREATE OR REPLACE VIEW active_days
WITH (security_invoker = true) AS
SELECT DISTINCT user_id, completed_date
FROM routine_completions
WHERE user_id = auth.uid();

CREATE OR REPLACE VIEW user_xp
WITH (security_invoker = true) AS
SELECT
  user_id,
  COUNT(*)         * 50               AS total_xp,
  FLOOR(COUNT(*) * 50 / 300) + 1     AS level,
  (COUNT(*) * 50) % 300               AS xp_in_level,
  300 - ((COUNT(*) * 50) % 300)       AS xp_to_next
FROM routine_completions
WHERE user_id = auth.uid()
GROUP BY user_id;

CREATE OR REPLACE VIEW daily_completion_summary
WITH (security_invoker = true) AS
SELECT
  user_id,
  completed_date,
  COUNT(*)       AS completions,
  COUNT(*) * 50  AS xp_earned
FROM routine_completions
WHERE user_id = auth.uid()
GROUP BY user_id, completed_date;

CREATE OR REPLACE VIEW todays_routines
WITH (security_invoker = true) AS
SELECT
  r.id,
  r.name,
  r.period_id,
  r.start_time,
  r.sort_order,
  p.label         AS period_label,
  p.icon          AS period_icon,
  p.color         AS period_color,
  (rc.routine_id IS NOT NULL) AS completed
FROM routines r
LEFT JOIN period_types p ON p.id = r.period_id
LEFT JOIN routine_completions rc
  ON  rc.routine_id     = r.id
  AND rc.completed_date = CURRENT_DATE
WHERE r.user_id   = auth.uid()
  AND r.is_active = TRUE
ORDER BY p.sort_order NULLS LAST, r.sort_order, r.start_time NULLS LAST;

CREATE OR REPLACE VIEW todays_checkin_counts
WITH (security_invoker = true) AS
SELECT check_in_id, user_id, COUNT(*) AS count
FROM   check_in_logs
WHERE  user_id = auth.uid()
  AND  logged_date = CURRENT_DATE
GROUP  BY check_in_id, user_id;

-- 2. Scope streak RPCs strictly to auth.uid() (blocks arbitrary p_user_id enumeration)
CREATE OR REPLACE FUNCTION get_current_streak(p_user_id UUID)
RETURNS INTEGER
LANGUAGE SQL STABLE SECURITY INVOKER
SET search_path = public AS $$
  WITH numbered AS (
    SELECT
      completed_date,
      completed_date - (
        ROW_NUMBER() OVER (ORDER BY completed_date DESC)
      )::INTEGER AS grp
    FROM active_days
    WHERE user_id = auth.uid()
      AND user_id = p_user_id
      AND completed_date <= CURRENT_DATE
  ),
  groups AS (
    SELECT grp, MAX(completed_date) AS last_day, COUNT(*) AS days
    FROM numbered
    GROUP BY grp
  )
  SELECT COALESCE(
    (SELECT days FROM groups
     WHERE last_day >= CURRENT_DATE - 1
     ORDER BY last_day DESC
     LIMIT 1),
    0
  )::INTEGER;
$$;

CREATE OR REPLACE FUNCTION get_best_streak(p_user_id UUID)
RETURNS INTEGER
LANGUAGE SQL STABLE SECURITY INVOKER
SET search_path = public AS $$
  WITH numbered AS (
    SELECT
      completed_date,
      completed_date - (
        ROW_NUMBER() OVER (ORDER BY completed_date)
      )::INTEGER AS grp
    FROM active_days
    WHERE user_id = auth.uid()
      AND user_id = p_user_id
  )
  SELECT COALESCE(MAX(cnt), 0)::INTEGER
  FROM (SELECT COUNT(*) AS cnt FROM numbered GROUP BY grp) t;
$$;

CREATE OR REPLACE FUNCTION get_streak_history(p_user_id UUID, p_limit INTEGER DEFAULT 5)
RETURNS TABLE (
  start_date  DATE,
  end_date    DATE,
  days        INTEGER,
  xp_earned   INTEGER,
  is_ongoing  BOOLEAN
)
LANGUAGE SQL STABLE SECURITY INVOKER
SET search_path = public AS $$
  WITH numbered AS (
    SELECT
      completed_date,
      completed_date - (
        ROW_NUMBER() OVER (ORDER BY completed_date)
      )::INTEGER AS grp
    FROM active_days
    WHERE user_id = auth.uid()
      AND user_id = p_user_id
  ),
  streaks AS (
    SELECT
      MIN(completed_date)              AS start_date,
      MAX(completed_date)              AS end_date,
      COUNT(*)::INTEGER                AS days,
      COUNT(*)::INTEGER * 25           AS xp_earned
    FROM numbered
    GROUP BY grp
  )
  SELECT
    start_date,
    end_date,
    days,
    xp_earned,
    (end_date >= CURRENT_DATE - 1)   AS is_ongoing
  FROM streaks
  ORDER BY end_date DESC
  LIMIT p_limit;
$$;

-- 3. Enforce cross-tenant ownership on check_in_logs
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

-- 4. Restrict avatars bucket size (5 MB), MIME types, and allow users to delete old avatars
UPDATE storage.buckets
SET
  file_size_limit    = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'avatars';

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
