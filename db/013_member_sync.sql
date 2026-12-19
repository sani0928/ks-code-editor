BEGIN;
SELECT pg_advisory_xact_lock(184236297, 13);

-- Each collection has its own optimistic revision. A cleared collection retains
-- its revision so an offline client cannot recreate it with a stale write.
CREATE TABLE IF NOT EXISTS member_sync_documents (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('preferences','presets','exams','hints','recommendations','evaluations')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  content jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (solved_ac_id, kind)
);
COMMIT;
