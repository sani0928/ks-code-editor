import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { GET, PUT } from '../app/api/learning/goals/route.js';
import { defaultGoals, goalProgress, goalWeek, normalizeGoals } from '../lib/learningGoals.js';
import { readSolves } from '../lib/learningSolves.js';
import { requestLearning } from '../lib/learningClient.js';

const settings = { enabled: true, weeklyTarget: 2, showWidget: true, notificationsEnabled: true };
const now = Date.parse('2027-01-03T14:59:59.999Z');
const start = '2026-12-27T15:00:00.000Z';
const coverage = { status: 'complete', from: '2026-12-28', to: '2027-01-03' };
const solve = (problemId, at = start) => ({ problemId, at, tags: ['수학', ' 수학 '] });
const external = { coverage, solves: [solve(1000), solve('1000'), solve(1010, new Date(now).toISOString()),
  solve(1001, '2026-12-27T14:59:59Z'), solve(1002, '2027-01-03T15:00:00Z')] };

test('opt-in settings, validation and legacy accounts', () => {
  assert.deepEqual(defaultGoals, { enabled: false, weeklyTarget: 3, showWidget: false, notificationsEnabled: false });
  for (const weeklyTarget of [0, 101, 2.5, '1', null]) assert.equal(normalizeGoals({ ...settings, weeklyTarget }), null);
  for (const weeklyTarget of [1, 100]) assert.equal(normalizeGoals({ ...settings, weeklyTarget }).weeklyTarget, weeklyTarget);
  assert.equal(normalizeGoals({ ...settings, showWidget: 1 }), null);
  assert.deepEqual(normalizeGoals({ ...settings, enabled: false }), { ...defaultGoals, weeklyTarget: 2 });
  assert.deepEqual(goalProgress(defaultGoals, {}, external, now).milestones, []);
});

test('KST Monday through Sunday across year, leap month and delayed deduplicated solves', () => {
  const current = goalProgress(settings, {}, external, now);
  assert.equal(current.weekStart, '2026-12-28');
  assert.equal(current.weekEnd, '2027-01-03');
  assert.equal(current.solvedCount, 2);
  assert.equal(current.nextAction.kind, 'recommend');
  assert.equal(current.nextAction.label, '옜다추천 열기');
  assert.match(current.milestones.at(-1).description, /이번 주 solved.ac에서 확인/);
  assert.deepEqual(current.milestones.map(m => m.date), ['2027-01-03', '2026-12-28']);
  assert.equal(goalProgress({ ...settings, weeklyTarget: 3 }, {}, external, now).milestones.length, 1);
  assert.deepEqual(goalProgress(settings, {}, { ...external, solves: [...external.solves].reverse() }, now), current);
  const next = goalProgress(settings, {}, external, now + 1);
  assert.equal(next.weekStart, '2027-01-04');
  assert.equal(next.solvedCount, null);
  assert.deepEqual(next.milestones, []);
  assert.equal(goalWeek(Date.parse('2024-03-01T00:00:00Z')).weekStart, '2024-02-26');
});

test('unconfirmed data never becomes zero or a lifetime first, editor retries count per problem', () => {
  const passed = { problemId: '1000', at: start, kind: 'review', outcome: 'passed' };
  const data = {
    activities: [passed, { ...passed, id: 'other' }, { ...passed, problemId: 1001, kind: 'test' },
      { ...passed, problemId: 1003, outcome: 'failed' }, { ...passed, problemId: 1004, outcome: 'unverified' }],
    reviews: [{ problemId: 1000, attempts: [{}, passed] }, { problemId: '1005', attempts: [{}, passed, passed] },
      { problemId: 1006, attempts: [passed, { ...passed, outcome: 'failed' }], dueDate: '2027-01-01' }],
  };
  const result = goalProgress(settings, data, null, now);
  assert.equal(result.reviewCount, 2);
  assert.equal(result.solvedCount, null);
  assert.equal(result.nextAction.kind, 'review');
  assert.equal(result.milestones.length, 1);
  const partial = { status: 'partial', from: '2027-01-01', to: coverage.to };
  const delayed = goalProgress(settings, data, { ...external, coverage: partial }, now);
  assert.equal(delayed.solvedCount, 1);
  assert.doesNotMatch(JSON.stringify(delayed.milestones), /첫 해결/);
  assert.equal(goalProgress(settings, {}, { solves: [], coverage: partial }, now).solvedCount, null);
  assert.equal(goalProgress(settings, {}, { solves: [], coverage }, now).solvedCount, 0);
  assert.equal(goalProgress(settings, {}, null, now).nextAction.kind, 'practice');
  const afterWeek = goalProgress(settings, data, null, now + 1);
  assert.equal(afterWeek.reviewCount, 0);
  assert.deepEqual(afterWeek.milestones, []);
});

