import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import { LengthFinishReasonError, ContentFilterFinishReasonError } from 'openai/error';
import pg from 'pg';
import { evaluationAdapter, evaluationHistory, saveCodeEvaluation, loadCodeEvaluation, validEvaluations } from '../lib/storage.js';
import { POST } from '../app/api/code-evaluation/route.js';
import {
  phase2EvaluationProblem, phase2EvaluationFixtures, phase2EvaluationMissingEvidence,
} from './fixtures/phase2-evaluation.mjs';
import {
  canEvaluateRun, codeEvaluationVersion, counterexampleCase, evaluationInput, evaluationKey, evaluationRows,
  evaluationTotals, isCodeEvaluationResult, parseEvaluationInput, scoreEvaluation,
} from '../lib/codeEvaluation.js';

const run = {
  filename: 'main.py', language: 'python', code: 'print(sum(map(int, input().split())))', inputText: '1 2',
  status: 'success', problemId: '1000', revision: 3,
};
const problem = { title: 'A+B', problemText: '두 수를 더한다.' };
const result = { status: 'success', stdout: '3\r\n', comparison: { number: 1, expected: '3' } };
const fullReview = {
  logic: 45, efficiency: 20, clarity: 10, finding: 'none', strength: '간결합니다!', improvement: '',
  logicEvidence: { line: 1, reason: '두 입력을 더합니다.' },
  efficiencyEvidence: { line: 1, reason: '연산 횟수가 일정합니다.' },
  clarityEvidence: { line: 1, reason: '덧셈이 분명합니다.' },
  time: 'O(1)', space: 'O(1)', limits: '상수 시간과 공간을 사용합니다.', counterexample: null,
};
const sample = {
  id: 'example:1000:1', source: 'example', input: '1 2', expected: '3', verified: true,
  status: 'passed', actual: '3\r\n', error: null, firstDiffLine: null, stale: false,
};
const boundary = { ...sample, id: 'edge', source: 'user', input: '1 1', expected: '2', actual: '2' };
const completeProblem = { ...problem, inputText: '0 < A, B < 10', outputText: '합을 출력한다.',
  sampleInputs: ['1 2'], sampleOutputs: ['3'], statistics: { timeLimit: '2초', memoryLimit: '128 MB' } };
const batchInput = rows => parseEvaluationInput(evaluationInput(run, completeProblem, result, rows));

test('saved evaluations restore by exact evidence and compare only earlier results of the same problem', t => {
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
  } });
  t.after(() => { delete globalThis.localStorage; });
  const score = scoreEvaluation(batchInput([sample]), fullReview);
  const a = 'a'.repeat(64), b = 'b'.repeat(64), c = 'c'.repeat(64);
  saveCodeEvaluation('1', a, score, '1000');
  saveCodeEvaluation('1', b, score, '1001');
  saveCodeEvaluation('1', c, score, '1000');
  const entries = evaluationAdapter('1').read();
  assert.equal(validEvaluations(entries), true);
  assert.equal(validEvaluations([{ ...entries[0], code: 'private' }]), false);
  assert.equal(evaluationAdapter('2').read(), null);
  data.clear();
  evaluationAdapter('1').apply(entries);
  assert.deepEqual(evaluationHistory('1', '1000', c).map(item => item.key), [a]);
  assert.deepEqual(evaluationHistory('1', '1000', a), []);
  assert.equal(loadCodeEvaluation('1', c).score, score.score);
  assert.equal(loadCodeEvaluation('1', 'unknown'), undefined);
});

