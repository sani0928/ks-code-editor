BEGIN;
SELECT pg_advisory_xact_lock(184236297, 1);

-- NULL long_input_tokens marks legacy rows with only request totals.
ALTER TABLE monitoring_events
  ADD COLUMN IF NOT EXISTS cache_write_tokens bigint CHECK (cache_write_tokens BETWEEN 0 AND input_tokens - cached_tokens),
  ADD COLUMN IF NOT EXISTS long_input_tokens bigint CHECK (long_input_tokens BETWEEN 0 AND input_tokens),
  ADD COLUMN IF NOT EXISTS long_cached_tokens bigint CHECK (long_cached_tokens BETWEEN 0 AND cached_tokens),
  ADD COLUMN IF NOT EXISTS long_write_tokens bigint CHECK (long_write_tokens BETWEEN 0 AND cache_write_tokens),
  ADD COLUMN IF NOT EXISTS long_output_tokens bigint CHECK (long_output_tokens BETWEEN 0 AND output_tokens);

COMMIT;
