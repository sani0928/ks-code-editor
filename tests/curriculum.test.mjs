import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import pg from 'pg';
import { GET, POST } from '../app/api/curriculum/route.js';
import {
  addDays, assemblePlan, assignCandidates, changeStart, isCurriculum, kstDate, learningSummary,
  preparePlan, readPlanRequest, targetLevels, weekProgress,
} from '../lib/curriculum.js';
import { getAuthConfig } from '../lib/memberAuth.js';
import { saveSolvesGrant } from '../lib/solvesGrant.js';

const now = Date.parse('2026-12-17T15:00:00Z');
const failed = { at: '2026-12-15T03:00:00Z', outcome: 'failed', code: 'private code', actual: 'private output' };
const note = {
  id: 'demo', problemId: '1234', tags: ['BFS'], memo: 'secret memo', dueDate: '2027-01-05',
  attempts: [failed, { ...failed, at: '2026-12-16T03:00:00Z' }],
};
const start = kstDate(now);
const weeks = Array.from({ length: 4 }, (_, i) => ({ start: addDays(start, 7 * i), done: false, tasks: [] }));
const empty = learningSummary({}, now);
const settings = { goal: 11, minutes: 90, weeks, reviews: [], summary: empty };
const initial = preparePlan(settings);

test('weekly progress counts solved problems and successful retries separately and keeps completion manual', () => {
  const week = { start, done: false, tasks: [
    { kind: 'problem', problemId: '1000' }, { kind: 'review', problemId: '1234' },
  ] };
  const pass = { problemId: '1234', kind: 'review', outcome: 'passed', at: new Date(now).toISOString() };
  assert.equal(weekProgress(week, {}, [pass], [], now).unknown, true);
  assert.equal(weekProgress(week, { 1000: false }, [pass], [], now).ready, false);
  assert.equal(weekProgress(week, { 1000: true }, [{ ...pass, kind: 'test' }, { ...pass, at: failed.at }], [], now).count, 1);
  assert.equal(weekProgress(week, { 1000: true }, [pass, pass], [], now).ready, true);
  assert.equal(weekProgress(week, { 1000: true }, [], [{ ...note, attempts: [failed, pass] }], now).count, 2);
  assert.equal(week.done, false);
  assert.equal(weekProgress(weeks[0], {}).ready, true);
});

test('28 KST dates, unique solves, no double counting of retry sources and recovery', () => {
  assert.equal(start, '2026-12-18');
  const solves = [
    { problemId: '1000', at: '2026-11-20T14:59:59Z' },
    { problemId: '1001', at: '2026-11-20T15:00:00Z' },
    { problemId: 1001, at: '2026-12-16T15:00:00Z' },
    { problemId: '1002', at: '2026-12-18T15:00:00Z' },
  ];
  const activities = [{ problemId: '1234', ...failed, kind: 'test' }];
  const single = learningSummary({ activities, solves, reviews: [{ ...note, attempts: [failed] }] }, now);
  assert.deepEqual([...single.solved], ['1001']);
  assert.equal(single.counts.attempted, 1);
  assert.equal(single.counts.repeated, 0);
  const repeat = learningSummary({ activities, reviews: [note] }, now);
  assert.equal(repeat.counts.repeated, 1);
  assert.equal(repeat.counts.reviewFailed, 1);
  activities.push({ problemId: '1234', kind: 'review', at: '2026-12-17T02:00:00Z', outcome: 'passed' });
  const recovered = learningSummary({ activities, reviews: [note] }, now);
  assert.equal(recovered.counts.reviewPassed, 1);
  assert.equal(recovered.counts.reviewFailed, 0);
  assert.equal(recovered.counts.repeated, 0);
  assert.equal(recovered.counts.solved, 0);
});

test('a first plan respects time, limited candidates, empty weeks and due dates', () => {
  assert.deepEqual(initial.request.slots, [3, 3, 3, 3]);
  assert.deepEqual(targetLevels(initial.request, 8), [8, 9, 10, 11]);
  const low = preparePlan({ ...settings, minutes: 14, reviews: [note] });
  assert.deepEqual(low.request.slots, [0, 0, 0, 0]);
  assert.ok(assemblePlan(low).weeks.every(week => !week.tasks.length && week.reason.includes('30분')));
  const due = preparePlan({ ...settings, minutes: 15, reviews: [note], summary: learningSummary({}, now) });
  assert.deepEqual(due.draft.map(week => week.tasks.length), [0, 0, 1, 0]);
  const cards = ['1000', '1001'].map(id => ({ id, level: 8, title: '연습', tags: ['정렬'], tier: 'Silver III' }));
  const groups = assignCandidates(cards, initial.request.slots, [8, 9, 10, 11], [1, 1, 2121, 'x']);
  const plan = assemblePlan(initial, { groups });
  assert.deepEqual(plan.weeks.map(week => week.tasks.length), [1, 1, 0, 0]);
  assert.deepEqual(plan.weeks.flatMap(week => week.tasks.map(t => t.problemId)), ['1001', '1000']);
  assert.match(plan.weeks[2].reason, /후보가 부족/);
  assert.ok(isCurriculum(JSON.parse(JSON.stringify(plan))));
  assert.equal(isCurriculum({ ...plan, version: 2 }), false);
  assert.equal(isCurriculum({ ...plan, weeks: [null, null, null, null] }), false);
});

