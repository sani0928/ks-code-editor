import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { ChatOpenAI } from '@langchain/openai';
import { GET as health } from '../app/api/health/route.js';
import { GET as monitoring } from '../app/api/admin/monitoring/route.js';
import { GET as session } from '../app/api/auth/session/route.js';
import { POST as python } from '../app/api/monitoring/python/route.js';
import { POST as remote } from '../app/api/execute-code/route.js';
import { POST as problem } from '../app/api/crawl-problem/route.js';
import { POST as chat } from '../app/api/chatbot/route.js';
import { disposePythonWorker, runSnapshot } from '../lib/codeRunner.js';
import { checkDependencies } from '../lib/monitoringDependencies.js';
import { monitoringPeriod, readPricing } from '../lib/monitoring.js';

const origin = 'http://localhost';
const cookie = `ksc-session=${'m'.repeat(43)}`;
const request = (body, headers = { origin, cookie }, signal) => new Request(origin, {
  method: 'POST', headers, signal, body: JSON.stringify(body),
});

function setup(t, query) {
  const original = process.env;
  process.env = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture', SOLVED_AC_CLIENT_SECRET: 'private',
    SOLVED_AC_REDIRECT_URI: origin + '/api/auth/solved-ac/callback', OPENAI_API_KEY: 'private',
    OPENAI_CHAT_MODEL: 'fixture', PISTON_EXECUTE_URL: 'https://runner.test/execute',
  };
  t.after(() => { process.env = original; });
  t.mock.method(pg.Pool.prototype, 'query', query);
}

test('Seoul day, week and month windows and unverified pricing', () => {
  const midnight = Date.parse('2025-12-31T15:00:00Z');
  assert.equal(monitoringPeriod(1, midnight - 1).to, '2025-12-31');
  assert.deepEqual(monitoringPeriod(7, midnight), {
    days: 7, timeZone: 'Asia/Seoul', from: '2025-12-26', to: '2026-01-01',
  });
  assert.equal(monitoringPeriod(30, midnight).from, '2025-12-03');
  const valid = { source: 'https://example.test/fixture', asOf: '2025-12-01', models: { model: { input: 5, cached: 1, output: 10 } } };
  for (const changes of [{ asOf: '2025-02-29' }, { asOf: '2026-01-02' }, { source: '' },
    { models: { model: { input: -1, cached: 1, output: 1 } } }, { models: {} }]) {
    assert.equal(readPricing('2026-01-01', JSON.stringify({ ...valid, ...changes })), null);
  }
  assert.equal(readPricing('2026-01-01', 'invalid'), null);
  assert.equal(readPricing('2026-01-01', ''), null);
});

