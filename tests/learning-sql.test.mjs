import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { GET, PUT } from '../app/api/learning/route.js';

// Optional in-process PostgreSQL, never use the project's database.
test('009 migration, per-account GET/PUT, duplicate delivery and concurrent edits', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of ['001_accounts', '009_learning', '009_learning']) {
    await db.exec(await readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
  }
  await db.exec("INSERT INTO members(solved_ac_id,handle) VALUES(1,'first'),(2,'second')");
  Object.assign(process.env, {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
    SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback',
  });
  let memberId = '1';
  t.mock.method(pg.Pool.prototype, 'query', (sql, args) => sql.includes('member_sessions')
    ? { rows: [{ solved_ac_id: memberId }] } : db.query(sql, args));
  const request = (body, headers) => new Request('http://localhost/api/learning', {
    headers: { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43), ...headers },
    ...(body && { method: 'PUT', body: JSON.stringify(body) }),
  });
  const put = (kind, value, revision = 0) => PUT(request({ version: 1, memberId, kind, value, revision }));
  const get = async () => (await GET(request())).json();

  assert.equal((await GET(request(null, { cookie: '' }))).status, 401);
  assert.equal((await PUT(request({}, { origin: 'http://elsewhere' }))).status, 403);
  assert.equal((await PUT(request({ memberId: '2' }))).status, 403);
  assert.equal((await PUT(request({ memberId, kind: 'plan', value: {}, revision: 0 }))).status, 400);
  assert.deepEqual((await get()).reviews, []);
  const activity = { id: 'a1', tags: ['BFS'], problemId: '1000', at: '2026-12-12T01:00:00Z', kind: 'test', outcome: 'failed' };
  for (let i = 0; i < 2; i++) {
    assert.equal((await put('activity', { ...activity, code: 'private', input: 'private' })).status, 200);
  }
  assert.deepEqual((await get()).activities, [activity]);
  const attempt = { id: 'try-1', fileName: 'a.py', language: 'python', at: activity.at, code: 'print(0)',
    input: '', actual: '0', expected: '1', feedback: '메모', outcome: 'failed' };
  const note = { id: 'note-1', problemId: '1000', title: '덧셈', tags: [], attempts: [attempt], memo: '원본', dueDate: '2026-12-20' };
  assert.equal((await put('review', note)).status, 200);
  assert.equal((await (await put('review', note)).json()).revision, 1);
  assert.equal((await put('review', { ...note, attempts: [{ ...attempt, code: 'overwrite' }] }, 1)).status, 409);
  const retry = { ...attempt, id: 'try-2', outcome: 'passed', actual: '1', code: 'print(1)' };
  const next = { ...note, attempts: [attempt, retry] };
  assert.equal((await put('review', next, 1)).status, 200);
  assert.equal((await put('review', note, 2)).status, 409);
  assert.equal((await put('review', { ...note, memo: 'stale' }, 1)).status, 409);
  const plan = { version: 1, goal: 11, minutes: 90, basis: 'Silver III', weeks: [1, 8, 15, 22].map(day => ({
    done: day === 1, start: '2026-12-' + String(day).padStart(2, '0'), topic: '정렬', reason: '', tasks: [],
  })) };
  assert.equal((await put('plan', { ...plan, version: 2 })).status, 400);
  assert.equal((await put('plan', plan)).status, 200);
  assert.equal((await put('plan', { ...plan, weeks: plan.weeks.map(week => ({ ...week, done: false })) }, 1)).status, 409);
  const results = await Promise.all([put('plan', { ...plan, goal: 12 }, 1), put('plan', { ...plan, goal: 13 }, 1)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const saved = await get();
  assert.deepEqual(saved.revisions, { 1000: 2, plan: 2 });
  assert.deepEqual(saved.reviews, [next]);
  assert.equal(saved.plan.weeks[0].done, true);
  memberId = '2';
  assert.deepEqual(await get(), { memberId, activities: [], reviews: [], plan: null, version: 1, revisions: {} });
  assert.equal((await put('activity', activity)).status, 200);
  assert.equal((await put('review', note)).status, 200);
  await db.exec('DELETE FROM members WHERE solved_ac_id = 2');
  assert.deepEqual((await get()).activities, []);
  assert.deepEqual((await get()).reviews, []);
  memberId = '1';
  assert.deepEqual(await get(), saved);
  const writePlan = (value, revision, planAction) => PUT(request({ version: 1, memberId, kind: 'plan', value, revision, planAction }));
  const finished = { ...saved.plan, weeks: saved.plan.weeks.map(week => ({ ...week, done: true })) };
  const opened = { ...finished, weeks: finished.weeks.map((week, i) => ({ ...week, done: i < 3 })) };
  const fresh = { ...plan, weeks: plan.weeks.map((week, i) => ({ ...week, done: false,
    tasks: i ? [] : [{ kind: 'review', topic: '복습', minutes: 15, problemId: '1000' }] })) };
  assert.equal((await writePlan(fresh, 2, 'restart')).status, 409);
  assert.equal((await put('plan', finished, 2)).status, 200);
  assert.equal((await writePlan({ ...opened, goal: 18 }, 3, 'undo')).status, 409);
  assert.equal((await writePlan(fresh, 3, 'undo')).status, 409);
  assert.equal((await writePlan(opened, 3, 'undo')).status, 200);
  assert.deepEqual((await get()).plan, opened);
  assert.equal((await put('plan', finished, 4)).status, 200);
  assert.equal((await writePlan(fresh, 3, 'restart')).status, 409);
  for (let i = 0; i < 2; i++) {
    const result = await (await writePlan(fresh, 5, 'restart')).json();
    assert.equal(result.revision, 6);
    assert.deepEqual(result.planHistory, [finished]);
  }
  assert.equal((await put('plan', { ...fresh, history: [] }, 6)).status, 400);
  assert.equal((await put('plan', { ...fresh, goal: 15 }, 6)).status, 200);
  assert.deepEqual((await get()).planHistory, [finished]);
  memberId = '3';
  assert.equal((await get()).planHistory, undefined);
});
