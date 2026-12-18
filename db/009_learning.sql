BEGIN;
SELECT pg_advisory_xact_lock(184236297, 9);

-- Keep learning data independent of workspace replacements and old editor clients.
CREATE TABLE IF NOT EXISTS learning_documents (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  document_key text NOT NULL CHECK (document_key = 'plan' OR document_key ~ '^[1-9][0-9]{0,8}$'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  PRIMARY KEY (solved_ac_id, document_key)
);

CREATE TABLE IF NOT EXISTS learning_activities (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  event_id text NOT NULL,
  activity jsonb NOT NULL CHECK (jsonb_typeof(activity) = 'object'),
  PRIMARY KEY (solved_ac_id, event_id)
);

COMMIT;
