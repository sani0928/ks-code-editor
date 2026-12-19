import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canEvaluateRun, counterexampleCase, evaluationInput, evaluationKey, evaluationTotals, isCodeEvaluationResult, parseEvaluationInput, scoreEvaluation,
} from '../lib/codeEvaluation.js';
import { batchView, runBatch } from '../lib/testBatch.js';
import { addTestCase, problemCases, removeTestCase } from '../lib/testCases.js';
import { phase2EvaluationCases as cases, phase2EvaluationProblem as problem } from './fixtures/phase2-evaluation.mjs';

const target = { problemId: problem.problemId, filename: 'sum.py', language: 'python', code: 'print(3)', revision: 1 };
const success = stdout => ({ status: 'success', stdout });
const review = { logic: 45, efficiency: 20, clarity: 10 };
const run = (source, queue, execute) => runBatch(source, queue, new AbortController().signal, execute, () => {});
const inputFor = (view, result = view.execution) =>
  evaluationInput(result.run, problem, result, view.batchResults, cases.length);

test('remote outage allows code analysis without introducing false test evidence or deductions', async () => {
  for (const language of ['c', 'cpp', 'java', 'javascript']) {
    const source = { ...target, language, filename: 'main.' + language };
    const records = await run(source, cases, () => ({ status: 'service_error', message: 'provider error' }));
    const view = batchView(cases, records, source);
    assert.equal(view.execution, null);
    assert.equal(canEvaluateRun(view.evaluation.run, source), true);
    assert.equal(batchView(cases, records, { ...source, revision: 2 }).evaluation, null);
    const input = parseEvaluationInput(inputFor(view, view.evaluation));
    assert.deepEqual(input.batch, []);
    assert.equal(input.execution.status, 'unavailable');
    assert.equal(input.execution.message, '');
    const result = scoreEvaluation(input, review);
    assert.equal(result.score, 75);
    assert.equal(result.points.execution, null);
    assert.deepEqual(result.deductions, []);
    assert.ok(isCodeEvaluationResult(result));
    assert.ok(isCodeEvaluationResult(scoreEvaluation(input, { ...review, logic: 20 })));
    assert.equal(parseEvaluationInput({ ...input, execution: { ...input.execution, stdout: '3' } }), null);
    const cancelled = await run(source, cases, () => ({ status: 'cancelled' }));
    assert.equal(batchView(cases, cancelled, source).evaluation, null);
  }
});

test('retry after editing uses only the new run and discloses the excluded cases in the request and cache', async () => {
  const records = await run(target, cases, () => success('3'));
  const first = batchView(cases, records, target);
  const input = inputFor(first);
  assert.equal(input.missingRuns, 0);
  assert.equal(scoreEvaluation(parseEvaluationInput(input), review).evidence, 'mismatch');
  const key = await evaluationKey(input, first.execution.run, first.execution);
  assert.equal(await evaluationKey(input, { ...first.execution.run, revision: 2 }, first.execution), key);
  assert.notEqual(await evaluationKey(input, { ...first.execution.run, filename: 'other.py' }, first.execution), key);
  for (const change of [{ filename: 'other.py' }, { revision: 2 }, { language: 'java' }, { problemId: '1' }, { code: 'pass' }]) {
    const changed = { ...target, ...change };
    assert.equal(canEvaluateRun(first.execution.run, changed), false);
    assert.deepEqual(batchView(cases, records, changed).batchResults, []);
  }
  const fixed = { ...target, code: 'print(sum(map(int, input().split())))', revision: 2 };
  const retry = await run(fixed, batchView(cases, records, fixed).failed, ({ inputText }) =>
    success(String(inputText.trim().split(' ').reduce((n, x) => n + Number(x), 0))));
  const view = batchView(cases, new Map([...records, ...retry]), fixed);
  const partial = inputFor(view);
  assert.equal(partial.code, fixed.code);
  assert.equal(partial.missingRuns, 1);
  assert.deepEqual(parseEvaluationInput(partial).missing, ['execution']);
  assert.deepEqual(partial.batch.map(row => row.id), cases.slice(1).map(c => c.id));
  assert.equal(evaluationTotals(partial.batch).extra.passed, 2);
  const complete = evaluationInput(view.execution.run, problem, view.execution, view.batchResults, 2);
  assert.notEqual(await evaluationKey(partial, view.execution.run, view.execution),
    await evaluationKey(complete, view.execution.run, view.execution));
});

test('a newer direct failure is not masked by batch passes, service errors are retried without grading the code', async () => {
  const view = batchView(cases, await run(target, cases, ({ inputText }) =>
    inputText === cases[0].input ? success('3') : { status: 'service_error', message: 'network' }), target);
  assert.equal(view.failed.length, 2);
  assert.equal(view.batchResults.length, 1);
  assert.equal(inputFor(view).missingRuns, 2);
  assert.equal(scoreEvaluation(parseEvaluationInput(inputFor(view)), review).points.execution, 25);
  for (const inputText of [cases[0].input, '0 0']) {
    const direct = { status: 'runtime_error', run: { ...target, inputText, status: 'runtime_error' }, stderr: 'IndexError' };
    const parsed = parseEvaluationInput(inputFor(view, direct));
    assert.equal(parsed.batch.length, 2);
    assert.equal(parsed.batch[0].status, 'passed');
    assert.equal(parsed.batch[1].source, 'single');
    assert.equal(parsed.batch.at(-1).error, 'IndexError');
    assert.equal(scoreEvaluation(parsed, review).points.execution, 0);
  }
  assert.equal(view.batchResults[0].status, 'passed');
});

test('manual execution never replaces duplicate-input evidence or counts an identical rerun twice', async () => {
  const duplicates = [cases[0], { ...cases[0], id: 'other', source: 'user' }];
  const records = await run(target, duplicates, () => success('3\n'));
  const view = batchView(duplicates, records, target);
  const direct = stdout => inputFor(view, {
    ...success(stdout), run: { ...target, inputText: cases[0].input, status: 'success' },
    comparison: { number: 1, expected: '3\n' },
  });
  assert.equal(direct('3\n').batch.length, 2);
  assert.deepEqual(direct('4\n').batch.map(row => row.status), ['passed', 'passed', 'failed']);
  assert.equal(direct('4\n').batch.at(-1).actual, '4\n');
});

test('confirmed counterexamples lose verification when the independent reference disappears', async () => {
  const reference = { ...cases[1], input: 'x', expected: '' };
  const proposal = { input: 'x', expected: '' };
  const { test: suggestion } = counterexampleCase(proposal, problem, [reference], 'ai:test');
  assert.equal(suggestion.verified, true);
  const saved = addTestCase({ [target.problemId]: [reference] }, target.problemId, suggestion);
  const all = problemCases(problem, saved);
  const records = await run(target, [suggestion], () => success(''));
  assert.equal(batchView(all, records, target).batchResults[0].status, 'passed');
  const updated = problemCases(problem, removeTestCase(saved, target.problemId, reference.id));
  assert.equal(updated.at(-1).verified, false);
  assert.deepEqual(batchView(updated, records, target).batchResults, []);
  const retried = await run(target, updated.slice(-1), () => success(''));
  const view = batchView(updated, retried, target);
  const parsed = parseEvaluationInput(inputFor(view));
  assert.equal(parsed.batch[0].status, 'unverified');
  assert.ok(parsed.missing.includes('expected'));
  assert.deepEqual(evaluationTotals(parsed.batch).extra, { total: 0, passed: 0 });
  assert.equal(scoreEvaluation(parsed, review).points.execution, 15);
});
