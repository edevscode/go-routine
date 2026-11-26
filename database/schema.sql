-- ============================================================
--  GO ROUTINE — SUPABASE POSTGRESQL SCHEMA
--  Normal Form : 5NF
--  PostgreSQL  : 15+  (Supabase)
--
--  Run this entire file once in the Supabase SQL Editor.
--  Safe to re-run: every object uses IF NOT EXISTS / OR REPLACE.
-- ============================================================


-- ============================================================
-- 0. EXTENSIONS
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pg_trgm";   -- fuzzy text search on routine names


-- ============================================================
-- 1. REFERENCE / LOOKUP TABLES  (immutable seed data)
-- ============================================================

-- 1a. Period types — the four time-of-day slots a routine can belong to
CREATE TABLE IF NOT EXISTS period_types (
  id            TEXT     PRIMARY KEY,
  label         TEXT     NOT NULL,
  icon          TEXT     NOT NULL,          -- Ionicons name used by the app
  color         TEXT     NOT NULL,          -- hex colour
  sort_order    SMALLINT NOT NULL,
  default_start TIME     NOT NULL,
  default_end   TIME     NOT NULL,
  CONSTRAINT chk_period_id CHECK (id IN ('morning','afternoon','evening','night'))
);

INSERT INTO period_types (id, label, icon, color, sort_order, default_start, default_end)
VALUES
  ('morning',   'Morning',   'sunny-outline',        '#F59E0B', 1, '06:00', '12:00'),
  ('afternoon', 'Afternoon', 'partly-sunny-outline', '#10B981', 2, '12:00', '18:00'),
  ('evening',   'Evening',   'moon-outline',         '#8B5CF6', 3, '18:00', '22:00'),
  ('night',     'Night',     'cloudy-night-outline', '#3B82F6', 4, '22:00', '06:00')
ON CONFLICT (id) DO NOTHING;

-- 1b. Milestone definitions — badge catalogue; unlock logic lives in the app / functions
CREATE TABLE IF NOT EXISTS milestone_definitions (
  id               TEXT     PRIMARY KEY,
  name             TEXT     NOT NULL,
  description      TEXT     NOT NULL,
  icon             TEXT     NOT NULL,
  color            TEXT     NOT NULL,
  requirement_type TEXT     NOT NULL,
  requirement_value INTEGER,              -- NULL = condition evaluated in code
  sort_order       SMALLINT NOT NULL,
  CONSTRAINT chk_req_type CHECK (requirement_type IN ('streak','completions','routines','special'))
);

INSERT INTO milestone_definitions
  (id, name, description, icon, color, requirement_type, requirement_value, sort_order)
VALUES
  ('first_step', 'First Step',    'Add your first routine',     'flag-outline',   '#10B981', 'routines',    1,    1),
  ('early_bird', 'Early Bird',    'Complete a morning session',  'sunny-outline',  '#F59E0B', 'special',     NULL, 2),
  ('streak_7',   '7-Day Streak',  'Maintain a 7-day streak',    'flame',          '#EF4444', 'streak',      7,    3),
  ('streak_30',  '30-Day Streak', 'Maintain a 30-day streak',   'trophy-outline', '#8B5CF6', 'streak',      30,   4),
  ('focus_5',    'Deep Focus',    'Complete 5 routines total',  'flash-outline',  '#3B82F6', 'completions', 5,    5),
  ('power_user', 'Power User',    'Add 10 or more routines',    'star-outline',   '#EC4899', 'routines',    10,   6)
ON CONFLICT (id) DO NOTHING;


-- ============================================================
-- 2. USER PROFILES  (extends auth.users — 1:1)
-- ============================================================

CREATE TABLE IF NOT EXISTS profiles (
  id           UUID        PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name TEXT        NOT NULL    DEFAULT 'Go Routine User',
  tagline      TEXT        NOT NULL    DEFAULT 'Habit Builder',
  avatar_url   TEXT,
  member_since DATE        NOT NULL    DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ NOT NULL    DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL    DEFAULT NOW()
);

COMMENT ON TABLE  profiles              IS 'One row per authenticated user; auto-created on sign-up.';
COMMENT ON COLUMN profiles.avatar_url   IS 'Public URL of the profile photo (Supabase Storage).';


-- ============================================================
-- 3. NOTIFICATION SETTINGS  (1:1 with profiles)
--    Separated from profiles because it changes at a different
--    rate and is only relevant to the device layer.
-- ============================================================