test('batch judgments compare complete outputs and exclude old, pending and unverified results', async () => {
  const cases = [sample, { ...boundary, actual: '2 ' },
    { ...sample, id: 'empty', input: '', expected: '', actual: '' },
    { ...sample, id: 'ai', source: 'ai', verified: false },
    { ...sample, id: 'no-answer', expected: null },
    { ...sample, id: 'prior', stale: true, actual: 'wrong' },
    ...['pending', 'running', 'cancelled'].map(status => ({ ...sample, id: status, status }))];
  const input = batchInput(cases);
  assert.deepEqual(input.batch.map(row => row.status), ['passed', 'failed', 'passed', 'unverified', 'unverified']);
  assert.deepEqual(evaluationTotals(input.batch), {
    example: { total: 2, passed: 2 }, extra: { total: 1, passed: 0 }, unverified: 2,
  });
  assert.deepEqual(input.missing, ['execution', 'expected']);
  assert.equal(input.sample, null);
  const scored = scoreEvaluation(input, fullReview);
  assert.deepEqual(scored.points, { execution: 5, logic: 20, efficiency: 10, clarity: 10 });
  assert.ok(scored.deductions.every(item => item.testIndex === 1));
  assert.equal(isCodeEvaluationResult(scored), true);
  assert.equal(isCodeEvaluationResult({ ...scored, version: codeEvaluationVersion - 1 }), false);
  assert.equal(isCodeEvaluationResult({ ...scored, deductions: [null] }), false);
  assert.equal(scoreEvaluation(batchInput([cases[3]]), fullReview).points.execution, 15);
  assert.equal(scoreEvaluation(batchInput([sample, { ...boundary, stale: true, actual: '' }]), fullReview).score, 100);
  const key = await evaluationKey(input, run, result);
  assert.equal(await evaluationKey(batchInput(cases), run, result), key);
  assert.notEqual(await evaluationKey(batchInput([sample, boundary]), run, result), key);
  assert.notEqual(await evaluationKey({ ...input, code: 'print(3)' }, run, result), key);
});

test('a suggested answer needs a matching independent source and never becomes verified by running it', () => {
  const propose = (expected, rows = [], target = completeProblem) =>
    counterexampleCase({ input: sample.input, expected, verified: true }, target, rows, 'ai:case');
  assert.equal(propose('3\n').basis, '백준 예제 1');
  assert.equal(propose('3 ').test.verified, false);
  assert.equal(propose(null).test.verified, false);
  assert.equal(propose('3', [{ ...sample, source: 'ai' }], problem).test.verified, false);
  assert.equal(propose('3', [{ ...sample, source: 'user', verified: false }], problem).test.verified, false);
  const empty = propose('', [{ ...sample, source: 'user', expected: '' }], problem);
  assert.deepEqual(empty.test, { id: 'ai:case', source: 'ai', input: '1 2', expected: '', verified: true });
  assert.equal(propose('3', [sample, { ...sample, expected: '4' }], problem).test.verified, false);
  assert.equal(evaluationRows([{ ...sample, ...propose('3', [], problem).test }])[0].status, 'unverified');
});

test('missing limits, constraints, media, truncated execution and incomplete text are distinguished', () => {
  const input = evaluationInput(run, { ...problem, problemText: 'a'.repeat(18001) }, { ...result, stdout: '3'.repeat(12001) });
  input.problem.images = [{ url: 'invalid' }];
  const parsed = parseEvaluationInput(input);
  assert.deepEqual(new Set(parsed.missing), new Set(['description', 'constraints', 'output', 'limits', 'images', 'execution', 'expected']));
  assert.equal(parsed.sample, null);
  assert.deepEqual(batchInput([sample, boundary]).missing, []);
  const oversized = batchInput([{ ...sample, actual: 'a'.repeat(60001) }]);
  assert.ok(oversized.missing.includes('execution'));
  assert.equal(scoreEvaluation(oversized, fullReview).points.execution, 0);
  const overflow = batchInput([...Array.from({ length: 100 }, (_, i) => ({ ...sample, id: String(i) })),
    { ...boundary, actual: 'wrong' }]);
  assert.equal(overflow.batch.length, 100);
  assert.equal(overflow.batch.at(-1).status, 'failed');
  assert.ok(overflow.missing.includes('execution'));
});

const fixedReviews = {
  correct: [fullReview, 100, 3],
  'fixed-output': [{ ...fullReview, finding: 'fixed_output',
    logicEvidence: { line: 1, reason: '입력과 관계없이 3을 출력합니다.' } }, 25, 1],
  'boundary-error': [{ ...fullReview,
    logicEvidence: { line: 2, reason: '최솟값 -10000이 -9999로 바뀌어요.' } }, 45, 2],
  'syntax-error': [{ ...fullReview, clarity: 5,
    clarityEvidence: { line: 2, reason: '닫는 괄호가 빠졌어요.' } }, 70, 0],
  timeout: [{ ...fullReview, logic: 10, efficiency: 5, clarity: 5,
    logicEvidence: { line: 2, reason: '출력에 도달하지 못해요.' },
    efficiencyEvidence: { line: 2, reason: '반복문에 종료 조건이 없어요.' } }, 15, 0],
};
function fixtureInput({ language, code, batchResults }, problem = phase2EvaluationProblem) {
  return evaluationInput({ language, code, problemId: problem.problemId }, problem,
    { status: 'batch' }, batchResults);
}

