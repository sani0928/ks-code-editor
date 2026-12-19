BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

-- Removing the solves permission also erases the derived records.
CREATE TABLE IF NOT EXISTS member_problem_status (
  solved_ac_id bigint NOT NULL REFERENCES solved_ac_solves_grants(solved_ac_id) ON DELETE CASCADE,
  problem_id text NOT NULL CHECK (problem_id ~ '^[1-9][0-9]{0,8}$'),
  status text CHECK (status IN ('solved','partial','tried','none')),
  checked_at timestamptz NOT NULL,
  retry_at timestamptz,
  PRIMARY KEY (solved_ac_id, problem_id)
);
CREATE TABLE IF NOT EXISTS member_solve_feed (
  solved_ac_id bigint PRIMARY KEY REFERENCES solved_ac_solves_grants(solved_ac_id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  checked_at timestamptz NOT NULL
);
COMMIT;