CREATE TABLE IF NOT EXISTS notification_settings (
  user_id          UUID        PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
  push_enabled     BOOLEAN     NOT NULL DEFAULT TRUE,
  reminder_time    TIME        NOT NULL DEFAULT '08:30',
  expo_push_token  TEXT,                  -- device token; rotated by Expo
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON COLUMN notification_settings.expo_push_token IS
  'Expo push token for the user''s current device. NULL = not registered.';


-- ============================================================
-- 4. ROUTINES  (the core habit entity)
-- ============================================================

CREATE TABLE IF NOT EXISTS routines (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  period_id  TEXT        REFERENCES period_types (id) ON DELETE SET NULL,
  start_time TIME,                            -- NULL = no scheduled alarm
  is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
  sort_order INTEGER     NOT NULL DEFAULT 0,  -- user-defined ordering within a period
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_name_nonempty CHECK (char_length(trim(name)) > 0)
);

COMMENT ON COLUMN routines.period_id  IS 'FK to period_types; NULL = uncategorised (General).';
COMMENT ON COLUMN routines.start_time IS 'Scheduled alarm time. NULL means anytime.';
COMMENT ON COLUMN routines.is_active  IS 'Soft-delete flag; FALSE = archived but history kept.';


-- ============================================================
-- 5. ROUTINE COMPLETIONS  (core fact table)
--
--    Represents the ternary relationship:
--      User × Routine × CalendarDate
--
--    5NF note: user_id is functionally determined by routine_id
--    (via routines.user_id), so strictly it is redundant here.
--    It is intentionally denormalised for two reasons:
--      a) Supabase RLS requires user_id on the row for fast
--         index-only policies.
--      b) Avoids a join on every date-range query.
--    Consistency is enforced by the trigger below.
-- ============================================================

CREATE TABLE IF NOT EXISTS routine_completions (
  routine_id     UUID        NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
  completed_date DATE        NOT NULL,
  user_id        UUID        NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  completed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (routine_id, completed_date)
);

COMMENT ON TABLE routine_completions IS
  'One row per (routine, date) pair. A routine can only be completed once per calendar day.';


-- ============================================================
-- 6. ROUTINE NOTIFICATION IDS
--    Tracks Expo push-notification IDs so the app can cancel
--    them when a routine is deleted or rescheduled.
--    Multi-valued on routine (one routine → many pending notifs).
-- ============================================================

CREATE TABLE IF NOT EXISTS routine_notification_ids (
  routine_id      UUID        NOT NULL REFERENCES routines (id) ON DELETE CASCADE,
  notification_id TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (routine_id, notification_id)
);


-- ============================================================
-- 7. USER MILESTONES  (user × milestone_definition)
-- ============================================================

CREATE TABLE IF NOT EXISTS user_milestones (
  user_id      UUID        NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  milestone_id TEXT        NOT NULL REFERENCES milestone_definitions (id),
  unlocked_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, milestone_id)
);


-- ============================================================
-- 8. INDEXES
-- ============================================================

-- Routine list for a user (active only, ordered by period then sort_order)
CREATE INDEX IF NOT EXISTS idx_routines_user_active
  ON routines (user_id, is_active, period_id, sort_order);

-- Fast lookup of active routines in a specific period
CREATE INDEX IF NOT EXISTS idx_routines_user_period
  ON routines (user_id, period_id)
  WHERE is_active = TRUE;

-- "What did I complete today?" — most common query on the app startup
CREATE INDEX IF NOT EXISTS idx_completions_user_date
  ON routine_completions (user_id, completed_date DESC);

-- "Was this specific routine completed on date X?"
CREATE INDEX IF NOT EXISTS idx_completions_routine_date
  ON routine_completions (routine_id, completed_date DESC);

-- Calendar / heatmap: date-range scans across all of a user's history
CREATE INDEX IF NOT EXISTS idx_completions_user_date_range
  ON routine_completions (user_id, completed_date);

-- Milestone lookup per user
CREATE INDEX IF NOT EXISTS idx_user_milestones_user
  ON user_milestones (user_id);

-- Fuzzy search on routine names (uses pg_trgm)
CREATE INDEX IF NOT EXISTS idx_routines_name_trgm
  ON routines USING GIN (name gin_trgm_ops)
  WHERE is_active = TRUE;


-- ============================================================
-- 9. TRIGGER FUNCTIONS
-- ============================================================

-- 9a. Auto-bump updated_at on any row change
CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE TRIGGER trg_routines_updated_at
  BEFORE UPDATE ON routines
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE OR REPLACE TRIGGER trg_notification_settings_updated_at
  BEFORE UPDATE ON notification_settings
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- 9b. Enforce consistency: routine_completions.user_id must match routines.user_id
CREATE OR REPLACE FUNCTION check_completion_user_id()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM routines
    WHERE id = NEW.routine_id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION
      'completion.user_id (%) does not match routine owner', NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_completions_check_user
  BEFORE INSERT OR UPDATE ON routine_completions
  FOR EACH ROW EXECUTE FUNCTION check_completion_user_id();

