import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { monitoringPeriod, readMonitoring, readPricing } from '../lib/monitoring.js';
import { aiMeasurement, recordEvent, recordVisit } from '../lib/monitoringEvents.js';

// Optional standalone PostgreSQL engine. Never connect to a configured database.
test('008 migration and report queries on isolated PostgreSQL', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  const migrate = async name => db.exec(await readFile(new URL(`../db/${name}.sql`, import.meta.url), 'utf8'));
  await migrate('001_accounts');
  await migrate('008_monitoring');
  await migrate('008_monitoring');
  process.env.DATABASE_URL = 'postgres://localhost/fixture';
  t.mock.method(pg.Pool.prototype, 'query', (sql, args) => db.query(sql, args));
  await db.exec("INSERT INTO members(solved_ac_id, handle) SELECT n, 'user' || n FROM generate_series(1,6) n");
  await recordVisit('1');
  await recordVisit('1');
  assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM monitoring_visits')).rows[0].n, 1);
  await db.exec(`
    TRUNCATE monitoring_visits;
    INSERT INTO monitoring_visits VALUES
      ('2025-12-25',1), ('2026-01-01',1), ('2026-01-07',1),
      ('2025-12-31',2), ('2026-01-06',3), ('2026-01-07',3),
      ('2025-12-24',4), ('2026-01-08',5), ('2026-01-01',6)`);
  const day = Date.parse('2026-01-06T15:00:00Z');
  const period = monitoringPeriod(7, day);
  const query = (days, pricing) => readMonitoring(db, monitoringPeriod(days, day), pricing);
  const activity = async days => {
    const { dau, wau, returning, eligible } = (await query(days)).activity;
    return [dau, wau, returning, eligible];
  };
  assert.deepEqual(await activity(1), [2, 3, 1, 1]);
  assert.deepEqual(await activity(7), [2, 3, 1, 2]);
  assert.deepEqual(await activity(30), [2, 3, 0, 0]);

  const run = { feature: 'execution', provider: 'piston', language: 'cpp', guest: false, outcome: 'success', elapsedMs: 200 };
  const duplicate = { ...run, requestId: crypto.randomUUID() };
  await recordEvent(duplicate);
  await recordEvent({ ...duplicate, outcome: 'failed' });
  await recordEvent({ ...run, outcome: 'failed', elapsedMs: 100 });
  await recordEvent({ ...run, outcome: 'cancelled', elapsedMs: 20000 });
  await recordEvent({ ...run, provider: 'onlinecompiler', outcome: 'cancelled' });
  await recordEvent({ ...run, provider: 'pyodide', language: 'python', guest: true });
  await recordEvent({ ...run, provider: 'pyodide', language: 'python', guest: false });
  await recordEvent({ feature: 'problem', outcome: 'success', elapsedMs: 10 });
  await recordEvent({ feature: 'problem', outcome: 'failed', elapsedMs: 30 });
  await recordEvent({ feature: 'problem', outcome: 'cancelled', elapsedMs: 90 });
  const chat = aiMeasurement('chatbot', 'm1');
  for (let i = 0; i < 2; i++) {
    chat.observe(await chat.measure(() => ({ input_tokens: 50, output_tokens: 10, input_token_details: { cache_read: 20 } })));
  }
  await chat.finish(true, false);
  await chat.finish(false, false);
  const second = { feature: 'chatbot', model: 'm2', outcome: 'failed', elapsedMs: 50,
    tokens: { input: 200, cached: 100, output: 50 } };
  await recordEvent(second);
  await recordEvent({ ...second, feature: 'recommendation', tokens: null });
  await recordEvent({ ...second, feature: 'evaluation', model: 'missing' });
  await db.exec(`
    UPDATE monitoring_events SET event_date = '2026-01-01';
    UPDATE monitoring_events SET elapsed_ms = 10 WHERE feature = 'chatbot' AND outcome = 'success';
    INSERT INTO monitoring_events (feature, request_id, outcome, event_date)
      VALUES ('problem', gen_random_uuid(), 'failed', '2025-12-31'),
             ('problem', gen_random_uuid(), 'success', '2026-01-08')`);
  assert.equal((await query(1)).problems.requests, 0);
  assert.equal((await query(30)).problems.requests, 3);
  const pricing = readPricing(period.to, JSON.stringify({ source: 'https://example.test/fixture', asOf: '2026-01-01',
    models: { m1: { input: 2, cached: 1, output: 10 }, m2: { input: 4, cached: 2, output: 20 } } }));
  const report = await query(7, pricing);
  assert.deepEqual(report.problems, { requests: 2, errors: 1, avgMs: 20 });
  assert.deepEqual(report.execution, [
    { language: 'cpp', provider: 'onlinecompiler', success: 0, failed: 0, cancelled: 1, avgMs: null },
    { language: 'cpp', provider: 'piston', success: 1, failed: 1, cancelled: 1, avgMs: 150 },
    { language: 'python', provider: 'pyodide', success: 2, failed: 0, cancelled: 0, avgMs: 200 },
  ]);
  assert.match(report.notes.join(' '), /비회원 1건/);
  assert.equal(report.pricingAsOf, '2026-01-01');
  assert.deepEqual(report.ai[0], { feature: 'chatbot', requests: 2, errors: 1, avgMs: 30,
    inputTokens: 300, cachedTokens: 140, outputTokens: 70, estimatedUsd: 0.00196 });
  assert.equal(report.ai[1].estimatedUsd, null);
  assert.equal(report.ai[2].inputTokens, null);
  assert.equal(report.ai[2].estimatedUsd, null);
  assert.equal((await query(7)).ai[0].estimatedUsd, null);

  const luna = readPricing('2026-12-19', '');
  const runLuna = async (...inputs) => {
    const metric = aiMeasurement('chatbot', 'gpt-6-luna');
    for (const input of inputs) {
      metric.observe(await metric.measure(() => ({
        input_tokens: input, output_tokens: 1000,
        input_token_details: { cache_read: 1000, cache_creation: input === 272001 ? undefined : 2000 },
      })), { usage: { prompt_tokens_details: { cache_write_tokens: 2000 } } });
    }
    await metric.finish(true, false);
  };
  const current = async () => (await readMonitoring(db, monitoringPeriod(1), luna)).ai[0];
  await runLuna(272000);
  assert.equal((await current()).estimatedUsd, (271000 * 0.10 + 1000 * 0.01 + 1000 * 0.50) / 1e6);
  await migrate('011_monitoring_ai_tokens');
  await migrate('011_monitoring_ai_tokens');
  const prior = (await current()).estimatedUsd;
  await runLuna(272000, 272001);
  await runLuna(150000, 150000);
  const short = n => ((n - 3000) * 0.10 + 10 + 250 + 500) / 1e6;
  const long = (269001 * 0.20 + 20 + 500 + 750) / 1e6;
  const result = await current();
  assert.equal(result.requests, 3);
  assert.ok(Math.abs(result.estimatedUsd - prior - short(272000) - long - 2 * short(150000)) < 1e-12);
});