test('admin authorization precedes all probes, periods are strict, missing tables never fabricate zeros', async t => {
  let admin = false;
  let unavailable = false;
  let failReport = false;
  const visits = [];
  setup(t, async (sql, args) => {
    if (unavailable) throw new Error('private');
    if (sql.includes('FROM member_sessions')) return { rows: [{ is_admin: admin, solved_ac_id: '5' }] };
    if (sql.includes('INSERT INTO monitoring_visits')) visits.push(args);
    if (sql.includes('FROM monitoring_events') && failReport) throw new Error('private');
    if (sql.includes('FROM monitoring_visits')) return { rows: [{ dau: 2, wau: 4, returning: 1, eligible: 2 }] };
    return { rows: [] };
  });
  const get = (query = '', headers = { cookie }) => monitoring(new Request(origin + '/api/admin/monitoring' + query, { headers }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response());
  assert.equal((await get('', {})).status, 401);
  assert.equal((await get()).status, 403);
  await session(new Request(origin, { headers: { cookie } }));
  admin = true;
  await session(new Request(origin, { headers: { cookie } }));
  assert.deepEqual(visits, []); // session reads are not visits
  for (const params of ['?days=', '?days=2', '?days=07', '?days=7&days=1']) assert.equal((await get(params)).status, 400);
  unavailable = true;
  assert.equal((await get()).status, 503);
  assert.equal(fetch.mock.callCount(), 0);
  unavailable = false;
  for (const days of [1, 7, 30]) {
    const response = await get(days === 7 ? '' : '?days=' + days);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const report = await response.json();
    assert.equal(report.period.days, days);
    assert.equal(report.activity.dau, 2);
    assert.equal(report.problems.requests, 0);
    assert.equal(report.pricingAsOf, '2026-12-19');
    assert.equal(report.dependencies.length, 4);
    assert.doesNotMatch(JSON.stringify(report), /private|runner\.test/);
  }
  failReport = true;
  const partial = await (await get()).json();
  assert.equal(partial.problems.requests, null);
  assert.equal(partial.activity.wau, null);
  assert.match(partial.notes[0], /008/);
  assert.doesNotMatch(JSON.stringify(partial), /private/);
});

test('isolated DB, execution, AI and problem faults, rate limiting and missing config leave health unchanged', async t => {
  const env = { OPENAI_API_KEY: 'private', PISTON_EXECUTE_URL: 'https://runner.test/execute' };
  let fault;
  const db = { async query() { if (fault === 0) throw new Error('private'); } };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, undefined);
    const index = url.includes('runner.test') ? 1 : url.includes('openai') ? 2 : 3;
    if (index === 1) assert.equal(options.method, 'HEAD');
    if (index !== 2) assert.equal(options.headers, undefined);
    if (fault === index && index === 2) throw new DOMException('private', 'TimeoutError');
    return new Response(null, { status: fault === index ? 503 : fault === 4 ? 429 : 200 });
  });
  for (fault = 0; fault < 4; fault++) {
    const rows = await checkDependencies(db, env);
    assert.deepEqual(rows.map(row => row.status), rows.map((_, i) => i === fault ? 'error' : 'ok'));
    assert.ok(rows.every(row => row.latencyMs >= 0 && Date.parse(row.checkedAt)));
    assert.doesNotMatch(JSON.stringify(rows), /private|runner\.test/);
    assert.deepEqual(await health().json(), { status: 'ok' });
  }
  assert.deepEqual((await checkDependencies(db, env)).map(row => row.status), ['ok', 'degraded', 'degraded', 'degraded']);
  assert.deepEqual((await checkDependencies(db, {})).slice(1, 3).map(row => [row.status, row.latencyMs]),
    [['unknown', null], ['unknown', null]]);
});

test('each browser run records one anonymous result and preserves the original usage count', async t => {
  let worker;
  const previous = globalThis.Worker;
  globalThis.Worker = class extends EventTarget {
    constructor() { super(); worker = this; }
    terminate() {}
    postMessage() {}
  };
  t.after(() => { disposePythonWorker(); globalThis.Worker = previous; });
  const calls = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  for (const status of ['success', 'runtime_error', 'cancelled']) {
    const controller = new AbortController();
    const result = runSnapshot({ language: 'python', code: 'private', inputText: 'private' }, controller.signal);
    if (status === 'cancelled') {
      controller.abort();
      await assert.rejects(result, { name: 'AbortError' });
    } else {
      worker.dispatchEvent(new MessageEvent('message', { data: { type: 'result', result: { status } } }));
      assert.equal((await result).status, status);
    }
  }
  const requests = calls.mock.calls.map(call => call.arguments);
  assert.equal(requests.filter(([url]) => url === '/api/usage/execution').length, 3);
  const rows = requests.filter(([url]) => url === '/api/monitoring/python').map(([, options]) => JSON.parse(options.body));
  assert.deepEqual(rows.map(row => row.outcome), ['success', 'failed', 'cancelled']);
  assert.equal(new Set(rows.map(row => row.requestId)).size, 3);
  assert.doesNotMatch(JSON.stringify(requests), /private/);
});

