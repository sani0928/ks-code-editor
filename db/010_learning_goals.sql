BEGIN;
SELECT pg_advisory_xact_lock(184236297, 10);

-- Preserve the notice watermark across target changes and opt-out / opt-in.
CREATE TABLE IF NOT EXISTS learning_goals (
  solved_ac_id bigint PRIMARY KEY REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object'),
  notified_week date
);

COMMIT;
