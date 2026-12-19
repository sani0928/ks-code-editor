BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

CREATE TABLE IF NOT EXISTS workspace_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS workspace_versions_by_member ON workspace_versions(solved_ac_id, id DESC);

CREATE OR REPLACE FUNCTION keep_workspace_version(owner_id bigint, saved jsonb, label text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  latest workspace_versions%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(184236298, hashint8(owner_id));
  SELECT * INTO latest FROM workspace_versions WHERE solved_ac_id = owner_id ORDER BY id DESC LIMIT 1;
  IF latest.snapshot = saved THEN RETURN; END IF;
  IF label = '자동 보관' AND latest.created_at > now() - interval '15 minutes' THEN RETURN; END IF;
  INSERT INTO workspace_versions(solved_ac_id, snapshot, reason) VALUES (owner_id, saved, label);
  DELETE FROM workspace_versions WHERE solved_ac_id = owner_id AND id IN (
    SELECT id FROM workspace_versions WHERE solved_ac_id = owner_id ORDER BY id DESC OFFSET 20
  );
END $$;

CREATE OR REPLACE FUNCTION archive_prior_workspace() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.snapshot #>> '{problem,problemId}' IS DISTINCT FROM NEW.snapshot #>> '{problem,problemId}' THEN
    PERFORM keep_workspace_version(OLD.solved_ac_id, OLD.snapshot, '문제 전환 전');
  ELSIF OLD.snapshot->'files' IS DISTINCT FROM NEW.snapshot->'files'
     OR OLD.snapshot->'solutions' IS DISTINCT FROM NEW.snapshot->'solutions'
     OR OLD.snapshot->'testCases' IS DISTINCT FROM NEW.snapshot->'testCases' THEN
    PERFORM keep_workspace_version(OLD.solved_ac_id, OLD.snapshot, '자동 보관');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Workspace archive unavailable (%)', SQLSTATE;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS archive_prior_workspace ON member_workspaces;
CREATE TRIGGER archive_prior_workspace AFTER UPDATE OF snapshot ON member_workspaces
FOR EACH ROW EXECUTE FUNCTION archive_prior_workspace();
COMMIT;
