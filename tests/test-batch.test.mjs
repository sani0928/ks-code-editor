import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluationInput } from '../lib/codeEvaluation.js';
import { selectChatExecution } from '../lib/chatHints.js';
import { compareExample, matchExampleIndex } from '../lib/exampleComparison.js';
import { batchView, judgeCase, recordSingle, runBatch } from '../lib/testBatch.js';
import { addTestCase, customCase, problemCases, removeTestCase } from '../lib/testCases.js';
import { captureWorkspace, normalizeWorkspace, parseWorkspaceBackup, switchSolution } from '../lib/workspaceSnapshot.js';
import { describeChanges, readGuest, saveGuest } from '../lib/workspaceRecovery.js';
import { disposePythonWorker, runSnapshot } from '../lib/codeRunner.js';

const problem = {
  problemId: '1000', title: '합', filename: '1000.html', previewHtml: '',
  sampleInputs: ['', '1 2', '1 2'], sampleOutputs: ['', '3', '4'],
};
const target = { filename: 'main.py', code: 'print(3)', language: 'python', problemId: '1000', revision: 1 };
const user = { id: 'u', source: 'user', input: '가\r\n', expected: '', verified: true };
const ai = { id: 'a', source: 'ai', input: '', expected: '3', verified: false };
const success = stdout => ({ status: 'success', stdout });
const run = (cases, execute, source = target) => runBatch(source, cases, new AbortController().signal, execute, () => {});

test('zero and missing outputs, duplicate sample inputs, and user then AI order', async () => {
  assert.deepEqual(problemCases(null, {}), []);
  assert.deepEqual(problemCases({ problemId: 1, sampleInputs: [] }, {}), []);
  let count = 0;
  await run([], () => count++);
  assert.equal(count, 0);
  const [only] = problemCases({ problemId: 1, sampleInputs: [''] }, {});
  assert.equal(only.expected, null);
  assert.equal(judgeCase(only, success('')).status, 'unverified');
  const cases = problemCases(problem, { 1000: [ai, user] });
  assert.equal(new Set(cases.map(c => c.id)).size, 5);
  assert.deepEqual(cases.map(c => c.source), ['example', 'example', 'example', 'user', 'ai']);
  const records = await run(cases, ({ inputText }) => success(inputText === '1 2' ? '3' : ''));
  const view = batchView(cases, records, target);
  assert.deepEqual(view.results.map(r => r.status), ['passed', 'passed', 'failed', 'passed', 'unverified']);
  assert.deepEqual(view.failed, [cases[2]]);
  assert.equal(view.execution.run.inputText, '');
  assert.equal(view.execution.run.code, target.code);
});

test('single results replace only their selected ID and contribute once to retry, evaluation and chat', async () => {
  const cases = problemCases(problem, {});
  const item = cases[matchExampleIndex(problem, '1 2', 2)];
  assert.equal(item.id, 'example:1000:3');
  assert.equal(matchExampleIndex(problem, '1 2', null), -1);
  assert.equal(matchExampleIndex(problem, '1 2', 0), -1);
  assert.equal(matchExampleIndex(problem, '\r\n'), 0);
  assert.equal(compareExample({ ...problem, sampleOutputs: ['', '3'] }, '1 2', '3'), null);
  const output = (status, stdout) => ({
    caseId: item.id, status, stdout, run: { ...target, status, inputText: item.input, sample: 2 },
  });
  const pass = output('success', '4');
  const first = recordSingle(new Map(), item, pass);
  assert.equal(batchView(cases, first, target).results[0].status, 'passed');
  assert.equal(recordSingle(first, item, output('cancelled')), first);
  assert.equal(recordSingle(first, cases[1], pass), first);
  const mismatch = recordSingle(first, item, output('success', '3'));
  assert.deepEqual(batchView(cases, mismatch, target).failed, [item]);
  const error = output('runtime_error', '');
  const failed = recordSingle(mismatch, item, error);
  const view = batchView(cases, failed, target);
  assert.equal(view.results.length, 1);
  assert.equal(view.results[0].status, 'error');
  assert.deepEqual(view.failed, [item]);
  const request = evaluationInput(error.run, problem, error, view.batchResults, cases.length);
  assert.deepEqual(request.batch.map(row => row.id), [item.id]);
  assert.equal(request.missingRuns, 2);
  const chat = selectChatExecution(target, error, view.execution, view.batchResults);
  assert.equal(chat.expected, '4');
  assert.deepEqual(chat.tests, []);
  assert.equal(batchView(cases, failed, { ...target, revision: 2 }).batchResults.length, 0);
  assert.deepEqual(batchView(cases, failed, { ...target, problemId: '1001' }).results, []);
  const retried = await run(view.failed, () => success('4'));
  assert.deepEqual(batchView(cases, new Map([...failed, ...retried]), target).failed, []);
  const all = await run(cases, () => success('3'));
  const replaced = batchView(cases, recordSingle(all, item, pass), target);
  assert.deepEqual(replaced.results.map(row => row.status), ['failed', 'passed', 'passed']);
  assert.equal(selectChatExecution(target, null, replaced.execution, replaced.batchResults).tests.length, 2);
});

