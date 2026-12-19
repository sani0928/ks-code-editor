import { judgeCase } from './testBatch.js';

export const learningVersion = 1;
export function unavailableCoverage(now = Date.now()) {
  const to = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  return { status: 'unavailable', from: to.slice(0, 8) + '01', to };
}
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && /^[\w.:-]{1,160}$/.test(value);
const problemNumber = value => ['number', 'string'].includes(typeof value) && /^[1-9]\d{0,8}$/.test(value);
const outcomes = ['passed', 'failed', 'unverified'];

function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
}

export function validInstant(at) {
  return typeof at === 'string' && validDay(at.slice(0, 10))
    && /^.{10}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(at) && Number.isFinite(Date.parse(at));
}

function tagsOf(tags) {
  return Array.isArray(tags) && tags.length <= 64
    && tags.every(tag => typeof tag === 'string' && tag.trim() && tag.length <= 120)
    ? [...new Set(tags.map(tag => tag.trim()))] : null;
}

function normalizeAttempt(value) {
  if (!validId(value?.id) || !validInstant(value.at) || !outcomes.includes(value.outcome)
    || !['fileName', 'language', 'code', 'input', 'feedback'].every(key => typeof value[key] === 'string')
    || !(value.actual === null || typeof value.actual === 'string')
    || !(value.expected === null || typeof value.expected === 'string')) return null;
  const { id, at, fileName, language, code, input, expected, actual, outcome, feedback } = value;
  return { id, at, fileName, language, code, input, expected, actual, outcome, feedback };
}

export function normalizeLearningWrite(body) {
  if (body?.version !== learningVersion || !isObject(body.value)) return null;
  const { kind, value, revision } = body;
  if (kind === 'activity') {
    const { id, problemId, at, kind: action, outcome } = value;
    const tags = tagsOf(value.tags);
    if (!validId(id) || !problemNumber(problemId) || !validInstant(at) || !tags
      || !['test', 'review'].includes(action) || !outcomes.includes(outcome)) return null;
    // Only these fields may leave the editor on automatic completion.
    return { kind, value: { id, problemId: String(problemId), at, tags, kind: action, outcome } };
  }
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647) return null;
  if (kind === 'plan') {
    if ('history' in value || ![undefined, 'undo', 'restart'].includes(body.planAction)) return null;
    return { kind, revision, key: 'plan', value, planAction: body.planAction };
  }
  if (kind !== 'review' || !validId(value.id) || !problemNumber(value.problemId)
    || typeof value.title !== 'string' || typeof value.memo !== 'string' || !validDay(value.dueDate)
    || !Array.isArray(value.attempts) || !value.attempts.length) return null;
  const { id, title, memo, dueDate } = value;
  const tags = tagsOf(value.tags);
  const attempts = value.attempts.map(normalizeAttempt);
  if (!tags || attempts.includes(null) || new Set(attempts.map(item => item.id)).size !== attempts.length) return null;
  const key = String(value.problemId);
  return { kind, revision, key, value: { id, problemId: key, title, memo, dueDate, tags, attempts } };
}

export function testOutcome(records) {
  const results = [...records.values()];
  if (!results.length || results.some(({ output }) => !['success', 'runtime_error', 'compile_error', 'timeout'].includes(output?.status))) return null;
  if (results.some(({ result }) => ['failed', 'error'].includes(result.status))) return 'failed';
  return results.every(({ result }) => result.status === 'passed') ? 'passed' : 'unverified';
}

export function singleOutcome(output, comparison) {
  if (output.status === 'success') return comparison ? (comparison.matches ? 'passed' : 'failed') : 'unverified';
  return ['runtime_error', 'compile_error', 'timeout'].includes(output.status) ? 'failed' : null;
}

export function makeActivity(problem, outcome, kind = 'test') {
  if (!problemNumber(problem?.problemId) || !outcomes.includes(outcome)) return null;
  return {
    id: crypto.randomUUID(), problemId: String(problem.problemId), at: new Date().toISOString(),
    tags: tagsOf(problem.tags) ?? [], kind, outcome,
  };
}

export function retryResult(original, code, output) {
  const result = judgeCase({ input: original.input, expected: original.expected, verified: original.expected !== null }, output);
  return {
    ...original, code, at: new Date().toISOString(), id: crypto.randomUUID(), actual: result.actual,
    outcome: result.status === 'error' ? 'failed' : result.status, feedback: result.error ?? '',
  };
}
