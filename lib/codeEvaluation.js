import { runnableLanguages } from './codeRunner.js';
import { exampleOutputsMatch } from './exampleComparison.js';
import { imagesFromProblem, problemImages } from './problemImages.js';
import { judgeCase } from './testBatch.js';
import { counterexampleBasis } from './testCases.js';

export const codeEvaluationModel = 'gpt-6-luna';
export const codeEvaluationVersion = 3;
export const codeEvaluationPoints = Object.freeze({ execution: 25, logic: 45, efficiency: 20, clarity: 10 });
export const maxEvaluationCodeLength = 100000;
const statuses = ['success', 'compile_error', 'runtime_error', 'timeout', 'unavailable'];
const outputLimit = 12000;
const perfectComments = [
  '코드가 이미 할 일을 다 했네요. 이제 커피 한 잔 하시죠!',
  '군더더기가 없어서 개선할 점을 찾다가 제가 먼저 퇴근했어요.',
  '딱 필요한 만큼만 썼네요. 이 코드에 다이어트는 필요 없어요!',
  '고칠 곳을 찾으려고 돋보기까지 꺼냈는데, 이번엔 넣어둘게요.',
  '코드가 너무 깔끔해서 제 코멘트가 제일 길어질 뻔했어요.',
];

export function perfectEvaluationComment(seed) {
  let hash = 0;
  for (const char of seed) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  return perfectComments[hash % perfectComments.length];
}

export function canEvaluateRun(run, { filename, code, revision, problemId, language }) {
  return Boolean(run?.problemId && statuses.includes(run.status) && run.filename === filename
    && (!language || run.language === language)
    && run.code === code && run.revision === revision && run.problemId === problemId);
}

function excerpt(value, limit) {
  if (typeof value !== 'string') return '';
  return value.length <= limit ? value : value.slice(0, limit) + '\n[이후 생략]';
}

// Only complete pairs are compared. Never infer a pass from a flag or a shortened string.
export function evaluationRows(results) {
  if (!Array.isArray(results)) return [];
  const rows = [];
  const ids = new Set();
  for (const row of results) {
    if (!row || row.stale || typeof row.id !== 'string' || !row.id || ids.has(row.id)
      || !['example', 'user', 'ai', 'single'].includes(row.source) || typeof row.input !== 'string'
      || !['passed', 'failed', 'error', 'unverified'].includes(row.status)) continue;
    const expected = typeof row.expected === 'string' ? row.expected : null;
    const verified = row.verified === true && expected !== null;
    const actual = typeof row.actual === 'string' ? row.actual : null;
    if (actual === null && row.status !== 'error') continue;
    ids.add(row.id);
    const status = row.status === 'error' ? 'error' : !verified || row.status === 'unverified' ? 'unverified'
      : exampleOutputsMatch(actual, expected) ? 'passed' : 'failed';
    rows.push({ id: row.id, source: row.source, input: row.input, expected, verified, actual, status,
      error: status === 'error' ? excerpt(row.error?.message ?? row.error, 1500) : '' });
  }
  return rows;
}

// Keep the request and model context bounded without ever comparing truncated output.
function boundedRows(rows) {
  let budget = 60000;
  const selected = new Set();
  // Reserve room for failures first, but retain the original test order in the report.
  const priority = { error: 0, failed: 1, passed: 2, unverified: 3 };
  for (const row of [...rows].sort((a, b) => priority[a.status] - priority[b.status])) {
    if (selected.size === 100) break;
    const size = JSON.stringify(row).length;
    if (size > budget) continue;
    selected.add(row);
    budget -= size;
  }
  return rows.filter(row => selected.has(row));
}

// Only coalesce identical evidence. Repeated stdin can produce different output,
// and a later manual run must never rewrite several case IDs at once.
function withDirectRun(rows, run, result, comparison) {
  if (!rows.length || result.fromBatch || !result.run || !canEvaluateRun(result.run, run)) return rows;
  if (result.caseId && rows.some(row => row.id === result.caseId)) return rows;
  if (result.status === 'success' && rows.some(row => row.input === run.inputText
    && row.status !== 'error' && row.actual === (result.stdout ?? '')
    && (!comparison || (row.verified && row.expected === comparison.expected)))) return rows;
  let id = 'single';
  const ids = new Set(rows.map(row => row.id));
  while (ids.has(id)) id += ':';
  const direct = judgeCase({
    id, source: 'single', input: run.inputText,
    expected: comparison?.expected ?? null, verified: typeof comparison?.expected === 'string',
  }, result);
  return [...rows, ...evaluationRows([direct])];
}