-- 9c. Auto-create profile + notification_settings when a new user signs up
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  INSERT INTO profiles (id, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
      'Go Routine User'
    ),
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'picture'), '')
    )
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO notification_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();


-- ============================================================
-- 10. COMPUTED VIEWS (security_invoker = true enforces caller RLS)
-- ============================================================

-- 10a. Distinct dates on which a user completed at least one routine
--      Base relation for all streak and XP calculations.
CREATE OR REPLACE VIEW active_days
WITH (security_invoker = true) AS
SELECT DISTINCT user_id, completed_date
FROM routine_completions
WHERE user_id = auth.uid();

-- 10b. Total XP and level per user
--      XP = 50 per routine completion; level threshold = 300 XP.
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

-- 10c. Daily completion count per user — used by heatmap and weekly chart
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

-- 10d. Today's routine status for the current user — primary home-screen query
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


-- ============================================================
-- 11. SCALAR FUNCTIONS  (streak calculations — strictly scoped to auth.uid())
-- ============================================================

-- 11a. Current streak: consecutive days ending on today (or yesterday)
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

-- 11b. All-time best streak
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

-- 11c. Streak history: top-N streaks, most recent first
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
      COUNT(*)::INTEGER * 25           AS xp_earned   -- 25 XP per streak day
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


-- ============================================================
-- 12. ROW LEVEL SECURITY
-- ============================================================

-- Reference tables are public read-only
ALTER TABLE period_types          ENABLE ROW LEVEL SECURITY;
ALTER TABLE milestone_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "period_types: public read" ON period_types;
CREATE POLICY "period_types: public read"
  ON period_types FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "milestone_definitions: public read" ON milestone_definitions;
CREATE POLICY "milestone_definitions: public read"
  ON milestone_definitions FOR SELECT USING (TRUE);

-- User-scoped tables
ALTER TABLE profiles                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE routines                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_completions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_notification_ids  ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_milestones           ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS "profiles: own row" ON profiles;
CREATE POLICY "profiles: own row"
  ON profiles FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- notification_settings
DROP POLICY IF EXISTS "notification_settings: own row" ON notification_settings;
CREATE POLICY "notification_settings: own row"
  ON notification_settings FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- routines
DROP POLICY IF EXISTS "routines: own rows" ON routines;
CREATE POLICY "routines: own rows"
  ON routines FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- routine_completions — user_id index makes this O(1) via the policy
DROP POLICY IF EXISTS "routine_completions: own rows" ON routine_completions;
CREATE POLICY "routine_completions: own rows"
  ON routine_completions FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- routine_notification_ids — ownership via routines join
DROP POLICY IF EXISTS "routine_notification_ids: own routines" ON routine_notification_ids;
CREATE POLICY "routine_notification_ids: own routines"
  ON routine_notification_ids FOR ALL USING (
    EXISTS (
      SELECT 1 FROM routines r
      WHERE r.id = routine_id AND r.user_id = auth.uid()
    )
  );

-- user_milestones
DROP POLICY IF EXISTS "user_milestones: own rows" ON user_milestones;
CREATE POLICY "user_milestones: own rows"
  ON user_milestones FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());


-- ============================================================
-- 13. GRANTS  (authenticated users only; anon has no access)
-- ============================================================

GRANT SELECT              ON period_types          TO authenticated;
GRANT SELECT              ON milestone_definitions  TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles                 TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON notification_settings    TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON routines                 TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON routine_completions      TO authenticated;
GRANT SELECT, INSERT, DELETE         ON routine_notification_ids TO authenticated;
GRANT SELECT, INSERT, DELETE         ON user_milestones          TO authenticated;

-- Views
GRANT SELECT ON active_days              TO authenticated;
GRANT SELECT ON user_xp                  TO authenticated;
GRANT SELECT ON daily_completion_summary TO authenticated;
GRANT SELECT ON todays_routines          TO authenticated;

-- Functions
GRANT EXECUTE ON FUNCTION get_current_streak(UUID)              TO authenticated;
GRANT EXECUTE ON FUNCTION get_best_streak(UUID)                 TO authenticated;
GRANT EXECUTE ON FUNCTION get_streak_history(UUID, INTEGER)     TO authenticated;


-- ============================================================
-- END OF SCHEMA
-- ============================================================
