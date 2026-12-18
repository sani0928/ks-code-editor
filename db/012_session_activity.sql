BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

-- NULL means we have not observed an exact time. Keep legacy KST dates as dates.
ALTER TABLE members ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
ALTER TABLE member_sessions ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;
CREATE INDEX IF NOT EXISTS monitoring_visits_member_date_idx
  ON monitoring_visits (solved_ac_id, visit_date DESC);

COMMIT;