test('only one terminal newline is optional, and the first differing line is one-based', () => {
  for (const [actual, expected, first] of [
    ['', '', null], ['\n', '', null], ['a\rb\r\n', 'a\nb', null],
    ['a\n\n', 'a\n', 2], ['a\nb', 'a\nb ', 2], ['a\nb\nc', 'a\nb', 3], [' 1', '1', 1],
  ]) {
    const result = judgeCase({ ...user, expected }, success(actual));
    assert.equal(result.status, first === null ? 'passed' : 'failed');
    assert.equal(result.firstDiffLine, first);
    assert.equal(result.actual, actual);
  }
  assert.equal(judgeCase(ai, success('3')).status, 'unverified');
  assert.equal(judgeCase({ ...ai, verified: true, expected: null }, success('')).status, 'unverified');
  assert.equal(judgeCase(ai, { status: 'timeout', message: '시간 초과' }).error, '시간 초과');
});

test('execution freezes all inputs, runs serially and recovers from individual errors', async () => {
  const source = { ...target };
  const cases = problemCases(problem, {});
  const seen = [];
  const changes = [];
  let active = 0;
  const records = await runBatch(source, cases, new AbortController().signal, async snapshot => {
    active++;
    seen.push([snapshot.code, snapshot.problemId, snapshot.inputText, active]);
    source.code = 'changed';
    source.problemId = '1001';
    cases[1].input = 'edited';
    cases.splice(2);
    await Promise.resolve();
    active--;
    if (seen.length === 1) throw new Error();
    return seen.length === 2 ? { status: 'compile_error', compilerOutput: '문법 오류' } : success('4');
  }, next => changes.push([...next.values()].map(entry => entry.result.status)));
  assert.deepEqual(seen, ['', '1 2', '1 2'].map(input => [target.code, target.problemId, input, 1]));
  assert.deepEqual(changes[0], ['running', 'pending', 'pending']);
  assert.deepEqual(changes.at(-1), ['error', 'error', 'passed']);
  const view = batchView(problemCases(problem, {}), records, target);
  assert.equal(view.failed.length, 2);
  assert.equal(view.results[1].error, '문법 오류');
  assert.equal(view.results[1].output.compilerOutput, '문법 오류');
  assert.ok(view.batchResults.every(row => !('output' in row)));
  assert.deepEqual(view.batchResults.map(row => row.id), ['example:1000:2', 'example:1000:3']);
  assert.equal(view.execution.run.status, 'compile_error');
});

test('cancel keeps completed results, retires pending cases and ignores a late response after restart', async () => {
  const controller = new AbortController();
  const cases = problemCases(problem, {});
  const late = Promise.withResolvers();
  const started = Promise.withResolvers();
  let visible;
  const show = records => { visible = records; };
  let attempts = 0;
  const first = runBatch(target, cases, controller.signal, () => {
    if (++attempts === 1) return success('');
    started.resolve();
    return late.promise;
  }, show);
  await started.promise;
  controller.abort();
  const view = batchView(cases, visible, target);
  assert.deepEqual(view.results.map(r => r.status), ['passed', 'cancelled', 'cancelled']);
  assert.equal(view.batchResults.length, 1);
  await runBatch(target, cases, new AbortController().signal, () => success('new'), show);
  late.resolve(success('late'));
  await first;
  assert.equal(attempts, 2);
  assert.deepEqual(batchView(cases, visible, target).results.map(r => r.actual), ['new', 'new', 'new']);
});

test('retry only mismatches and errors, stale passes and changed cases never enter evaluation', async () => {
  const cases = problemCases(problem, {});
  const records = await run(cases, ({ inputText }) => success(inputText ? '3' : ''));
  for (const edit of [{ filename: 'other.py' }, { revision: 2 }, { code: 'edited' }, { language: 'cpp' }]) {
    const view = batchView(cases, records, { ...target, ...edit });
    assert.equal(view.batchResults.length, 0);
    assert.equal(view.execution, null);
    assert.ok(view.results.every(r => r.stale));
  }
  assert.deepEqual(batchView(cases, records, { ...target, problemId: '1001' }).results, []);
  assert.deepEqual(batchView([{ ...cases[0], expected: 'changed' }], records, target).results, []);
  const edited = { ...target, code: 'print(4)', revision: 2 };
  const { failed } = batchView(cases, records, edited);
  const retried = await run(failed, () => success('4'), edited);
  const view = batchView(cases, new Map([...records, ...retried]), edited);
  assert.deepEqual(view.results.map(r => [r.status, r.stale]), [['passed', true], ['passed', true], ['passed', false]]);
  assert.deepEqual(view.batchResults.map(r => r.id), [cases[2].id]);
  assert.equal(view.execution.run.code, edited.code);
});

