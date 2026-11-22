BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

CREATE TABLE IF NOT EXISTS member_daily_token_usage (
  solved_ac_id bigint NOT NULL REFERENCES members(solved_ac_id) ON DELETE CASCADE,
  usage_date date NOT NULL,
  model text NOT NULL,
  input_tokens bigint NOT NULL CHECK (input_tokens >= 0),
  cached_input_tokens bigint NOT NULL CHECK (cached_input_tokens BETWEEN 0 AND input_tokens),
  output_tokens bigint NOT NULL CHECK (output_tokens >= 0),
  measured_requests bigint NOT NULL CHECK (measured_requests > 0),
  PRIMARY KEY (solved_ac_id, usage_date, model)
);

CREATE INDEX IF NOT EXISTS member_daily_token_usage_date_idx ON member_daily_token_usage (usage_date);

COMMIT;