export function evaluationInput(run, problem, result, batchResults = [], caseCount = 0) {
  const comparison = result.comparison;
  const stdout = result.stdout ?? '';
  const { images, incomplete } = imagesFromProblem(problem);
  const current = evaluationRows(batchResults);
  const rows = withDirectRun(current, run, result, comparison);
  const covered = current.length + (comparison && !current.some(row => row.id === `example:${run.problemId}:${comparison.number}`) ? 1 : 0);
  const missingRuns = Math.max(0, caseCount - covered);
  const batch = boundedRows(rows);
  const missing = [];
  if (incomplete) missing.push('images');
  if (missingRuns || rows.length !== batch.length || batchResults.length !== current.length || rows.some(row => row.error.length > 1500)
    || (!rows.length && ([run.inputText, stdout, result.stderr, result.compilerOutput, comparison?.expected]
      .some(text => text?.length > outputLimit) || result.message?.length > 1000))) missing.push('execution');
  return {
    language: run.language,
    code: run.code,
    input: rows.length ? '' : excerpt(run.inputText, outputLimit),
    batch, missing, missingRuns, omitted: rows.length - batch.length,
    problem: {
      id: run.problemId, title: excerpt(problem.title, 250), description: excerpt(problem.problemText, 18000),
      input: excerpt(problem.inputText, 4000), output: excerpt(problem.outputText, 4000),
      timeLimit: excerpt(problem.statistics?.timeLimit, 120), memoryLimit: excerpt(problem.statistics?.memoryLimit, 120),
      images, contextLimited: missing.length > 0,
    },
    execution: rows.length ? { status: 'batch', stdout: '' } : {
      status: result.status, stdout: excerpt(stdout, outputLimit), stderr: excerpt(result.stderr, outputLimit),
      compilerOutput: excerpt(result.compilerOutput, outputLimit), message: excerpt(result.message, 1000),
    },
    sample: !rows.length && comparison && stdout.length <= outputLimit && comparison.expected.length <= outputLimit
      ? { number: comparison.number, expected: comparison.expected } : null,
  };
}