test('slow dependency degrades independently and a failing metrics insert does not break execution', async t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const env = { MONITORING_EXECUTION_HEALTH_URL: 'https://runner.test/status' };
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === env.MONITORING_EXECUTION_HEALTH_URL) {
      await new Promise(resolve => setImmediate(resolve));
      now = 1500;
    }
    return Response.json({ run: { code: 0 } });
  });
  const checks = await checkDependencies({ query: async () => {} }, env);
  assert.deepEqual(checks.map(row => row.status), ['ok', 'degraded', 'unknown', 'ok']);
  assert.equal(checks[1].latencyMs, 1500);
  let attempts = 0;
  setup(t, async sql => {
    if (sql.includes('INSERT INTO monitoring_events')) {
      attempts++;
      throw new Error('missing table');
    }
    return { rows: [{ solved_ac_id: '1' }] };
  });
  const result = await remote(request({ language: 'java', code: 'private' }));
  assert.equal((await result.json()).status, 'success');
  assert.equal(attempts, 1);
});

test('only validated Python results, remote completions, streamed AI outcomes and valid problem lookups reach events', async t => {
  const events = [];
  setup(t, async (sql, args) => {
    if (sql.includes('FROM member_sessions')) return { rows: [{ solved_ac_id: '5', tier: 10 }] };
    if (sql.includes('INSERT INTO monitoring_events')) events.push(args);
    return { rows: [{ allowed: true, usageDate: '2026-01-01' }] };
  });
  const body = { requestId: crypto.randomUUID(), outcome: 'cancelled', elapsedMs: 500 };
  assert.equal((await python(request(body, {}))).status, 403);
  for (const extra of [{ code: 'private' }, { elapsedMs: -1 }, { requestId: 'private' }, { outcome: 'ok' }, { guest: false }]) {
    assert.equal((await python(request({ ...body, ...extra }))).status, 400);
  }
  assert.equal((await python(request(body, { origin }))).status, 204);
  assert.equal((await python(request({ ...body, requestId: crypto.randomUUID(), outcome: 'success' }))).status, 204);
  assert.deepEqual(events.map(row => row.slice(2, 7)), [
    ['cancelled', 500, 'python', 'pyodide', true], ['success', 500, 'python', 'pyodide', false],
  ]);
  const controller = new AbortController();
  let mode = 'success';
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('runner.test')) {
      if (mode === 'cancelled') controller.abort();
      return Response.json({ run: { code: mode === 'failed' ? 1 : 0, stdout: 'private' } });
    }
    if (url.includes('acmicpc.net')) return new Response('<h1 id="problem_title">private</h1><div id="problem_description">text</div>',
      { status: mode === 'failed' ? 502 : 200 });
    return new Response(null, { status: 404 });
  });
  for (mode of ['success', 'failed', 'cancelled']) {
    await remote(request({ language: 'cpp', code: 'private', inputText: 'private' }, undefined, controller.signal));
    assert.equal(events.at(-1)[2], mode);
    assert.deepEqual(events.at(-1).slice(4, 7), ['cpp', 'piston', false]);
  }
  assert.equal((await problem(request({ problemId: 'wrong' }))).status, 400);
  for (mode of ['success', 'failed']) {
    assert.equal((await problem(request({ problemId: 1000 }))).status, mode === 'success' ? 200 : 502);
    assert.equal(events.at(-1)[0], 'problem');
    assert.equal(events.at(-1)[2], mode);
  }
  t.mock.method(ChatOpenAI.prototype, 'stream', async function* () {
    yield { content: 'private' };
    if (mode === 'failed') throw new Error('private');
    yield { usage_metadata: { input_tokens: 10, output_tokens: 5, input_token_details: { cache_read: 2 } } };
  });
  for (mode of ['success', 'failed']) {
    const response = await chat(request({ messages: [{ role: 'user', content: 'private' }] }));
    await response.text();
    assert.equal(events.at(-1)[0], 'chatbot');
    assert.equal(events.at(-1)[2], mode);
    assert.deepEqual(events.at(-1).slice(8), mode === 'failed' ? [null, null, null] : [10, 2, 5]);
  }
  assert.equal(events.length, 9);
  assert.doesNotMatch(JSON.stringify(events), /private|fixture/);
});