test('fixed reviews reproduce rule scores, test totals and deduction references', () => {
  for (const fixture of phase2EvaluationFixtures) {
    const [review, expected, passed] = fixedReviews[fixture.id];
    const repeat = () => {
      const input = parseEvaluationInput(fixtureInput(fixture));
      return { ...scoreEvaluation(input, review), totals: evaluationTotals(input.batch) };
    };
    const first = repeat();
    assert.equal(first.score, expected, fixture.label);
    assert.equal(first.totals.example.passed + first.totals.extra.passed, passed, fixture.label);
    assert.equal(first.deductions.reduce((sum, item) => sum + item.amount, 0), 100 - expected);
    assert.ok(first.deductions.every(item => item.line || item.testIndex !== null));
    assert.deepEqual(repeat(), first, fixture.label);
  }
  const { problem, batchResults } = phase2EvaluationMissingEvidence;
  const incomplete = parseEvaluationInput(fixtureInput({ ...phase2EvaluationFixtures[0], batchResults }, problem));
  assert.deepEqual(incomplete.missing, ['description', 'constraints', 'output', 'execution']);
  assert.equal(scoreEvaluation(incomplete, fullReview).points.execution, 0);
});

test('evaluation requires the same executed file, exact code, revision, problem, and a runner result', () => {
  assert.equal(canEvaluateRun(run, run), true);
  for (const state of [{ filename: 'other.py' }, { revision: 4 }, { code: run.code + '\n' }, { problemId: '1001' }]) {
    assert.equal(canEvaluateRun(run, { ...run, ...state }), false);
  }
  for (const status of ['compile_error', 'runtime_error', 'timeout']) {
    assert.equal(canEvaluateRun({ ...run, status }, run), true);
  }
  for (const status of ['cancelled', 'idle', 'service_error']) {
    assert.equal(canEvaluateRun({ ...run, status }, run), false);
  }
  assert.equal(canEvaluateRun({ ...run, problemId: '' }, { ...run, problemId: '' }), false);
});

test('the same review scores differently for matching, mismatching, and failed runs', () => {
  const input = (execution) => parseEvaluationInput(evaluationInput(run, problem, execution));
  assert.equal(scoreEvaluation(input(result), fullReview).score, 100);
  const mismatch = scoreEvaluation(input({ ...result, stdout: '3 ' }), fullReview);
  assert.equal(mismatch.score, 45);
  assert.equal(mismatch.evidence, 'mismatch');
  assert.match(mismatch.improvement, /기대 출력/);
  assert.equal(scoreEvaluation(input({ ...result, comparison: null }), fullReview).score, 90);
  const runtime = scoreEvaluation(input({ status: 'runtime_error', stdout: '', stderr: 'error' }),
    { logic: 0, efficiency: 0, clarity: 0 });
  assert.equal(runtime.score, 0);
  assert.match(runtime.strength, /시작이 중요한/);
  assert.match(runtime.improvement, /표준 오류/);
  assert.equal(scoreEvaluation(input(result), { ...fullReview, logic: 41 }), null);
});

test('a passing example cannot award a full code score to fixed output or a material logic error', () => {
  const input = parseEvaluationInput(evaluationInput(run, problem, result));
  const fixed = scoreEvaluation(input, { ...fullReview, finding: 'fixed_output' });
  assert.deepEqual(fixed.points, { execution: 25, logic: 10, efficiency: 0, clarity: 10 });
  assert.equal(fixed.score, 45);
  const boundary = scoreEvaluation(input, { ...fullReview, finding: 'material_error' });
  assert.equal(boundary.score, 65);
  const compile = scoreEvaluation({ ...input, execution: { status: 'compile_error' }, sample: null }, fullReview);
  assert.equal(compile.points.logic, 45);
  assert.equal(compile.points.execution, 0);
});

