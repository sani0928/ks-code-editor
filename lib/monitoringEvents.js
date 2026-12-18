import { createHash, randomUUID } from 'node:crypto';
import { getDb } from './db.js';

export function modelHash(model) {
  return createHash('sha256').update(model).digest('hex');
}

// A missing migration or busy database must not change the primary operation's result.
async function write(sql, values, fallback) {
  let timeout;
  try {
    await Promise.race([
      getDb().query(sql, values).catch(error => {
        if (error.code === '42703' && fallback) return fallback();
        throw error;
      }),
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
  const split = tokens?.split;
  const extra = split ? ', cache_write_tokens, long_input_tokens, long_cached_tokens, long_write_tokens, long_output_tokens' : '';
  return write(`
    INSERT INTO monitoring_events
      (feature, request_id, outcome, elapsed_ms, language, provider, guest, model_hash,
       input_tokens, cached_tokens, output_tokens${extra})
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11${split ? ',$12,$13,$14,$15,$16' : ''})
    ON CONFLICT (feature, request_id) DO NOTHING
  `, [
    feature, requestId, outcome, elapsedMs == null ? null : Math.round(elapsedMs),
    language ?? null, provider ?? null, guest ?? null, model ? modelHash(model) : null,
    tokens?.input ?? null, tokens?.cached ?? null, tokens?.output ?? null,
    ...(split ? [split.writes, split.input, split.cached, split.longWrites, split.output] : []),
  ], split ? () => recordEvent({
    feature, requestId, outcome, elapsedMs, language, provider, guest, model,
    tokens: { ...tokens, split: null },
  }) : null);
}

export const longContextThreshold = 272000;
const valid = value => Number.isSafeInteger(value) && value >= 0;

// One feature request can include multiple model calls, retries or streamed chunks.
export function aiMeasurement(feature, model) {
  const requestId = randomUUID();
  let elapsedMs = 0;
  let attempts = 0;
  let measured = 0;
  const split = { writes: 0, input: 0, cached: 0, longWrites: 0, output: 0 };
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
    observe(usage, metadata) {
      const { input_tokens: input, output_tokens: output, input_token_details: details } = usage ?? {};
      if (!valid(input) || !valid(output)) return;
      measured++;
      tokens.input += input;
      tokens.output += output;
      // LangChain can omit cache creation from normalized OpenAI usage.
      const raw = metadata?.usage ?? metadata?.tokenUsage;
      const prompt = raw?.prompt_tokens_details ?? raw?.input_tokens_details;
      const cached = details?.cache_read ?? prompt?.cached_tokens;
      const writes = details?.cache_creation ?? details?.cache_write ?? prompt?.cache_write_tokens
        ?? prompt?.cache_creation_tokens ?? raw?.cache_creation_input_tokens ?? 0;
      if (tokens.cached === null || !valid(cached) || !valid(writes) || cached + writes > input) {
        tokens.cached = null;
        return;
      }
      tokens.cached += cached;
      split.writes += writes;
      if (input > longContextThreshold) {
        split.input += input;
        split.cached += cached;
        split.longWrites += writes;
        split.output += output;
      }
      // Plain short requests are represented exactly by the original three counters.
      if (tokens.input > longContextThreshold || split.writes) tokens.split = split;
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