test('a complete month can be partial for a rolling window, and already passed reviews are not rescheduled', () => {
  const coverage = { from: '2026-12-01', to: start, status: 'complete' };
  const reviewed = { ...note, dueDate: '2026-12-16', attempts: [failed, { ...failed, outcome: 'passed', at: '2026-12-17T10:00:00Z' }] };
  const reviews = [reviewed];
  const summary = learningSummary({ coverage, reviews }, now);
  assert.equal(summary.counts.coverage, 'partial');
  assert.equal(summary.solveFrom, coverage.from);
  const prepared = preparePlan({ ...settings, reviews, summary });
  assert.ok(prepared.draft.every(week => !week.tasks.length));
  const all = learningSummary({ coverage: { ...coverage, from: '2026-11-21' } }, now);
  assert.equal(all.counts.coverage, 'complete');
});

test('rescheduling and replanning keep confirmed history and goal, move repeated reviews first and adjust difficulty', () => {
  const done = { ...weeks[0], done: true, tasks: [{ problemId: '2000' }], topic: '기초', reason: '기존 내용' };
  const shifted = changeStart([done, ...weeks.slice(1)], 1, '2026-12-29');
  assert.equal(shifted[3].start, '2027-01-12');
  const repeated = learningSummary({ reviews: [note] }, now);
  const next = preparePlan({ ...settings, weeks: shifted, reviews: [note], summary: repeated });
  assert.deepEqual(next.request.slots, [2, 2, 2]);
  assert.deepEqual(targetLevels(next.request, 8), [7, 8, 9]);
  assert.deepEqual(next.request.omit, ['2000', '1234']);
  const plan = assemblePlan(next);
  assert.equal(plan.weeks[0], done);
  assert.equal(plan.goal, 11);
  assert.equal(plan.weeks[1].tasks[0].problemId, '1234');
  assert.match(plan.weeks[1].reason, /반복/);
  assert.doesNotMatch(JSON.stringify([next.request, plan]), /private|secret/);
  const solves = ['2001', '2002', '2003'].map(problemId => ({ problemId, at: failed.at }));
  const faster = preparePlan({ ...settings, minutes: 120, summary: learningSummary({ solves }, now) });
  assert.deepEqual(faster.request.slots, [4, 4, 4, 4]);
  assert.deepEqual(targetLevels(faster.request, 8), [9, 10, 11, 11]);
});

test('client cannot inject arbitrary text into model input or request tasks beyond budget', () => {
  const body = initial.request;
  assert.deepEqual(readPlanRequest({ ...body, code: 'private', counts: { ...body.counts, memo: 'private' } }), body);
  for (const overrides of [{ slots: [4] }, { slots: [] }, { minutes: 12 }, { goal: 31 }, { omit: ['private'] },
    { counts: { ...body.counts, reviewFailed: -1 } }, { slots: [0, 0] }]) {
    assert.equal(readPlanRequest({ ...body, ...overrides }), null);
  }
});

