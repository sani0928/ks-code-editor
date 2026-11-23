import { runnableLanguages } from './codeRunner.js';
import { exampleOutputsMatch } from './exampleComparison.js';
import { imagesFromProblem, problemImages } from './problemImages.js';

export const codeEvaluationModel = 'gpt-6-luna';
export const codeEvaluationVersion = 2;
export const codeEvaluationPoints = { execution: 25, logic: 45, efficiency: 20, clarity: 10 };
export const maxEvaluationCodeLength = 100000;
const statuses = ['success', 'compile_error', 'runtime_error', 'timeout'];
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

export function canEvaluateRun(run, { filename, code, revision, problemId }) {
  return Boolean(run?.problemId && statuses.includes(run.status) && run.filename === filename
    && run.code === code && run.revision === revision && run.problemId === problemId);
}

function excerpt(value, limit) {
  if (typeof value !== 'string') return '';
  return value.length <= limit ? value : value.slice(0, limit) + '\n[이후 생략]';
}

export function evaluationInput(run, problem, result) {
  const comparison = result.comparison;
  const stdout = result.stdout ?? '';
  const { images, incomplete } = imagesFromProblem(problem);
  return {
    language: run.language,
    code: run.code,
    input: excerpt(run.inputText, outputLimit),
    problem: {
      id: run.problemId, title: excerpt(problem.title, 250), description: excerpt(problem.problemText, 18000),
      input: excerpt(problem.inputText, 4000), output: excerpt(problem.outputText, 4000),
      timeLimit: excerpt(problem.statistics?.timeLimit, 120), memoryLimit: excerpt(problem.statistics?.memoryLimit, 120),
      images, contextLimited: incomplete || (problem.problemText?.length ?? 0) > 18000
        || (problem.inputText?.length ?? 0) > 4000 || (problem.outputText?.length ?? 0) > 4000,
    },
    execution: {
      status: result.status, stdout: excerpt(stdout, outputLimit), stderr: excerpt(result.stderr, outputLimit),
      compilerOutput: excerpt(result.compilerOutput, outputLimit), message: excerpt(result.message, 1000),
    },
    sample: comparison && stdout.length <= outputLimit && comparison.expected.length <= outputLimit
      ? { number: comparison.number, expected: comparison.expected } : null,
  };
}