test('perfect evaluations preserve the model comment and vary missing comments between submissions', () => {
  const input = parseEvaluationInput(evaluationInput(run, problem, result));
  const comment = '이 코드는 쓸데없는 줄이 없어서 줄 번호도 기분이 좋겠어요.';
  assert.equal(scoreEvaluation(input, { ...fullReview, improvement: comment }).improvement, comment);
  const fallbacks = Array.from({ length: 5 }, (_, index) =>
    scoreEvaluation({ ...input, code: `${input.code}\n# ${index}` }, fullReview));
  assert.ok(fallbacks.every(evaluation => evaluation.score === 100 && evaluation.improvement));
  assert.ok(new Set(fallbacks.map(evaluation => evaluation.improvement)).size > 1);
});

test('an identical rerun shares its cache key, and changes to the evidence invalidate it', async () => {
  const keyFor = (snapshot, evidence = result) => evaluationKey(evaluationInput(snapshot, problem, evidence), snapshot, evidence);
  const key = await keyFor(run);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(await keyFor({ ...run, revision: 4 }), key);
  assert.notEqual(await keyFor({ ...run, problemId: '1001' }), key);
  assert.notEqual(await keyFor({ ...run, inputText: '1 3' }), key);
  assert.notEqual(await keyFor(run, { ...result, stdout: '4' }), key);
});

