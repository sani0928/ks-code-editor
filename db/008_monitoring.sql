BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

CREATE TABLE IF NOT EXISTS monitoring_events (
  feature text NOT NULL CHECK (feature IN ('execution','chatbot','evaluation','recommendation','problem')),
  request_id uuid NOT NULL,
  event_date date NOT NULL DEFAULT (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date,
  outcome text NOT NULL CHECK (outcome IN ('success','failed','cancelled')),
  elapsed_ms integer CHECK (elapsed_ms >= 0),
  language text CHECK (language IN ('python','javascript','cpp','c','java')),
  provider text CHECK (provider IN ('pyodide','onlinecompiler','piston')),
  guest boolean,
  model_hash text,
  input_tokens bigint CHECK (input_tokens >= 0),
  cached_tokens bigint CHECK (cached_tokens BETWEEN 0 AND input_tokens),
  output_tokens bigint CHECK (output_tokens >= 0),
  PRIMARY KEY (feature, request_id),
  CHECK ((feature = 'execution') = (language IS NOT NULL AND provider IS NOT NULL AND guest IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS monitoring_events_date_idx ON monitoring_events(event_date);

CREATE TABLE IF NOT EXISTS monitoring_visits (
  visit_date date NOT NULL DEFAULT (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date,
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  PRIMARY KEY (visit_date, solved_ac_id)
);

COMMIT;