export async function evaluationKey(input, run, execution) {
  if (!globalThis.crypto?.subtle) return null;
  const data = JSON.stringify([codeEvaluationVersion, codeEvaluationModel, input, run.inputText,
    execution.stdout, execution.stderr, execution.compilerOutput, execution.comparison?.expected]);
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function parseEvaluationInput(value) {
  const { language, code, problem, execution, sample } = value ?? {};
  if (!runnableLanguages.includes(language) || typeof code !== 'string' || !code.trim() || code.length > maxEvaluationCodeLength
    || typeof problem?.id !== 'string' || !/^[1-9]\d{0,8}$/.test(problem.id)
    || typeof problem.title !== 'string' || !problem.title.trim() || typeof problem.description !== 'string'
    || !statuses.includes(execution?.status) || typeof execution.stdout !== 'string'
    || typeof value.input !== 'string') return null;
  const matchedSample = execution.status === 'success' && Number.isSafeInteger(sample?.number) && sample.number > 0
    && typeof sample.expected === 'string' && sample.expected.length <= outputLimit && execution.stdout.length <= outputLimit
    ? { number: sample.number, expected: sample.expected, matches: exampleOutputsMatch(execution.stdout, sample.expected) }
    : null;
  const images = problemImages(problem.images);
  return {
    language, code, input: excerpt(value.input, outputLimit + 20),
    problem: { id: problem.id, title: excerpt(problem.title, 270), description: excerpt(problem.description, 18020),
      input: excerpt(problem.input, 4020), output: excerpt(problem.output, 4020),
      timeLimit: excerpt(problem.timeLimit, 120), memoryLimit: excerpt(problem.memoryLimit, 120), images,
      contextLimited: problem.contextLimited === true || (Array.isArray(problem.images) && images.length < problem.images.length)
        || problem.description.length > 18020
        || (typeof problem.input === 'string' && problem.input.length > 4020)
        || (typeof problem.output === 'string' && problem.output.length > 4020) },
    execution: { status: execution.status, stdout: excerpt(execution.stdout, outputLimit + 20),
      stderr: excerpt(execution.stderr, outputLimit + 20), compilerOutput: excerpt(execution.compilerOutput, outputLimit + 20),
      message: excerpt(execution.message, 1020) },
    sample: matchedSample,
  };
}

export function scoreEvaluation(input, review) {
  const logicReview = [0, 10, 20, 35, 45].includes(review?.logic) ? review.logic : null;
  const efficiencyReview = [0, 5, 10, 20].includes(review?.efficiency) ? review.efficiency : null;
  const clarity = [0, 5, 10].includes(review?.clarity) ? review.clarity : null;
  if ([logicReview, efficiencyReview, clarity].includes(null)) return null;

  const hasLogicFailure = review.finding === 'material_error' || input.sample?.matches === false;
  const logic = review.finding === 'fixed_output' ? Math.min(logicReview, 10)
    : hasLogicFailure ? Math.min(logicReview, 20) : logicReview;
  const efficiency = logic <= 10 ? 0 : logic <= 20 ? Math.min(efficiencyReview, 10) : efficiencyReview;
  let execution = 0;
  if (input.execution.status === 'success') {
    execution = input.sample ? (input.sample.matches ? codeEvaluationPoints.execution : 5) : 15;
  }
  const comment = (value, fallback) => typeof value === 'string' && value.trim()
    ? value.trim().replace(/\s+/g, ' ').slice(0, 160) : fallback;
  const executionAdvice = {
    compile_error: '컴파일 메시지의 첫 오류부터 잡아봐요. 첫 단추가 제일 중요하니까요!',
    runtime_error: '표준 오류가 가리키는 줄부터 살펴봐요. 범인은 그 근처에 있어요.',
    timeout: '반복 횟수와 입력 크기를 다시 확인해봐요. 시간 제한은 기다려주지 않거든요!',
  };
  const score = execution + logic + efficiency + clarity;
  const fallbackImprovement = input.sample?.matches === false ? '예제의 기대 출력과 내 출력을 한 줄씩 대조해봐요.'
    : executionAdvice[input.execution.status] ?? (score === 100
      ? perfectEvaluationComment(`${input.problem.id}:${input.language}:${input.code}`)
      : logic <= 20 ? '문제의 입력 조건과 경계값부터 하나씩 확인해봐요.'
        : input.problem.contextLimited ? '누락된 문제 조건까지 확인해봐요.'
          : '확인한 범위에서는 뚜렷한 개선점을 찾지 못했어요.');
  return {
    score,
    points: { execution, logic, efficiency, clarity },
    strength: comment(review.strength, '시작이 중요한 거지~ 도전하는 사람이 아름다워요!'),
    improvement: comment(review.improvement, fallbackImprovement),
    evidence: input.sample ? (input.sample.matches ? 'match' : 'mismatch') : input.execution.status,
    contextLimited: input.problem.contextLimited === true,
  };
}

export function isCodeEvaluationResult(value) {
  return Number.isInteger(value?.score) && value.score >= 0 && value.score <= 100
    && typeof value.strength === 'string' && typeof value.improvement === 'string'
    && ['match', 'mismatch', ...statuses].includes(value.evidence)
    && typeof value.contextLimited === 'boolean' && Object.entries(codeEvaluationPoints).every(([key, max]) =>
      Number.isInteger(value.points?.[key]) && value.points[key] >= 0 && value.points[key] <= max)
    && value.score === Object.keys(codeEvaluationPoints).reduce((total, key) => total + value.points[key], 0);
}