test('API authenticates, enforces quota, verifies unsolved details, isolates AI input and accounts for tokens', async t => {
  const origin = 'https://editor.example';
  const variables = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture-id',
    SOLVED_AC_CLIENT_SECRET: 'fixture-secret', SOLVED_AC_REDIRECT_URI: origin + '/api/auth/solved-ac/callback',
    OPENAI_API_KEY: 'fixture-key', OPENAI_CHAT_MODEL: 'gpt-6-luna',
  };
  for (const [key, value] of Object.entries(variables)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  let grant, allowed = false, revoked = false, order = [1, 0];
  const tokens = [], metrics = [];
  let reserved = 0;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('FROM member_sessions')) return { rows: [{ solved_ac_id: '5', handle: 'secret_handle' }] };
    if (sql.includes('FROM learning_documents')) {
      assert.deepEqual(values, ['5']);
      const groups = [['12345','12346','12347'].map(problemId => ({
        problemId, kind: 'problem', topic: '연습', minutes: 30, title: '제목', tier: 'Silver',
      }))];
      return { rows: [{ content: assemblePlan(initial, { groups }) }] };
    }
    if (sql.includes('INSERT INTO solved_ac_solves_grants')) {
      grant = { access_token: values[1], access_valid: true };
      return {};
    }
    if (sql.includes('DELETE FROM solved_ac_solves_grants')) {
      grant = null;
      return {};
    }
    if (sql.includes('member_problem_status')) return { rows: [] };
    if (sql.includes('FROM solved_ac_solves_grants')) return { rows: grant ? [grant] : [] };
    if (sql.includes('INSERT INTO monitoring_events')) return metrics.push(values);
    if (sql.includes('INSERT INTO member_daily_recommendation_token_usage')) return tokens.push(values);
    assert.match(sql, /SET recommendation_count = usage.recommendation_count/);
    reserved++;
    return { rows: [{ allowed, usageDate: start, daily_limit: 1 }] };
  });
  const cards = ['12345', '12346', '12347', '12348', '12349'].map(id => ({
    judgeIds: [{ ojId: 'boj', problemId: id }], titles: [{ language: 'ko', title: 'private title' }],
    tags: [{ key: 'bfs' }], level: 8,
  }));
  const checked = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    switch (endpoint.pathname) {
      case '/api/v4/me/tag-progress': return Response.json({ items: [] });
      case '/api/v4/tags': return Response.json({ tags: [{ key: 'bfs', names: { ko: '너비 우선 탐색' } }] });
      case '/api/v4/users/secret_handle': return Response.json({ id: 5, tier: 8 });
      case '/api/v4/users/secret_handle/activity/feed': return Response.json({ events: [] });
      case '/api/v4/problems':
        if (endpoint.searchParams.get('q').startsWith('id:')) return Response.json({ problems: [] });
        assert.match(endpoint.searchParams.get('q'), /-@secret_handle/);
        return Response.json({ problems: cards });
      default: {
        const id = endpoint.pathname.split('/').at(-1);
        checked.push(id);
        assert.equal(options.headers.Authorization, 'Bearer private-access');
        if (revoked) return new Response(null, { status: 403 });
        if (id === '12347') return new Response(null, { status: 503 });
        const card = cards.find(item => item.judgeIds[0].problemId === id);
        return Response.json({ ...card, userStatus: id === '12346' ? 'solved' : null });
      }
    }
  });
  const model = t.mock.method(ChatOpenAI.prototype, 'invoke', async messages => {
    assert.doesNotMatch(JSON.stringify(messages), /secret|private|1234\d|memo|attempts/);
    assert.equal(JSON.parse(messages[1].content).candidates.length, 2);
    return { content: JSON.stringify({ order }), usage_metadata: { input_tokens: 12, output_tokens: 3, input_token_details: { cache_read: 2 } } };
  });
  const body = { ...initial.request, memberId: '5', omit: ['12349'], memo: 'secret', counts: { ...empty.counts, code: 'private' } };
  const cookie = '__Host-ksc-session=' + 'a'.repeat(43);
  const ask = (data = body, headers = { origin, cookie }) => POST(new Request(origin + '/api/curriculum', {
    method: 'POST', headers, body: JSON.stringify(data),
  }));
  assert.equal((await ask(body, { origin: 'https://other.example', cookie })).status, 403);
  assert.equal((await ask(body, { origin })).status, 401);
  assert.equal((await ask({})).status, 400);
  assert.equal((await ask({ ...body, memberId: '6' })).status, 403);
  assert.equal((await ask({ ...body, extra: 'x'.repeat(10000) })).status, 413);
  assert.equal((await ask()).status, 403);
  assert.equal(reserved, 0);
  await saveSolvesGrant('5', getAuthConfig(), { access_token: 'private-access', scope: 'solves', expires_in: 3600 });
  const progress = await GET(new Request(origin + '/api/curriculum', { headers: { cookie } }));
  assert.deepEqual(await progress.json(), { memberId: '5', statuses: { 12345: false, 12346: true } });
  assert.equal(reserved, 0);
  checked.length = 0;
  assert.equal((await ask()).status, 429);
  assert.equal(model.mock.callCount(), 0);
  allowed = true;
  const result = await (await ask()).json();
  assert.deepEqual(result.groups.flat().map(task => task.problemId), ['12348', '12345']);
  assert.match(result.notice, /확인/);
  assert.ok(!checked.includes('12349'));
  assert.deepEqual(metrics[0].slice(8), [12, 2, 3]);
  assert.equal(metrics[0][2], 'success');
  assert.deepEqual(tokens[0], ['5', start, 'gpt-6-luna', 12, 2, 3]);
  order = [99999];
  const fallback = await (await ask()).json();
  assert.match(fallback.notice, /AI 순서/);
  assert.deepEqual(fallback.groups.flat().map(task => task.problemId), ['12345', '12348']);
  assert.equal(metrics.at(-1)[2], 'failed');
  const none = await (await ask({ ...body, omit: cards.map(card => card.judgeIds[0].problemId) })).json();
  assert.deepEqual(none.groups.flat(), []);
  revoked = true;
  assert.equal((await (await ask()).json()).code, 'SOLVES_REQUIRED');
  assert.equal(grant, null);
  assert.equal(model.mock.callCount(), 2);
  assert.equal(tokens.length, 2);
  assert.equal(reserved, 5);
});