test('evaluation authenticates, charges one shared quota use, and records Luna tokens separately', async t => {
  const origin = 'http://localhost:3000';
  const variables = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture', SOLVED_AC_CLIENT_SECRET: 'fixture',
    SOLVED_AC_REDIRECT_URI: origin + '/api/auth/solved-ac/callback', OPENAI_API_KEY: 'fixture',
    OPENAI_CHAT_MODEL: 'unrelated-model',
  };
  for (const [key, value] of Object.entries(variables)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const usage = [];
  let reservations = 0;
  let allowed = true;
  const responses = [];
  const metrics = [];
  let searching = false;
  let searchTokens = 0;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO monitoring_events')) return metrics.push(values);
    if (sql.includes('FROM member_sessions')) return { rows: [{ solved_ac_id: '5' }] };
    if (sql.includes('INSERT INTO member_daily_usage')) {
      assert.match(sql, searching ? /SET counterexample_count = usage\.counterexample_count \+ 1/ : /SET evaluation_count = usage\.evaluation_count \+ 1/);
      assert.match(sql, /WHERE usage\.chatbot_count \+ usage\.recommendation_count \+ usage\.evaluation_count/);
      reservations++;
      return { rows: [{ allowed, daily_limit: 50, usageDate: '2026-11-23', resetsAt: '2026-11-24' }] };
    }
    assert.match(sql, searching ? /INSERT INTO member_daily_counterexample_token_usage/ : /INSERT INTO member_daily_evaluation_token_usage/);
    if (searching) searchTokens++;
    usage.push(values);
    return { rows: [] };
  });
  const invoke = t.mock.method(ChatOpenAI.prototype, 'invoke', async function (messages, options) {
    const params = this.invocationParams();
    assert.equal(params.model, 'gpt-6-luna');
    assert.equal(options.response_format.type, 'json_schema');
    assert.equal(options.response_format.json_schema.strict, true);
    const { required, properties } = options.response_format.json_schema.schema;
    assert.deepEqual(Object.keys(properties).sort(), [...required].sort());
    const search = options.response_format.json_schema.name === 'counterexample_search';
    assert.deepEqual(Object.keys(properties).sort(), search ? ['counterexample'] : Object.keys(fullReview).sort());
    assert.match(messages[0].content, /경계값/);
    const content = messages[1].content;
    const input = JSON.parse(Array.isArray(content) ? content[0].text : content);
    if (input.execution.status !== 'batch') {
      assert.equal(input.code, run.code);
      assert.equal(input.sample.matches, true);
    }
    const respond = responses.shift();
    if (respond) return respond(input, params, content);
    return { content: JSON.stringify(fullReview), usage_metadata: { input_tokens: 50, output_tokens: 15 } };
  });
  const ask = (body, authenticated = true) => POST(new Request(origin + '/api/code-evaluation', {
    method: 'POST', body: JSON.stringify(body),
    headers: { origin, ...(authenticated && { cookie: 'ksc-session=' + 'a'.repeat(43) }) },
  }));
  const input = evaluationInput(run, problem, result);
  assert.equal((await ask(input, false)).status, 401);
  assert.equal((await ask({ ...input, problem: null })).status, 400);
  assert.equal(reservations, 0);

  const response = await ask(input);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).score, 100);
  assert.equal(reservations, 1);
  assert.deepEqual(usage, [['5', '2026-11-23', 'gpt-6-luna', 50, 0, 15]]);
  allowed = false;
  const exhausted = await ask(input);
  assert.equal(exhausted.status, 429);
  assert.equal((await exhausted.json()).code, 'DAILY_LIMIT');
  assert.equal(invoke.mock.callCount(), 1);

  allowed = true;
  responses.push((_, params) => {
    assert.equal(params.max_completion_tokens, 1900);
    return { content: '{"logic":45,', response_metadata: { finish_reason: 'length' },
      usage_metadata: { input_tokens: 50, output_tokens: 1900 } };
  }, (_, params) => {
    assert.equal(params.max_completion_tokens, 3800);
    return { content: JSON.stringify(fullReview), usage_metadata: { input_tokens: 50, output_tokens: 15,
      input_token_details: { cache_read: 8 } } };
  });
  const recovered = await ask(input);
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).score, 100);
  assert.equal(reservations, 3); // One initial evaluation, one quota rejection, one recovered evaluation.
  assert.equal(invoke.mock.callCount(), 3);
  assert.deepEqual(usage.at(-1), ['5', '2026-11-23', 'gpt-6-luna', 100, 8, 1915]);
  assert.equal(metrics.length, 2);
  assert.deepEqual(metrics[1].slice(8), [100, null, 1915]);

  const image = { url: 'https://upload.acmicpc.net/example.png', alt: '' };
  responses.push((_, params, content) => {
    assert.equal(content[1].image_url.url, image.url);
    assert.equal(params.max_completion_tokens, 1900);
    throw Object.assign(new Error('image lookup failed'), { status: 400, code: 'invalid_image_url' });
  }, (input, _, content) => {
    assert.equal(input.problem.contextLimited, true);
    assert.equal(typeof content, 'string');
    throw Object.assign(new Error('temporary gateway failure'), { status: 502 });
  });
  const retried = await ask({ ...input, problem: { ...input.problem, images: [image] } });
  assert.equal(retried.status, 200);
  const fallback = await retried.json();
  assert.equal(fallback.contextLimited, true);
  assert.ok(fallback.missing.includes('images'));
  assert.equal(reservations, 4);
  assert.equal(invoke.mock.callCount(), 6);

  responses.push(() => ({ content: '{' }), () => ({ content: JSON.stringify({ ...fullReview, logic: 41 }) }));
  const invalid = await ask(input);
  assert.equal(invalid.status, 502);
  assert.equal((await invalid.json()).code, 'EVALUATION_INVALID_RESPONSE');
  assert.equal(reservations, 5);
  assert.equal(invoke.mock.callCount(), 8);
  assert.deepEqual(metrics.map(row => [row[0], row[2]]), [
    ['evaluation', 'success'], ['evaluation', 'success'], ['evaluation', 'success'], ['evaluation', 'failed'],
  ]);
  assert.deepEqual(metrics.at(-1).slice(8), [null, null, null]);

  const body = evaluationInput(run, completeProblem, result, [sample, boundary]);
  const proposal = { input: '2 2', expected: '4', reason: '두 수가 같을 때도 더해야 해요.', verified: true };
  const variations = [];
  for (const clarity of [10, 5, 10]) {
    responses.push(input => {
      assert.equal(input.sample, null);
      assert.deepEqual(input.batch.map(row => row.status), ['passed', 'passed']);
      return { content: JSON.stringify({ ...fullReview, clarity, counterexample: proposal,
        clarityEvidence: { line: 1, reason: '변수 이름을 명확하게 다듬어 보세요.' } }) };
    });
    const scored = await (await ask(body)).json();
    assert.equal(scored.points.execution, 25);
    assert.equal(scored.counterexample.verified, undefined);
    variations.push([scored.score, scored.deductions.map(item => item.reason)]);
  }
  assert.deepEqual(variations, [[100, []], [95, ['변수 이름을 명확하게 다듬어 보세요.']], [100, []]]);
  const before = reservations;
  searching = true;
  const search = { ...body, mode: 'counterexample', excludeInputs: ['1 2', '1 2'] };
  for (const candidate of [proposal, { ...proposal, input: '1 2\n' }, null]) {
    responses.push(data => {
      assert.equal(data.excludeInputs.filter(input => input === '1 2').length, 1);
      return { content: JSON.stringify({ counterexample: candidate }), usage_metadata: { input_tokens: 50, output_tokens: 10 } };
    });
    const found = await (await ask(search)).json();
    assert.equal(found.score, undefined);
    assert.equal(found.counterexample?.input, candidate === proposal ? '2 2' : undefined);
    assert.equal(found.duplicate, candidate !== null && candidate !== proposal);
    assert.equal(found.counterexample?.verified, undefined);
  }
  assert.equal(reservations, before + 3);
  assert.equal(searchTokens, 3);
  assert.deepEqual(metrics.slice(-3).map(row => row[0]), Array(3).fill('counterexample'));
  const logs = [];
  t.mock.method(console, 'warn', (_, event) => logs.push(event));
  const tooLong = () => { throw new LengthFinishReasonError(); };
  responses.push(tooLong, (_, params) => {
    assert.equal(params.max_completion_tokens, 3800);
    return { content: JSON.stringify({ counterexample: proposal }) };
  });
  assert.equal((await (await ask(search)).json()).counterexample.input, proposal.input);
  assert.equal(reservations, before + 4);
  responses.push(tooLong, tooLong);
  assert.equal((await (await ask(search)).json()).code, 'EVALUATION_LENGTH');
  responses.push(() => { throw new ContentFilterFinishReasonError(); });
  assert.equal((await (await ask(search)).json()).code, 'EVALUATION_REFUSED');
  responses.push(() => { throw Object.assign(new Error('private data'), { status: 403 }); });
  assert.equal((await (await ask(search)).json()).code, 'EVALUATION_UPSTREAM_ERROR');
  assert.deepEqual(logs.map(row => row.reason), ['length_retry','length_retry','length','content_filter','upstream']);
  assert.ok(logs.every(row => row.feature === 'counterexample'));
  assert.ok(!JSON.stringify(logs).includes('private data'));
  allowed = false;
  assert.equal((await ask(search)).status, 429);
  t.diagnostic('캐시 없는 모의 응답 3회 · 총점 100/95/100 · 실행 25점 고정 · 가독성 사유 1회 변경');
});