test('week-inclusive solved.ac request handles late withdrawal and preserves previous month evidence', async t => {
  process.env.SOLVED_AC_CLIENT_ID = 'fixture';
  process.env.SOLVED_AC_CLIENT_SECRET = 'fixture';
  const member = { solved_ac_id: '5', handle: 'test' };
  const problem = id => ({ judgeIds: [{ ojId: 'boj', problemId: String(id) }], tags: [] });
  let from;
  t.mock.method(globalThis, 'fetch', async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/users/test')) return Response.json({ id: 5, handle: 'test' });
    if (url.pathname.endsWith('/tags')) return Response.json({ tags: [] });
    if (url.pathname.endsWith('/problems')) return Response.json({ problems: [problem(1000)] });
    from = url.searchParams.get('from');
    return Response.json({ nextCursor: null, events: [
      { type: 'solved', occurredAt: start, problem: problem(1000) },
      { type: 'solved', occurredAt: start, problem: problem(1001) },
      { type: 'unsolved', occurredAt: '2027-01-01T10:00:00Z', problem: problem(1001) },
    ] });
  });
  const data = await readSolves(member, new AbortController().signal, now, true);
  assert.equal(from, '2026-12-28');
  assert.deepEqual(data.solves.map(item => item.problemId), ['1000']);
  assert.equal(goalProgress(settings, {}, data, now).solvedCount, 1);
});

test('goal requests reject a delayed response from a different session', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ memberId: '2', version: 1, settings }));
  await assert.rejects(requestLearning('1', null, '/goals'), { status: 403 });
});

// No project credentials or network connection. Only the session lookup is mocked.
test('010 upgrade, concurrent edits, opt-in weekly notices, old data and account isolation',
  { skip: !process.env.PGLITE_MODULE }, async t => {
    const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
    const db = new PGlite();
    t.after(() => db.close());
    const migrate = async name => db.exec(await readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
    await migrate('001_accounts');
    await migrate('009_learning');
    await db.exec(`INSERT INTO members(solved_ac_id,handle) VALUES(1,'first'),(2,'second');
      INSERT INTO learning_documents(solved_ac_id,document_key,content) VALUES(1,'plan','{"version":1}');`);
    await migrate('010_learning_goals');
    await migrate('010_learning_goals');
    Object.assign(process.env, {
      DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
      SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback',
    });
    let memberId = '1';
    t.mock.method(pg.Pool.prototype, 'query', (sql, args) => sql.includes('member_sessions')
      ? { rows: [{ solved_ac_id: memberId }] } : db.query(sql, args));
    const request = (body, headers) => new Request('http://localhost/api/learning/goals', {
      headers: { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43), ...headers },
      ...(body && { method: 'PUT', body: JSON.stringify(body) }),
    });
    const put = (value, revision = 0, kind = 'settings') => PUT(request({ memberId, version: 1, kind, value, revision }));
    const get = async () => (await GET(request())).json();
    const week = goalWeek().weekStart;
    const claim = async revision => (await (await put(week, revision, 'notice')).json()).claimed;
    assert.equal((await GET(request(null, { cookie: '' }))).status, 401);
    assert.equal((await PUT(request({}, { origin: 'http://elsewhere' }))).status, 403);
    assert.equal((await PUT(request({ memberId: '2' }))).status, 403);
    assert.equal((await put({ ...settings, weeklyTarget: 101 })).status, 400);
    assert.deepEqual((await get()).settings, defaultGoals);
    assert.equal((await put({ ...settings, notificationsEnabled: false })).status, 200);
    assert.equal(await claim(1), false);
    const results = await Promise.all([put(settings, 1), put({ ...settings, weeklyTarget: 5 }, 1)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const saved = await get();
    assert.equal((await (await put(saved.settings, 1)).json()).revision, 2);
    assert.equal(await claim(1), false);
    assert.deepEqual((await Promise.all([claim(2), claim(2)])).sort(), [false, true]);
    assert.equal((await get()).notifiedWeek, week);
    assert.equal((await put(defaultGoals, 2)).status, 200);
    assert.equal((await put(settings, 3)).status, 200);
    assert.equal(await claim(4), false);
    await db.exec("UPDATE learning_goals SET notified_week = notified_week - 7 WHERE solved_ac_id = 1");
    assert.equal(await claim(4), true);
    memberId = '2';
    assert.deepEqual((await get()).settings, defaultGoals);
    assert.equal((await put(settings)).status, 200);
    assert.equal(await claim(1), true);
    await db.exec('DELETE FROM members WHERE solved_ac_id = 2');
    assert.equal((await get()).revision, 0);
    assert.deepEqual((await db.query('SELECT content FROM learning_documents')).rows, [{ content: { version: 1 } }]);
  });
