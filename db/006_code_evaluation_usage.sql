BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

ALTER TABLE member_daily_usage
  ADD COLUMN IF NOT EXISTS evaluation_count integer NOT NULL DEFAULT 0 CHECK (evaluation_count >= 0);

CREATE TABLE IF NOT EXISTS member_daily_evaluation_token_usage (
  LIKE member_daily_token_usage INCLUDING ALL,
  FOREIGN KEY (solved_ac_id) REFERENCES members(solved_ac_id) ON DELETE CASCADE
);

COMMIT;
