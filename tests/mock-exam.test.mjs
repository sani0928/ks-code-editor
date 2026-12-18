import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  changedAnswers, createExam, examKey, historyLimit, loadExamProblem, parseExamIds, readExams, remaining, updateExam, written,
} from '../lib/mockExam.js';
import { useMockExam } from '../hooks/useMockExam.js';

const ids = ['1000', '1001'];
const template = '# 한글 템플릿';
const problems = new Map(ids.map(id => [id, { problemInfo: { problemId: id, title: '문제 ' + id, sampleInputs: ['1 2'] } }]));
const start = 1700000000000;
const setup = { ids, language: 'python', template, problems, minutes: 60 };
const create = () => createExam(setup, start);
const edit = (id, code) => ({ type: 'edit', id, patch: { code, input: '3 4', flagged: true } });

test('accept ordered unique BOJ IDs, reject bad setup', () => {
  assert.deepEqual(parseExamIds(' 1000,  1001\n1002 '), [...ids, '1002']);
  for (const invalid of ['', '0', '1000,1000', '-1', '1234567890', 'a', '1 2 3 4 5 6 7 8 9 10 11']) {
    assert.throws(() => parseExamIds(invalid));
  }
  for (const minutes of [0, 1.5, 361, NaN]) assert.throws(() => createExam({ ...setup, minutes }, start));
});

test('real API contract rejects mismatched and failed responses before starting (mock fetch)', async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/crawl-problem');
    assert.equal(options.method, 'POST');
    const { problemId } = JSON.parse(options.body);
    if (problemId === '404') return Response.json({ error: '조회 실패' }, { status: 404 });
    return Response.json({ success: true, ...problems.get('1000'), problemHtml: '<h1>문제</h1>' });
  });
  assert.equal((await loadExamProblem('1000', signal)).problemInfo.title, '문제 1000');
  await assert.rejects(loadExamProblem('1001', signal), /정보/);
  await assert.rejects(loadExamProblem('404', signal), /조회 실패/);
});

test('restore deadline, selected problem, inputs, flags and independent answers across reloads', () => {
  const initial = create();
  assert.equal(written(initial, initial.answers[0]), false);
  const a = updateExam(initial, edit('1000', 'print(7)'), start + 1);
  const b = updateExam(a, { type: 'select', index: 1 }, start + 2);
  assert.equal(updateExam(b, edit('1000', 'late'), start + 3), b);
  const [restored] = readExams({ getItem: () => JSON.stringify([b]) }, 'guest');
  assert.equal(remaining(restored, start + 60_123), '00:59:00');
  assert.equal(restored.index, 1);
  assert.deepEqual(restored.answers[0], { id: '1000', title: '문제 1000', code: 'print(7)', input: '3 4', flagged: true });
  assert.equal(restored.answers[1].code, template);
  assert.equal(restored.answers[1].input, '1 2');
  const back = updateExam(restored, { type: 'select', index: 0 }, start + 61_000);
  assert.equal(written(back, back.answers[0]), true);
});

test('late edit and overdue refresh both finish exactly at deadline and freeze results', () => {
  const exam = create();
  const last = updateExam(exam, edit('1000', '완료'), exam.deadline - 1);
  const expired = updateExam(last, edit('1000', '늦음'), exam.deadline);
  assert.equal(remaining(expired, exam.deadline + 1), '00:00:00');
  assert.equal(expired.ended, exam.deadline);
  assert.equal(expired.answers[0].code, '완료');
  assert.deepEqual(updateExam(last, { type: 'tick' }, exam.deadline + 1e6), expired);
  assert.equal(updateExam(expired, edit('1000', '늦음'), start), expired);
  const early = updateExam(last, { type: 'finish' }, start + 1234);
  assert.equal(early.ended, start + 1234);
  assert.equal(updateExam(early, { type: 'tick' }, exam.deadline), early);
});

test('hook saves synchronously to account scope, restores on switch, never overwrites damaged data', t => {
  const values = new Map([['workspace', '기존 풀이']]);
  globalThis.window = { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } };
  t.after(() => { delete globalThis.window; });
  t.mock.method(Date, 'now', () => start + 500);
  function render(scope) {
    let api;
    function Probe() {
      api = useMockExam(scope);
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    return api;
  }
  render('A').start(create());
  render('A').dispatch(edit('1000', '비공개'));
  for (const scope of ['guest', 'B']) {
    assert.equal(render(scope).active, null);
    render(scope).start(create());
    assert.equal(render(scope).active.answers[0].code, template);
  }
  assert.equal(render('A').active.answers[0].code, '비공개');
  render('A').dispatch({ type: 'finish' });
  assert.equal(render('A').active, null);
  assert.equal(render('A').entries[0].answers[0].code, '비공개');
  assert.equal(values.get('workspace'), '기존 풀이');
  for (let i = 0; i < historyLimit; i++) {
    render('A').start(create());
    render('A').dispatch({ type: 'finish' });
  }
  const recent = render('A').entries;
  assert.equal(recent.length, historyLimit);
  assert.ok(recent.every(exam => exam.answers[0].code === template));
  values.set(examKey('A'), '[{}]');
  assert.equal(render('A').status, 'unreadable');
  render('A').start(create());
  assert.equal(values.get(examKey('A')), '[{}]');
});

test('changing the language preset does not change saved templates, existing code or unopened answers', () => {
  const exam = updateExam(create(), edit('1000', 'print(3)'), start + 20);
  const saved = JSON.stringify([exam]);
  const next = createExam({ ...setup, template: '# 새 기본 코드' }, start + 80);
  const [restored] = readExams({ getItem: () => saved }, 'A');
  assert.equal(restored.template, template);
  assert.equal(restored.answers[0].code, 'print(3)');
  assert.equal(restored.answers[1].code, template);
  assert.equal(next.answers[0].code, '# 새 기본 코드');
});

test('review changes across questions include input-only edits and spare the final answers', () => {
  const originalAnswers = create().answers;
  const review = { originalAnswers, answers: originalAnswers.map(answer => ({ ...answer })) };
  assert.deepEqual(changedAnswers(review), []);
  review.answers[1].input = '';
  review.answers[0].code = 'print(4)';
  assert.deepEqual(changedAnswers(review).map(item => item.id), ids);
  assert.equal(originalAnswers[0].code, template);
  review.answers[0].code = template;
  assert.deepEqual(changedAnswers(review).map(item => item.id), ['1001']);
});
