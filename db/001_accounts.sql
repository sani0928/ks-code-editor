BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

CREATE TABLE IF NOT EXISTS members (
  solved_ac_id bigint PRIMARY KEY CHECK (solved_ac_id > 0),
  handle text NOT NULL,
  tier smallint CHECK (tier BETWEEN 0 AND 31),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS member_sessions (
  token_hash text PRIMARY KEY,
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS member_sessions_expires_at_idx ON member_sessions (expires_at);

COMMIT;
