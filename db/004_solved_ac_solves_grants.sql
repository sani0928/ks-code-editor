BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

CREATE TABLE IF NOT EXISTS solved_ac_solves_grants (
  solved_ac_id bigint PRIMARY KEY REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  access_token text NOT NULL,
  access_expires_at timestamptz NOT NULL,
  refresh_token text,
  refresh_expires_at timestamptz,
  CHECK ((refresh_token IS NULL) = (refresh_expires_at IS NULL))
);

COMMIT;