// Opt in explicitly. This calls the real model 15 times with synthetic examples, never a real member or database.
test('measure uncached Luna score spread and deduction reasons on five fixed inputs',
  { skip: process.env.RUN_LIVE_CODE_EVALUATION !== '1' }, async t => {
    assert.ok(process.env.OPENAI_API_KEY);
    const origin = 'http://localhost:3000';
    const previous = process.env;
    process.env = { ...previous, DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture',
      SOLVED_AC_CLIENT_SECRET: 'fixture', SOLVED_AC_REDIRECT_URI: origin + '/api/auth/solved-ac/callback' };
    t.after(() => { process.env = previous; });
    t.mock.method(pg.Pool.prototype, 'query', async sql => ({
      rows: [sql.includes('FROM member_sessions') ? { solved_ac_id: '5' } : { allowed: true, daily_limit: 50 }],
    }));
    for (const fixture of phase2EvaluationFixtures) {
      const body = JSON.stringify(fixtureInput(fixture));
      const scores = [];
      const reasons = [];
      for (let i = 0; i < 3; i++) {
        const response = await POST(new Request(origin + '/api/code-evaluation', {
          method: 'POST', body, headers: { origin, cookie: 'ksc-session=' + 'a'.repeat(43) },
        }));
        assert.equal(response.status, 200);
        const scored = await response.json();
        scores.push(scored.score);
        reasons.push(scored.deductions.map(item => [item.category, item.reason]));
      }
      t.diagnostic(JSON.stringify({ name: fixture.label, scores, spread: Math.max(...scores) - Math.min(...scores), reasons }));
    }
  });
