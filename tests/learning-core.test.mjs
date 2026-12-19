import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useCodeExecution } from '../hooks/useCodeExecution.js';
import { useTestCases } from '../hooks/useTestCases.js';
import { makeActivity, normalizeLearningWrite, retryResult, testOutcome } from '../lib/learning.js';
import { requestLearning, withActivity, withDocument } from '../lib/learningClient.js';
import { readSolves } from '../lib/learningSolves.js';
import { normalizeWorkspace } from '../lib/workspaceSnapshot.js';

const problem = { problemId: '1000', title: '합', tags: ['수학', '수학'], sampleInputs: ['1 2', '2 2'], sampleOutputs: ['3', '4'] };
const target = { problemId: '1000', filename: 'a.js', language: 'javascript', code: 'private', revision: 1 };

test('single, batch and counterexample record one completed action each without retaining code or stdin', async t => {
  let runner, tests;
  const history = [];
  const log = (problem, outcome) => {
    const entry = makeActivity(problem, outcome);
    if (entry) history.push(entry);
  };
  function Probe() {
    runner = useCodeExecution(target, problem, '', log);
    tests = useTestCases({}, problem, target, runner, '', log);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  let status = 'success';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status, stdout: '3' }));
  await runner.runSingle('1 2', 0);
  await runner.runSingle('9 4');
  await tests.runAll();
  await tests.runCounterexample({ source: 'ai', input: '2 3', expected: null, verified: false, id: 'counter' });
  status = 'service_error';
  await runner.runSingle('1 2', 0);
  await tests.runAll();
  assert.deepEqual(history.map(item => item.outcome), ['passed', 'unverified', 'failed', 'unverified']);
  assert.equal(testOutcome(new Map([['1', { result: { status: 'cancelled' } }]])), null);
  assert.equal(makeActivity(null, 'passed'), null);
  for (const entry of history) {
    assert.deepEqual(Object.keys(entry).sort(), ['at', 'id', 'kind', 'outcome', 'problemId', 'tags']);
    assert.deepEqual(entry.tags, ['수학']);
  }
  const raw = { ...history[0], input: '9 4', code: 'private' };
  assert.deepEqual(normalizeLearningWrite({ kind: 'activity', version: 1, value: raw }).value, history[0]);
});

test('retry uses the original expected output, retains the first failure, and never promotes an unknown expected value', () => {
  const first = Object.freeze({ id: 'a', fileName: 'a.js', language: 'javascript', code: 'old',
    input: '1 2', expected: '3', actual: '-1', feedback: 'old', outcome: 'failed', at: '2026-01-31T15:00:00Z' });
  const passed = retryResult(first, 'new', { status: 'success', stdout: '3\r\n' });
  assert.equal(passed.outcome, 'passed');
  assert.notEqual(first.id, passed.id);
  assert.equal(first.actual, '-1');
  assert.equal(passed.expected, first.expected);
  assert.equal(passed.input, first.input);
  assert.equal(retryResult({ ...first, expected: null }, 'new', { status: 'success', stdout: '3' }).outcome, 'unverified');
  const write = { kind: 'review', revision: 1, version: 1, value: {
    ...problem, id: 'r', memo: '기록', dueDate: '2026-02-28', attempts: [first, passed],
  } };
  assert.deepEqual(normalizeLearningWrite(write).value.attempts, [first, passed]);
  assert.equal(normalizeLearningWrite({ ...write, value: { ...write.value, attempts: [first, first] } }), null);
  assert.equal(normalizeLearningWrite({ ...write, value: { ...write.value, dueDate: '2026-02-29' } }), null);
  assert.equal(normalizeLearningWrite({ ...write, revision: undefined }), null);
  const record = { ...problem, filename: 'a.html', previewHtml: '' };
  assert.deepEqual(normalizeWorkspace({ files: {}, problem: record }).problem.tags, record.tags);
  assert.equal(normalizeWorkspace({ files: {}, problem: { ...record, tags: undefined } }).problem.tags, undefined);
});

