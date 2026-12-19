import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { evaluationInput, parseEvaluationInput, scoreEvaluation } from '../lib/codeEvaluation.js';
import {
  phase2EvaluationProblem as problem, phase2EvaluationFixtures, phase2EvaluationMissingEvidence,
} from './fixtures/phase2-evaluation.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.endsWith('/CodeEvaluation.js') && name.startsWith('../../lib/')) return next(name + '.js', context);
    return next(name, context);
  },
  load(url, context, next) {
    if (url.endsWith('/AiProgress.module.css')) return { format: 'module', source: 'export default {};', shortCircuit: true };
    if (!url.endsWith('/AiProgress.js') && !url.endsWith('/Skeleton.js') && !url.endsWith('/CodeEvaluation.js') && !url.endsWith('/Controls.js')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { EvaluationDialog } = await import('../components/Terminal/CodeEvaluation.js');
hooks.deregister();

function render(fixture, counterexample) {
  const source = fixture.problem ?? problem;
  const run = { ...phase2EvaluationFixtures[0], ...fixture, problemId: source.problemId };
  const input = evaluationInput(run, source, { status: 'batch' }, fixture.batchResults);
  const result = scoreEvaluation(parseEvaluationInput(input), {
    logic: 45, efficiency: 20, clarity: 10, finding: 'none', time: 'O(1)', space: 'O(1)',
    limits: '메모리 사용량이 작습니다.', logicEvidence: { line: 2, reason: '최소 입력을 확인하세요.' }, counterexample,
  });
  const view = { filename: 'sum.py', problem: source, rows: input.batch, result, input, caseId: 'ai:1' };
  const unexpected = () => assert.fail('render must not add or run a suggestion');
  return renderToStaticMarkup(createElement(EvaluationDialog, { view, onRun: unexpected, onAdd: unexpected }));
}

test('dialog separates run evidence, inferred complexity, line and test deductions and a proposed case', () => {
  const fixture = phase2EvaluationFixtures.find(row => row.id === 'boundary-error');
  const html = render(fixture, { input: '-10000 -10000', expected: '-20000', reason: '두 수가 모두 최솟값입니다.' });
  for (const text of ['백준 채점 미확인', '실행 근거', '예제 1/1 통과', '추가 테스트 1/2 통과', '테스트 3', '불일치',
    '-19999', 'AI 분석', '시간 복잡도</dt><dd>O(1)', '공간 복잡도</dt><dd>O(1)', '128 MB', '감점 근거',
    '2행 · print(max', '기대 출력 확인 · 사용자 확인 테스트',
    '테스트에 추가', '현재 코드로 실행']) assert.ok(html.includes(text), text);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 4);
  assert.match(html, /aria-selected="true" tabindex="0">실행 근거/);
  assert.match(html, /실패·오류만 \(1\)/);
  assert.match(html, /첫 차이 1행/);
  assert.ok(html.indexOf('먼저 고칠 점') < html.indexOf('좋은 점'));
  assert.ok(html.indexOf('좋은 점') < html.indexOf('실행 근거'));
  assert.doesNotMatch(html, /반례 확인 · 실제 출력 불일치/);
});

test('missing evidence and unverified answers are explicit even with empty input and output', () => {
  const html = render(phase2EvaluationMissingEvidence, { input: '', expected: '', reason: '빈 문자열 테스트' });
  for (const text of ['문제 본문', '입력 조건', '출력 조건', '실행 자료', '기대 출력 확인 필요', '(빈 입력)', '(빈 출력)'])
    assert.ok(html.includes(text), text);
});

test('옜다반례 opens with collapsed failures and separates estimated output from evidence', () => {
  const failure = { id: '1', input: '2 3', expected: '5', actual: '4', status: 'failed', source: 'example' };
  const view = { filename: 'main.cpp', problem, searchOnly: true, rows: [failure], input: { language: 'cpp', execution: { status: 'batch' } } };
  const show = data => renderToStaticMarkup(createElement(EvaluationDialog, { view: { ...view, ...data }, onRun: assert.fail }));
  const intro = show({});
  assert.match(intro, /<h2[^>]*>옜다반례<\/h2>/);
  assert.match(intro, /AI 한도 1회를 사용해요/);
  assert.match(intro, /경계값/);
  assert.match(intro, /사례 1/);
  assert.doesNotMatch(intro, /<details[^>]*open|반례 찾기|평가 기준|백준 채점 미확인/);
  const stored = show({ rows: [], shared: [{ id: 'ai:1', input: '5 6', expected: '11', reason: '덧셈', codeKey: 'old', origin: 'search' }] });
  assert.match(stored, /저장된 반례/);
  assert.match(stored, /AI 예상 출력/);
  assert.match(stored, /현재 코드로 재검증/);
  assert.doesNotMatch(stored, /예제에서 놓친 조건|실제 출력/);
});

test('a perfect score still offers counterexample search and failures survive an empty AI proposal', () => {
  const perfect = render(phase2EvaluationFixtures.find(row => row.id === 'correct'));
  assert.equal((perfect.match(/width:100%/g) ?? []).length, 4);
  assert.equal((perfect.match(/role="tab"/g) ?? []).length, 3);
  assert.doesNotMatch(perfect, /반례 찾기/);
  assert.match(perfect, /role="tab"[^>]*>옜다반례/);
  assert.match(perfect, /현재 코드로 자동 실행/);
  const mismatch = render(phase2EvaluationFixtures.find(row => row.id === 'boundary-error'));
  assert.match(mismatch, /실행에서 확인된 실패·오류 1건/);
  assert.doesNotMatch(perfect, /먼저 고칠 점|감점 근거|AI 반례|실패·오류만/);
  const failed = render(phase2EvaluationFixtures.find(row => row.id === 'syntax-error'));
  assert.match(failed, /width:0%/);
  assert.match(failed, /data-verdict="error"/);
  assert.match(failed, /오류 메시지/);
  assert.match(failed, /SyntaxError/);
  assert.doesNotMatch(failed, /실패·오류만|첫 차이/);
});
