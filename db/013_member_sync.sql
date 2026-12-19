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
-- Invalidate recommendation copies on revoke, including remote grant expiry cleanup.
CREATE OR REPLACE FUNCTION clear_synced_recommendations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE member_sync_documents SET content = '[]'::jsonb, revision = revision + 1, updated_at = now()
    WHERE solved_ac_id = OLD.solved_ac_id AND kind = 'recommendations';
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS clear_synced_recommendations ON solved_ac_solves_grants;
CREATE TRIGGER clear_synced_recommendations AFTER DELETE ON solved_ac_solves_grants
  FOR EACH ROW EXECUTE FUNCTION clear_synced_recommendations();
COMMIT;