test('client refuses another account and keeps independent document revisions while retrying events', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ memberId: '2', version: 1 }));
  await assert.rejects(requestLearning('1'), { status: 403 });
  const event = makeActivity(problem, 'failed', 'review');
  const current = withActivity({ revisions: {}, reviews: [], activities: [] }, event);
  assert.equal(withActivity(current, event), current);
  const saved = withDocument(current, { kind: 'plan' }, { revision: 4, value: { weeks: [] } });
  const next = withDocument(saved, { kind: 'review' }, { revision: 2, value: problem });
  assert.deepEqual(next.revisions, { plan: 4, 1000: 2 });
  assert.deepEqual(next.plan, saved.plan);
  assert.deepEqual(next.activities, [event]);
});

test('solved.ac uses KST month, authenticated handle, occurredAt, revocations, pagination and matching BOJ tags', async t => {
  process.env.SOLVED_AC_CLIENT_ID = 'fixture';
  process.env.SOLVED_AC_CLIENT_SECRET = 'fixture';
  const member = { solved_ac_id: '5', handle: 'test' };
  const now = Date.parse('2026-02-01T01:00:00Z');
  const fetch = () => readSolves(member, new AbortController().signal, now);
  const problem = id => ({ judgeIds: [{ ojId: 'boj', problemId: String(id) }], tags: [{ key: 'math' }] });
  const event = (id, occurredAt = '2026-01-31T15:00:00Z') => ({ type: 'solved', occurredAt, problem: problem(id) });
  let mode = 'ok';
  const urls = [];
  t.mock.method(globalThis, 'fetch', async raw => {
    const url = new URL(raw);
    urls.push(url);
    if (url.pathname.endsWith('/users/test')) return Response.json({ id: mode === 'changed' ? 6 : 5, handle: 'test' });
    if (url.pathname.endsWith('/tags')) return Response.json({ tags: [{ key: 'math', names: { ko: '수학' } }] });
    if (url.pathname.endsWith('/problems')) {
      if (mode === 'many') {
        const ids = url.searchParams.get('q').split(' | ').map(term => term.slice(3));
        return ids.length > 8 ? new Response(null, { status: 401 }) : Response.json({ problems: ids.map(problem) });
      }
      return Response.json({ problems: [problem(1000), problem(1001)] });
    }
    if (mode === 'many') return Response.json({ events: Array.from({ length: 9 }, (_, i) => event(1000 + i)), nextCursor: null });
    if (mode === 'offline') return new Response(null, { status: 503 });
    if (mode === 'empty') return Response.json({ events: [], nextCursor: null });
    if (url.searchParams.has('before')) {
      if (mode === 'broken') return new Response(null, { status: 502 });
      return Response.json({ nextCursor: null, events: [event(1000), event(1001), event(1002, '2026-01-31T14:59:59Z')] });
    }
    const events = [event(1000), { ...event(1001), type: 'unsolved' }];
    if (mode === 'invalid') events.push(event(1003, null));
    return Response.json({ events, nextCursor: 'next' });
  });
  const data = await fetch();
  assert.deepEqual(data.coverage, { status: 'complete', from: '2026-02-01', to: '2026-02-01' });
  assert.equal(urls[1].searchParams.get('from'), data.coverage.from);
  assert.equal(urls[2].searchParams.get('before'), 'next');
  assert.deepEqual(data.solves, [{ problemId: '1000', at: '2026-01-31T15:00:00.000Z', tags: ['수학'] }]);
  mode = 'many';
  const many = await fetch();
  assert.equal(many.coverage.status, 'complete');
  assert.equal(many.solves.filter(solve => solve.tags.includes('수학')).length, 9);
  for (mode of ['invalid', 'broken']) {
    const partial = await fetch();
    assert.equal(partial.coverage.status, 'partial');
    assert.deepEqual(partial.solves, data.solves);
  }
  mode = 'empty';
  assert.deepEqual(await fetch(), { coverage: data.coverage, solves: [] });
  for (mode of ['changed', 'offline']) assert.equal((await fetch()).coverage.status, 'unavailable');
});
