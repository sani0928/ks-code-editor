import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { phase2EvaluationCases, phase2EvaluationFixtures } from './fixtures/phase2-evaluation.mjs';

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (/\/(TestCasePanel|ExecutionNotice)\.module\.css$/.test(url)) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!/\/(TestCasePanel|ExecutionNotice|Controls)\.js$/.test(url)) return nextLoad(url, context);

    const source = readFileSync(new URL(url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: TestCasePanel } = await import('../components/Terminal/TestCasePanel.js');
hooks.deregister();

function render(cases, results, running = false, runUnavailableReason = '') {
  const controls = { onRetryFailed() {}, onAdd() {}, onRemove() {} };
  return load(renderToStaticMarkup(createElement(TestCasePanel, { cases, results, running, runUnavailableReason, ...controls })));
}

function result(testCase, fields) {
  return { ...testCase, status: 'passed', actual: testCase.expected, error: null, firstDiffLine: null, stale: false, ...fields };
}

const button = ($, label) => $('button').filter((_, element) => $(element).text() === label);
const passCount = $ => $('[role="status"] strong').text();

test('empty code blocks retry without blocking case edits and restoring code allows retry', () => {
  const item = phase2EvaluationCases[1];
  const failed = result(item, { status: 'failed', stale: true });
  const blocked = render([item], [failed], false, '실행할 코드를 입력해 주세요.');
  const ready = render([item], [failed]);
  assert.ok(button(blocked, '실패만 다시 실행').is(':disabled'));
  assert.ok(button(ready, '실패만 다시 실행').is(':enabled'));
  assert.ok(button(blocked, '사용자 테스트 추가').is(':enabled'));
  assert.ok(button(blocked, '삭제').is(':enabled'));
});

test('empty and single-case lists show the correct actions and totals', () => {
  const empty = render([], []);
  assert.equal(passCount(empty), '미실행 0개');
  assert.match(empty('section').text(), /테스트케이스가 없습니다/);
  assert.doesNotMatch(empty('section').text(), /전체 테스트 실행|현재 입력으로 추가/);
  assert.ok(button(empty, '실패만 다시 실행').is(':disabled'));
  assert.equal(button(empty, '사용자 테스트 추가').attr('aria-expanded'), 'false');

  const sample = phase2EvaluationCases[0];
  const pending = render([sample], []);
  assert.equal(passCount(pending), '미실행 1개');
  assert.match(pending('summary').text(), /백준 예제 1.*대기/);
  assert.equal(pending('textarea').length, 0);
  assert.equal(button(pending, '삭제').length, 0);
  assert.equal(passCount(render([sample], [result(sample)])), '1/1 통과');
});

test('partial totals count current runs and disclose untouched or stale examples', () => {
  const a = phase2EvaluationCases[0];
  const b = { ...a, id: 'example:1000:2' };
  for (const previous of [[], [result(a, { stale: true })], [result(a, { status: 'cancelled' })]]) {
    const $ = render([a, b], [...previous, result(b)]);
    assert.equal(passCount($), '1/1 통과');
    assert.match($('[role="status"]').text(), /미실행 1개/);
    assert.doesNotMatch($('[role="status"]').text(), /·|부분 실행|백준 예제/);
    assert.match($('summary').last().text(), /백준 예제 2.*통과/);
  }
  const all = render([a, b], [result(a), result(b)]);
  assert.equal(passCount(all), '2/2 통과');
  assert.doesNotMatch(all('[role="status"]').text(), /미실행/);
});

test('results match by ID with duplicate inputs and keep meaningful whitespace', () => {
  const sample = { ...phase2EvaluationCases[0], input: '\n  같은 입력\t', expected: '1\r\n 7 ' };
  const user = { ...phase2EvaluationCases[1], input: sample.input, expected: '2' };
  const $ = render([sample, user], [result(user), result(sample, { status: 'failed', actual: '1\n 7', firstDiffLine: 2 })]);
  const [exampleRow, userRow] = $('li').toArray();
  assert.equal(passCount($), '1/2 통과');
  assert.match($(exampleRow).find('summary').text(), /백준 예제 1.*실패.*첫 차이 2번째 줄/);
  assert.deepEqual($(exampleRow).find('pre').map((_, element) => $(element).text()).get(), ['\n  같은 입력\t', '1\n 7 ', '1\n 7']);
  assert.match($(userRow).find('summary').text(), /사용자 테스트 1.*통과/);
  assert.ok(button($, '실패만 다시 실행').is(':enabled'));
  assert.ok($('button[aria-label="사용자 테스트 1 삭제"]').is(':enabled'));
});

test('an empty expected output is valid and unknown or unverified values do not pass', () => {
  const empty = { ...phase2EvaluationCases[0], input: '', expected: '' };
  const unknown = { id: 'ai-unknown', source: 'ai', input: '', expected: null, verified: false };
  const guessed = { ...unknown, id: 'ai-guessed', expected: '3' };
  const unverifiedResult = phase2EvaluationCases[1];
  const $ = render([empty, unknown, guessed, unverifiedResult], [
    result(empty), result(unknown, { actual: '' }), result(guessed), result(unverifiedResult, { status: 'unverified' }),
  ]);
  assert.equal(passCount($), '1/1 통과');
  assert.match($('[role="status"]').text(), /기대 출력 확인 필요 3개/);
  const [emptyRow, unknownRow, guessedRow] = $('li').toArray();
  assert.deepEqual($(emptyRow).find('dd').map((_, element) => $(element).text()).get(), ['빈 입력', '빈 출력', '빈 출력']);
  assert.match($(unknownRow).find('summary').text(), /AI 반례 1.*확인 필요/);
  assert.deepEqual($(unknownRow).find('dd').map((_, element) => $(element).text()).get(), ['빈 입력', '미정', '빈 출력']);
  assert.match($(guessedRow).find('summary').text(), /AI 반례 2.*확인 필요/);
  assert.equal($('button[aria-label^="AI 반례"][aria-label$="삭제"]').length, 2);
});

test('stale evidence remains visible while only matching current cases contribute passes', () => {
  const [example, user, removed] = phase2EvaluationCases;
  const $ = render([example, user], [result(removed), result(example, { stale: true }), result(user)]);
  assert.equal(passCount($), '1/1 통과');
  assert.equal($('li').length, 2);
  assert.match($('li').first().find('summary').text(), /통과.*이전 코드/);
  assert.match($('section > p').text(), /최신 통과 수를 확인하려면 전체 테스트를 다시 실행하세요/);

  const restored = render([user], []);
  assert.equal(passCount(restored), '미실행 1개');
  assert.match(restored('summary').text(), /사용자 테스트 1.*대기/);
  assert.doesNotMatch(restored('section').text(), /백준 예제 1|이전 코드/);
});

test('running blocks concurrent changes, and interrupted or failed execution is visible', () => {
  const [sample, user, boundary] = phase2EvaluationCases;
  const $ = render(phase2EvaluationCases, [
    result(sample, { status: 'running', actual: null }),
    result(user, { status: 'cancelled', actual: null }),
    result(boundary, { status: 'error', actual: null, error: 'SyntaxError: invalid syntax' }),
  ], true);
  assert.equal(passCount($), '0/1 통과');
  assert.deepEqual($('summary [data-status]').map((_, element) => $(element).text()).get(), ['실행 중', '중단됨', '실행 오류']);
  assert.match($('li').last().text(), /오류 메시지.*SyntaxError: invalid syntax/);
  assert.equal(button($, '중단').length, 0);
  for (const action of ['실패만 다시 실행', '사용자 테스트 추가', '삭제']) {
    assert.ok(button($, action).is(':disabled'));
  }
});

test('only mismatching current examples offer hints, and diagnostics and copy stay in the row', () => {
  const cases = phase2EvaluationCases;
  const results = cases.map((item, i) => result(item, { status: 'failed', stale: i === 2 }));
  const $ = load(renderToStaticMarkup(createElement(TestCasePanel, { cases, results, onAskHint() {} })));
  assert.equal(button($, '불일치 힌트 받기').length, 1);
  assert.ok($('li').first().find('button[aria-label="백준 예제 1 출력 복사"]').length);
  const stderr = 'Traceback (most recent call last):\n  File "<editor>", line 7\nIndexError: tuple index out of range';
  const failure = render(cases, [result(cases[0], { status: 'error', environment: 'python', error: stderr,
    output: { status: 'runtime_error', errorKind: 'runtime', stderr, message: 'generic' } })]);
  const row = failure('li').first().text();
  for (const pattern of [/Traceback/g, /IndexError: tuple/g, /반복 범위와 입력 개수/g, /편집기 7번째 줄/g, /64 KiB/g, /오류 복사/g]) {
    assert.equal(row.match(pattern)?.length, 1);
  }
  assert.doesNotMatch(row, /generic|표준 오류/);
  const warning = render(cases, [result(cases[0], { output: { status: 'success', stderr: 'warning' } })]);
  assert.match(warning('li').first().text(), /표준 오류.*warning/);
  const stopped = render(cases, [result(cases[0], { status: 'cancelled', environment: 'remote', actual: null })]);
  assert.match(stopped('li').first().text(), /원격 실행 요청 중지됨.*요청 기준.*서버에서 작업이 종료/);
});

test('the five evaluation fixtures expose distinct outcomes on the same inputs', () => {
  assert.deepEqual(phase2EvaluationFixtures.map(fixture => {
    const $ = render(phase2EvaluationCases, fixture.batchResults);
    return [fixture.id, passCount($), $('summary [data-status]').map((_, element) => $(element).attr('data-status')).get()];
  }), [
    ['correct', '3/3 통과', ['passed', 'passed', 'passed']],
    ['fixed-output', '1/3 통과', ['passed', 'failed', 'failed']],
    ['boundary-error', '2/3 통과', ['passed', 'passed', 'failed']],
    ['syntax-error', '0/3 통과', ['error', 'error', 'error']],
    ['timeout', '0/3 통과', ['error', 'error', 'error']],
  ]);
});

test('only eligible current failures offer a row-specific review action', () => {
  const cases = phase2EvaluationCases;
  const results = cases.map((item, i) => result(item, { status: i === 0 ? 'passed' : 'failed', stale: i === 2 }));
  const $ = load(renderToStaticMarkup(createElement(TestCasePanel, { cases, results,
    recordable: new Map(cases.map(item => [item.id, item])), onRecord() {} })));
  assert.deepEqual($('li button').filter((_, el) => $(el).text() === '오답 기록').map((_, el) => $(el).attr('aria-label')).get(),
    ['사용자 테스트 1 오답 기록']);
  assert.equal(button(render(cases, results), '오답 기록').length, 0);
});

test('the overview shows only the title, state and counts without file name or source totals', () => {
  const [example, user] = phase2EvaluationCases;
  const ai = { id: 'ai-1', source: 'ai', input: '1', expected: '2', verified: true };
  for (const results of [[], [result(example)], [result(example), result(user, { status: 'failed' }), result(ai)]]) {
    const $ = render([example, user, ai], results);
    assert.equal($('h3').first().text(), '전체테스트');
    const overview = $('h3').first().parent().text();
    assert.doesNotMatch(overview, /·|백준 예제 \d|사용자 테스트 \d|AI 반례 \d|\.py/);
  }
  assert.equal(passCount(render([example, user, ai], [])), '미실행 3개');
  assert.match(render([example, user, ai], [])('section').text(), /백준 예제 1[^]*사용자 테스트 1[^]*AI 반례 1/);
});