test('workspace and guest reload preserve per-problem tests, exclude results and leave input.txt intact', async t => {
  const storage = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
  } });
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage);
  const files = Object.freeze({ 'main.py': target.code, 'input.txt': '보존\r\n ' });
  const original = normalizeWorkspace({ files, problem });
  const saved = { 1000: [user, { ...ai, actual: 'outdated', status: 'passed' }], 1001: [{ ...user, input: 'B' }] };
  const first = captureWorkspace({ ...original, testCases: saved });
  assert.equal(describeChanges(original, first), '테스트 케이스');
  const b = normalizeWorkspace({ ...first, problem: { ...problem, problemId: '1001' }, solutions: switchSolution(first, '1001').solutions });
  assert.equal(problemCases(b.problem, b.testCases).at(-1).input, 'B');
  const back = switchSolution(b, '1000');
  const a = normalizeWorkspace({ ...b, problem, files: back.restored, solutions: back.solutions });
  await saveGuest(0, a);
  const reload = parseWorkspaceBackup(JSON.stringify(readGuest().snapshot)).snapshot;
  assert.deepEqual(reload.testCases[1000], [user, ai]);
  assert.deepEqual(reload.testCases[1001], saved[1001]);
  const cases = problemCases(reload.problem, reload.testCases);
  await run(cases, ({ inputText }) => success(inputText));
  assert.equal(reload.files['input.txt'], files['input.txt']);
  assert.deepEqual(cases, problemCases(first.problem, first.testCases));
  assert.deepEqual(batchView(cases, new Map(), target).results, []);
});

test('legacy workspaces, invalid test data, repeated AI IDs and deletion', () => {
  assert.ok(normalizeWorkspace({ files: {} }));
  for (const testCases of [null, [], { x: [] }, { 1: [user, user] }, { 1: [{ ...user, source: 'example' }] },
    { 1: [{ ...user, input: 1 }] }, { 1: [{ ...user, id: 'example:1:1' }] }, { 1: [{ ...ai, verified: 'yes' }] }]) {
    assert.equal(normalizeWorkspace({ files: {}, testCases }), null);
  }
  assert.equal(customCase({ ...user, expected: null }).verified, false);
  const saved = addTestCase({}, '1000', ai);
  const other = { ...ai, expected: 'different' };
  const next = addTestCase(saved, '1000', other);
  assert.equal(addTestCase(next, '1000', other), next);
  assert.notEqual(next[1000][0].id, next[1000][1].id);
  assert.deepEqual(removeTestCase(next, '1000', next[1000][1].id), saved);
  assert.deepEqual(removeTestCase(saved, '1000', ai.id), {});
});

test('remote adapter sends one request per input with the original language and code', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, JSON.parse(options.body)]);
    return Response.json(success(''));
  });
  const source = { ...target, language: 'javascript', filename: 'main.js', code: 'console.log()' };
  const cases = [user, ai];
  await run(cases, runSnapshot, source);
  assert.deepEqual(requests, cases.map(item => ['/api/execute-code', {
    language: source.language, code: source.code, inputText: item.input,
  }]));
});

test('Python adapter reuses the worker for the next input, stops it on abort and starts fresh', async t => {
  const old = globalThis.Worker;
  const workers = [];
  const messages = [];
  const phases = [];
  const blocked = Promise.withResolvers();
  globalThis.Worker = class extends EventTarget {
    constructor() { super(); workers.push(this); }
    terminate() { this.stopped = true; }
    postMessage({ code, inputText }) {
      messages.push([code, inputText]);
      this.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' } }));
      if (messages.length === 2) return blocked.resolve();
      this.dispatchEvent(new MessageEvent('message', { data: { type: 'result', result: success('') } }));
    }
  };
  t.after(() => {
    disposePythonWorker();
    if (old === undefined) delete globalThis.Worker;
    else globalThis.Worker = old;
  });
  const tracking = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const controller = new AbortController();
  const queue = problemCases(problem, {});
  const execute = (snapshot, signal) => runSnapshot(snapshot, signal, phase => phases.push(phase));
  const pending = runBatch(target, queue, controller.signal, execute, () => {});
  await blocked.promise;
  controller.abort();
  const first = await pending;
  assert.equal(workers.length, 1);
  assert.equal(workers[0].stopped, true);
  assert.deepEqual(batchView(queue, first, target).results.map(r => r.status), ['passed', 'cancelled', 'cancelled']);
  await run([user], execute);
  assert.equal(workers.length, 2);
  const requests = tracking.mock.calls.map(call => call.arguments);
  assert.equal(requests.filter(([url]) => url === '/api/usage/execution').length, 3);
  assert.deepEqual(requests.filter(([url]) => url === '/api/monitoring/python')
    .map(([, options]) => JSON.parse(options.body).outcome), ['success', 'cancelled', 'success']);
  assert.equal(requests.length, 6);
  assert.deepEqual(messages, ['', '1 2', user.input].map(input => [target.code, input]));
  assert.deepEqual(phases, Array(3).fill(['preparing', 'running']).flat());
});
