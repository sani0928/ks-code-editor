BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

-- Historical evaluation totals cannot be split reliably. Only new searches use this bucket.
ALTER TABLE member_daily_usage
  ADD COLUMN IF NOT EXISTS counterexample_count integer NOT NULL DEFAULT 0 CHECK (counterexample_count >= 0);

CREATE TABLE IF NOT EXISTS member_daily_counterexample_token_usage (
  LIKE member_daily_token_usage INCLUDING ALL,
  FOREIGN KEY (solved_ac_id) REFERENCES members(solved_ac_id) ON DELETE CASCADE
);

ALTER TABLE monitoring_events
  DROP CONSTRAINT IF EXISTS monitoring_events_feature_check,
  ADD CONSTRAINT monitoring_events_feature_check
    CHECK (feature IN ('execution','chatbot','evaluation','counterexample','recommendation','problem'));
COMMIT;
