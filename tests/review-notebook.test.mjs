import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { appendReviewAttempt, batchEvidence, directEvidence, reviewAttempt, reviewDay } from '../lib/reviewNotebook.js';
import { phase2EvaluationProblem, phase2EvaluationFixtures } from './fixtures/phase2-evaluation.mjs';

const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith('/ReviewNotebook.module.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
    if (!url.endsWith('/ReviewNotebook.js')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: ReviewNotebook } = await import('../components/learning/ReviewNotebook.js');
hooks.deregister();

const problem = { ...phase2EvaluationProblem, tags: ['수학', '구현'] };
const run = { problemId: problem.problemId, filename: 'sum.py', language: 'python', code: 'print(0)', inputText: '1 2\n' };
const execution = { run, status: 'success', stdout: '0\n' };
const first = reviewAttempt(problem, run, directEvidence(problem, execution));
const note = { ...appendReviewAttempt(null, first), memo: '초기값 처리 확인', dueDate: '2026-12-21' };
const retry = reviewAttempt(problem, { ...run, code: 'print(3)' }, directEvidence(problem, { ...execution, stdout: '3\n' }));

function render(props) {
  return load(renderToStaticMarkup(createElement(ReviewNotebook, {
    member: { id: 'user' }, onRetry() {}, onOpenProblem() {}, ...props,
  })));
}

test('direct evidence keeps original bytes, code and verified expected output even for errors', () => {
  assert.equal(first.outcome, 'failed');
  assert.equal(first.input, '1 2\n');
  assert.equal(first.expected, '3\n');
  assert.equal(first.actual, '0\n');
  assert.equal(first.fileName, 'sum.py');
  assert.deepEqual(first.tags, problem.tags);
  const row = directEvidence(problem, { run, status: 'runtime_error', stderr: 'IndexError' });
  const attempt = reviewAttempt(problem, run, row, { score: 55, improvement: '범위 확인', deductions: [{ reason: '빈 배열' }] });
  assert.equal(attempt.expected, '3\n');
  assert.equal(attempt.outcome, 'failed');
  assert.match(attempt.feedback, /IndexError[\s\S]*55점[\s\S]*범위 확인[\s\S]*빈 배열/);
  const long = 'x'.repeat(18000);
  const custom = directEvidence(problem, { ...execution, run: { ...run, inputText: long }, stdout: long });
  assert.equal(custom.expected, null);
  assert.equal(custom.status, 'unverified');
  assert.equal(custom.actual, long);
  assert.equal(custom.input, long);
});

test('wrong problem, provider errors, cancellation, stale and pending tests cannot become evidence', () => {
  for (const status of ['service_error', 'cancelled', 'running']) {
    assert.equal(directEvidence(problem, { ...execution, status }), null);
  }
  assert.equal(directEvidence({ ...problem, problemId: '2' }, execution), null);
  assert.equal(directEvidence(problem, { ...execution, fromBatch: true }), null);
  const row = phase2EvaluationFixtures[0].batchResults[0];
  assert.deepEqual(batchEvidence(problem, execution, [{ ...row, stale: true }, { ...row, status: 'pending' }]), []);
  assert.deepEqual(batchEvidence(problem, null, [row]), []);
});

test('an AI suggestion cannot turn into verified evidence, while an empty reference is valid', () => {
  const [ai, empty] = batchEvidence(problem, execution, [
    { source: 'ai', id: 'ai', input: '', actual: '', expected: '', status: 'passed', verified: false },
    { source: 'user', id: 'user', input: '', actual: '', expected: '', status: 'failed', verified: true },
  ]);
  const unknown = reviewAttempt(problem, run, ai);
  assert.equal(unknown.expected, null);
  assert.equal(unknown.outcome, 'unverified');
  const verified = reviewAttempt(problem, run, empty);
  assert.equal(verified.expected, '');
  assert.equal(verified.outcome, 'passed');
});

test('retry appends once and preserves the original record, memo and date across serialization', () => {
  const saved = appendReviewAttempt(note, retry);
  assert.equal(note.attempts.length, 1);
  assert.equal(saved.attempts.length, 2);
  assert.equal(saved.attempts[0].code, 'print(0)');
  assert.equal(saved.attempts[1].code, 'print(3)');
  assert.equal(saved.attempts[1].outcome, 'passed');
  assert.equal(saved.attempts[1].expected, first.expected);
  assert.equal(saved.dueDate, note.dueDate);
  assert.equal(saved.memo, note.memo);
  assert.equal(appendReviewAttempt(saved, retry), saved);
  assert.equal(appendReviewAttempt(saved, { ...first, problemId: '2' }), saved);
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved);
  assert.equal(reviewDay(3, Date.parse('2026-12-31T15:00:00Z')), '2027-01-04');
});

test('guest and empty views do not render code, memo or form fields', () => {
  const guest = render({ member: null, reviews: [note], draftAttempt: retry });
  assert.match(guest.text(), /로그인/);
  assert.doesNotMatch(guest.text(), /print|초기값/);
  assert.equal(guest('textarea').length, 0);
  assert.match(render({ reviews: [] }).text(), /옜다평가/);
});

test('draft retains memo and date, compares same input and blocks navigation until saved', () => {
  const $ = render({ reviews: [note], draftAttempt: retry });
  assert.equal($('textarea').val(), note.memo);
  assert.equal($('[type=date]').val(), note.dueDate);
  assert.match($.text(), /같은 입력·기대 출력/);
  assert.deepEqual($('code').map((_, code) => $(code).text()).get(), ['print(0)', 'print(3)']);
  assert.equal($('[type=submit]:enabled').length, 1);
  assert.equal($('button[aria-label$="재도전"]:enabled').length, 0);
  assert.equal($('button:contains("문제 열기"):disabled').length, 1);
});

test('saved histories keep first and latest visible, and flag different test conditions', () => {
  const saved = appendReviewAttempt(appendReviewAttempt(note, retry), { ...retry, id: 'three', input: '2 1' });
  const $ = render({ reviews: [saved] });
  assert.match($.text(), /다르거나 미확인/);
  assert.equal($('select option').length, 2);
  assert.equal($('button[aria-label$="재도전"]:enabled').length, 2);
  assert.equal($('[type=submit]:disabled').length, 1);
});

test('a draft already committed through the shared retry action leaves other notes accessible', () => {
  const saved = appendReviewAttempt(note, retry);
  const other = { ...note, id: 'other', problemId: '900002', dueDate: '2026-12-22' };
  const $ = render({ reviews: [saved, other], draftAttempt: retry });
  assert.equal($('nav button:enabled').length, 2);
  assert.equal($('article section').length, 2);
  assert.doesNotMatch($.text(), /새 시도 저장/);
});
