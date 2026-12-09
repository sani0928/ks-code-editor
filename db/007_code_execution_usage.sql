BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

ALTER TABLE member_daily_usage
  ADD COLUMN IF NOT EXISTS python_count integer NOT NULL DEFAULT 0 CHECK (python_count >= 0);

CREATE TABLE IF NOT EXISTS guest_daily_code_usage (
  usage_date date PRIMARY KEY,
  python_count bigint NOT NULL DEFAULT 0 CHECK (python_count >= 0)
);

COMMIT;