export async function evaluationKey(input, run, execution) {
  if (!globalThis.crypto?.subtle || input.omitted) return null;
  const single = input.execution.status !== 'batch' && [run.inputText, execution.stdout, execution.stderr,
    execution.compilerOutput, execution.comparison?.expected];
  const data = JSON.stringify([codeEvaluationVersion, 'boundary-review-1', codeEvaluationModel, codeEvaluationPoints, run.filename, input, single]);
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const missingImpact = {
  description: '문제 본문이 부족해 풀이가 요구사항을 충족하는지 판단하기 어려워요.',
  constraints: '입력 조건이나 제약이 부족해 경계값과 최대 연산량 판단이 제한돼요.',
  output: '출력 조건이 부족해 형식과 예외 처리를 확인하기 어려워요.',
  limits: '시간 또는 메모리 제한이 없어 효율 판단이 제한돼요.',
  images: '그림 일부를 읽지 못해 그림에 담긴 조건은 로직 평가에서 빠졌어요.',
  execution: '실행 자료가 없거나 일부만 전달돼 실행 점수와 로직 판단에 반영할 수 있는 사례가 제한돼요.',
  expected: '확인된 기대 출력이 없는 실행은 정답 여부를 판정할 수 없어요.',
};

export function parseEvaluationInput(value) {
  const { language, code, problem, execution, sample } = value ?? {};
  if (!runnableLanguages.includes(language) || typeof code !== 'string' || !code.trim() || code.length > maxEvaluationCodeLength
    || typeof problem?.id !== 'string' || !/^[1-9]\d{0,8}$/.test(problem.id)
    || typeof problem.title !== 'string' || !problem.title.trim() || typeof problem.description !== 'string'
    || ![...statuses, 'batch'].includes(execution?.status) || typeof execution.stdout !== 'string'
    || typeof value.input !== 'string') return null;
  if (value.batch != null && (!Array.isArray(value.batch) || (value.batch.length && execution.status !== 'batch'))) return null;
  const batch = boundedRows(evaluationRows(value.batch));
  const missing = new Set(Object.keys(missingImpact).filter(key => Array.isArray(value.missing) && value.missing.includes(key)));
  if (execution.status === 'unavailable') {
    if (language === 'python' || value.input || execution.stdout || execution.stderr || execution.compilerOutput || execution.message || sample) return null;
    missing.add('execution');
  }
  if (!problem.description.trim() || problem.description.length > 18000) missing.add('description');
  if (!excerpt(problem.input, 4000).trim() || problem.input.length > 4000) missing.add('constraints');
  if (!excerpt(problem.output, 4000).trim() || problem.output.length > 4000) missing.add('output');
  if (!excerpt(problem.timeLimit, 120).trim() || !excerpt(problem.memoryLimit, 120).trim()) missing.add('limits');
  if (value.missingRuns || value.omitted || batch.length !== (value.batch?.length ?? 0) || (execution.status === 'batch' && !batch.length)
    || [value.input, execution.stdout, execution.stderr, execution.compilerOutput].some(text => text?.length > outputLimit))
    missing.add('execution');
  const matchedSample = execution.status === 'success' && Number.isSafeInteger(sample?.number) && sample.number > 0
    && typeof sample.expected === 'string' && sample.expected.length <= outputLimit && execution.stdout.length <= outputLimit
    ? { number: sample.number, expected: sample.expected, matches: exampleOutputsMatch(execution.stdout, sample.expected) }
    : null;
  const images = problemImages(problem.images);
  if (Array.isArray(problem.images) && images.length < problem.images.length) missing.add('images');
  if (batch.some(row => !row.verified || row.status === 'unverified') || (!batch.length && execution.status === 'success' && !matchedSample))
    missing.add('expected');
  return {
    language, code, input: excerpt(value.input, outputLimit + 20),
    batch, missing: [...missing],
    problem: { id: problem.id, title: excerpt(problem.title, 270), description: excerpt(problem.description, 18020),
      input: excerpt(problem.input, 4020), output: excerpt(problem.output, 4020),
      timeLimit: excerpt(problem.timeLimit, 120), memoryLimit: excerpt(problem.memoryLimit, 120), images,
      contextLimited: problem.contextLimited === true || missing.size > 0 },
    execution: { status: execution.status, stdout: excerpt(execution.stdout, outputLimit + 20),
      stderr: excerpt(execution.stderr, outputLimit + 20), compilerOutput: excerpt(execution.compilerOutput, outputLimit + 20),
      message: excerpt(execution.message, 1020) },
    sample: matchedSample,
  };
}

export function evaluationTotals(rows) {
  const totals = { example: { passed: 0, total: 0 }, extra: { passed: 0, total: 0 }, unverified: 0 };
  for (const row of rows) {
    if (row.status === 'unverified' || row.verified === false) { totals.unverified++; continue; }
    const group = row.source === 'example' ? totals.example : totals.extra;
    group.total++;
    if (row.status === 'passed') group.passed++;
  }
  return totals;
}

// The model can suggest an answer but cannot certify its own suggestion, even after running it.
export function counterexampleCase(proposal, problem, rows, id) {
  if (!proposal) return null;
  const { input, expected } = proposal;
  const basis = counterexampleBasis(proposal, problem, rows);
  return { test: { id, source: 'ai', input, expected, verified: Boolean(basis) }, basis };
}

export function suggestedCase(proposal) {
  if (typeof proposal?.input !== 'string' || proposal.input.length > 4000
    || !(proposal.expected === null || (typeof proposal.expected === 'string' && proposal.expected.length <= 4000))) return null;
  return { input: proposal.input, expected: proposal.expected, reason: excerpt(proposal.reason, 300) };
}

// Bound the extra context separately from scoring evidence. Also check the full
// untruncated list on the client before running a suggestion.
export function excludedInputs(inputs) {
  const result = [];
  let remaining = 16000;
  for (const input of new Set(inputs)) {
    if (typeof input !== 'string' || input.length > Math.min(4000, remaining)) continue;
    result.push(input);
    remaining -= input.length;
    if (result.length >= 100) break;
  }
  return result;
}

export function duplicateInput(input, known) {
  return known.some(text => typeof text === 'string' && exampleOutputsMatch(text, input));
}

function executionScore(input) {
  if (input.execution.status === 'unavailable') return { points: null, evidence: 'unavailable' };
  const rows = input.batch ?? [];
  const failed = rows.findIndex(row => row.status === 'failed');
  const error = rows.findIndex(row => row.status === 'error');
  const passed = rows.some(row => row.status === 'passed');
  if (rows.length) {
    if (error >= 0) return { points: 0, evidence: 'error', index: error };
    if (failed >= 0) return { points: 5, evidence: 'mismatch', index: failed };
    if (passed) return { points: codeEvaluationPoints.execution, evidence: 'match' };
    return { points: 15, evidence: 'success', index: 0 };
  }
  if (input.execution.status === 'batch') return { points: 0, evidence: 'batch', index: null };
  if (input.execution.status !== 'success') return { points: 0, evidence: input.execution.status, index: 0 };
  if (!input.sample) return { points: 15, evidence: 'success', index: 0 };
  return input.sample.matches ? { points: codeEvaluationPoints.execution, evidence: 'match' }
    : { points: 5, evidence: 'mismatch', index: 0 };
}

export function scoreEvaluation(input, review) {
  const logicReview = [0, 10, 20, 35, 45].includes(review?.logic) ? review.logic : null;
  const efficiencyReview = [0, 5, 10, 20].includes(review?.efficiency) ? review.efficiency : null;
  const clarity = [0, 5, 10].includes(review?.clarity) ? review.clarity : null;
  if ([logicReview, efficiencyReview, clarity].includes(null)) return null;

  const outcome = executionScore(input);
  const mismatch = input.batch?.length ? input.batch.findIndex(row => row.status === 'failed')
    : input.sample?.matches === false ? 0 : -1;
  const hasLogicFailure = review.finding === 'material_error' || mismatch >= 0;
  const logic = review.finding === 'fixed_output' ? Math.min(logicReview, 10)
    : hasLogicFailure ? Math.min(logicReview, 20) : logicReview;
  const efficiency = logic <= 10 ? 0 : logic <= 20 ? Math.min(efficiencyReview, 10) : efficiencyReview;
  const execution = outcome.points;
  const comment = (value, fallback) => typeof value === 'string' && value.trim()
    ? value.trim().replace(/\s+/g, ' ').slice(0, 160) : fallback;
  const executionAdvice = {
    compile_error: '컴파일 메시지의 첫 오류부터 잡아봐요. 첫 단추가 제일 중요하니까요!',
    runtime_error: '표준 오류가 가리키는 줄부터 살펴봐요. 범인은 그 근처에 있어요.',
    timeout: '반복 횟수와 입력 크기를 다시 확인해봐요. 시간 제한은 기다려주지 않거든요!',
  };
  const score = (execution ?? 0) + logic + efficiency + clarity;
  const fallbackImprovement = mismatch >= 0 ? '테스트의 기대 출력과 내 출력을 한 줄씩 대조해봐요.'
    : outcome.evidence === 'error' ? '실행 근거에서 오류가 발생한 입력과 오류 메시지를 확인해 보세요.'
    : executionAdvice[input.execution.status] ?? (score === 100
      ? perfectEvaluationComment(`${input.problem.id}:${input.language}:${input.code}`)
      : logic <= 20 ? '문제의 입력 조건과 경계값부터 하나씩 확인해봐요.'
        : input.problem.contextLimited ? '누락된 문제 조건까지 확인해봐요.'
          : '확인한 범위에서는 뚜렷한 개선점을 찾지 못했어요.');
  const points = { execution, logic, efficiency, clarity };
  const reasons = {
    execution: execution === 15 ? '실행은 끝났지만 기대 출력이 확인되지 않아 15점입니다.'
      : execution === 5 ? '기대 출력과 다른 결과가 있어 5점입니다.'
        : outcome.evidence === 'batch' ? '평가 가능한 실행 자료가 없어 0점입니다.' : '실행이 정상적으로 끝나지 않아 0점입니다.',
    logic: review.finding === 'fixed_output' ? '입력과 무관한 고정 출력으로 로직은 최대 10점입니다.'
      : mismatch >= 0 ? '검증된 기대 출력과 달라 로직은 최대 20점입니다.'
        : review.finding === 'material_error' ? 'AI가 로직 오류를 지적해 최대 20점입니다.' : '',
    efficiency: logic <= 10 ? '로직이 10점 이하여서 효율은 0점입니다.'
      : logic <= 20 ? '로직이 20점 이하여서 효율은 최대 10점입니다.' : '',
  };
  const lineCount = input.code.split('\n').length;
  const deductions = [];
  for (const [category, max] of Object.entries(codeEvaluationPoints)) {
    if (points[category] === max || points[category] === null) continue;
    const detail = category === 'execution' ? null : review[category + 'Evidence'];
    const line = Number.isInteger(detail?.line) && detail.line > 0 && detail.line <= lineCount ? detail.line : null;
    const testIndex = category === 'execution' ? outcome.index
      : mismatch >= 0 && (category === 'logic' || (category === 'efficiency' && logic <= 20)) ? mismatch : null;
    const reason = [reasons[category], comment(detail?.reason, '')].filter(Boolean).join(' ');
    deductions.push({ category, amount: max - points[category], line, testIndex,
      reason: reason || comment(review.improvement, '구체적인 감점 사유를 확인하지 못했어요.') });
  }
  return {
    version: codeEvaluationVersion,
    score,
    points, deductions,
    analysis: {
      logic: comment(review.logicEvidence?.reason, '로직 설명 없음'),
      time: comment(review.time, '판단 보류'), space: comment(review.space, '판단 보류'),
      limits: comment(review.limits, '제한 내 실행 여부를 판단하기 어려워요.'),
    },
    counterexample: suggestedCase(review.counterexample),
    strength: comment(review.strength, '시작이 중요한 거지~ 도전하는 사람이 아름다워요!'),
    improvement: comment(review.improvement, fallbackImprovement),
    evidence: outcome.evidence,
    missing: input.missing ?? [],
    contextLimited: input.problem.contextLimited === true,
  };
}

export function isCodeEvaluationResult(value) {
  const codeOnly = value?.evidence === 'unavailable';
  if (codeOnly && (value.points?.execution !== null || !Array.isArray(value.missing) || !value.missing.includes('execution'))) return false;
  return value?.version === codeEvaluationVersion && Number.isInteger(value.score) && value.score >= 0 && value.score <= 100
    && typeof value.strength === 'string' && typeof value.improvement === 'string'
    && ['match', 'mismatch', 'error', 'batch', ...statuses].includes(value.evidence)
    && Array.isArray(value.missing) && value.missing.every(key => Object.hasOwn(missingImpact, key))
    && ['logic', 'time', 'space', 'limits'].every(key => typeof value.analysis?.[key] === 'string')
    && (value.counterexample === null || (suggestedCase(value.counterexample) !== null && typeof value.counterexample.reason === 'string'))
    && Array.isArray(value.deductions) && value.deductions.every(item => typeof item?.reason === 'string'
      && Object.hasOwn(codeEvaluationPoints, item.category) && item.amount > 0 && value.points?.[item.category] !== null
      && item.amount === codeEvaluationPoints[item.category] - value.points?.[item.category]
      && (item.line === null || (Number.isInteger(item.line) && item.line > 0))
      && (item.testIndex === null || (Number.isInteger(item.testIndex) && item.testIndex >= 0)))
    && new Set(value.deductions.map(item => item.category)).size === value.deductions.length
    && value.deductions.reduce((sum, item) => sum + item.amount, 0) === (codeOnly ? 75 : 100) - value.score
    && typeof value.contextLimited === 'boolean' && Object.entries(codeEvaluationPoints).every(([key, max]) =>
      (codeOnly && key === 'execution') || (Number.isInteger(value.points?.[key]) && value.points[key] >= 0 && value.points[key] <= max))
    && value.score === Object.keys(codeEvaluationPoints).reduce((total, key) => total + value.points[key], 0);
}
