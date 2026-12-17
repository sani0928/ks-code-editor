import { createHash, randomUUID } from 'node:crypto';
import { getDb } from './db.js';

export function modelHash(model) {
  return createHash('sha256').update(model).digest('hex');
}

// A missing migration or busy database must not change the primary operation's result.
async function write(sql, values) {
  let timeout;
  try {
    await Promise.race([
      getDb().query(sql, values),
      new Promise(resolve => { timeout = setTimeout(resolve, 200); }),
    ]);
  } catch {
    // Never log SQL arguments or provider errors here.
  } finally {
    clearTimeout(timeout);
  }
}

export function recordVisit(memberId) {
  return write('INSERT INTO monitoring_visits (solved_ac_id) VALUES ($1) ON CONFLICT DO NOTHING', [memberId]);
}

export function recordEvent({
  feature, requestId = randomUUID(), outcome, elapsedMs, language, provider, guest, model, tokens,
}) {
  return write(`
    INSERT INTO monitoring_events
      (feature, request_id, outcome, elapsed_ms, language, provider, guest, model_hash,
       input_tokens, cached_tokens, output_tokens)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (feature, request_id) DO NOTHING
  `, [
    feature, requestId, outcome, elapsedMs == null ? null : Math.round(elapsedMs),
    language ?? null, provider ?? null, guest ?? null, model ? modelHash(model) : null,
    tokens?.input ?? null, tokens?.cached ?? null, tokens?.output ?? null,
  ]);
}

const valid = value => Number.isSafeInteger(value) && value >= 0;

// One feature request can include multiple model calls, retries or streamed chunks.
export function aiMeasurement(feature, model) {
  const requestId = randomUUID();
  let elapsedMs = 0;
  let attempts = 0;
  let measured = 0;
  const tokens = { input: 0, cached: 0, output: 0 };
  return {
    async measure(invoke) {
      const start = performance.now();
      attempts++;
      try {
        return await invoke();
      } finally {
        elapsedMs += performance.now() - start;
      }
    },
    observe(usage) {
      const { input_tokens: input, output_tokens: output, input_token_details: details } = usage ?? {};
      if (!valid(input) || !valid(output)) return;
      measured++;
      tokens.input += input;
      tokens.output += output;
      const cached = details?.cache_read;
      if (tokens.cached !== null && valid(cached) && cached <= input) tokens.cached += cached;
      else tokens.cached = null;
    },
    finish(success, cancelled) {
      return recordEvent({
        feature, requestId, model, outcome: cancelled ? 'cancelled' : success ? 'success' : 'failed',
        elapsedMs: attempts ? elapsedMs : null,
        tokens: measured === attempts ? tokens : null,
      });
    },
  };
}
