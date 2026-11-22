BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS daily_limit integer NOT NULL DEFAULT 50 CHECK (daily_limit >= 0);

CREATE TABLE IF NOT EXISTS member_workspaces (
  solved_ac_id bigint PRIMARY KEY REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS member_daily_usage (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  usage_date date NOT NULL,
  chatbot_count integer NOT NULL DEFAULT 0 CHECK (chatbot_count >= 0),
  remote_count integer NOT NULL DEFAULT 0 CHECK (remote_count >= 0),
  PRIMARY KEY (solved_ac_id, usage_date)
);

CREATE INDEX IF NOT EXISTS member_daily_usage_date_idx ON member_daily_usage (usage_date);

COMMIT;
