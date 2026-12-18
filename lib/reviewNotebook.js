import { evaluationRows } from './codeEvaluation.js';
import { compareExample, exampleOutputsMatch } from './exampleComparison.js';

const runStatuses = new Set(['success', 'compile_error', 'runtime_error', 'timeout']);

// Keep the full run, even if the evaluation request had to shorten stdin/stdout.
export function directEvidence(problem, execution) {
  const run = execution?.run;
  if (!run?.problemId || String(problem?.problemId) !== String(run.problemId)
    || execution.fromBatch || !runStatuses.has(execution.status)) return null;
  const actual = execution.stdout ?? '';
  const comparison = execution.comparison ?? compareExample(problem, run.inputText, actual, run.sample);
  const expected = comparison?.expected ?? null;
  const status = execution.status !== 'success' ? 'error' : expected == null ? 'unverified'
    : exampleOutputsMatch(actual, expected) ? 'passed' : 'failed';
  return { input: run.inputText, actual, expected, verified: expected !== null, status,
    error: execution.compilerOutput || execution.stderr || execution.message || execution.status };
}

export function batchEvidence(problem, execution, batchResults) {
  if (!execution?.run?.problemId || String(problem?.problemId) !== String(execution.run.problemId)) return [];
  return evaluationRows(batchResults);
}

export function reviewAttempt(problem, run, row, evaluation) {
  const expected = row.verified && row.status !== 'unverified' ? row.expected : null;
  const outcome = row.status === 'error' ? 'failed' : expected == null ? 'unverified'
    : exampleOutputsMatch(row.actual, expected) ? 'passed' : 'failed';
  const feedback = [
    row.status === 'error' && row.error,
    evaluation && `옜다평가 ${evaluation.score}점 · 백준 채점 미확인`,
    evaluation?.improvement,
    ...(evaluation?.deductions ?? []).map(item => item.reason),
    evaluation?.strength && `좋은 점 · ${evaluation.strength}`,
  ].filter(Boolean);
  return {
    id: crypto.randomUUID(), at: new Date().toISOString(),
    problemId: String(run.problemId), title: problem.title, tags: [...(problem.tags ?? [])],
    fileName: run.filename, language: run.language, code: run.code,
    input: row.input, actual: row.actual ?? '', expected, outcome,
    feedback: [...new Set(feedback)].join('\n'),
  };
}

export function reviewDay(offset = 0, now = Date.now()) {
  return new Date(now + (9 + offset * 24) * 3600000).toISOString().slice(0, 10);
}

export function appendReviewAttempt(review, draft) {
  const { problemId, title, tags, ...attempt } = draft;
  if (review && (String(review.problemId) !== String(problemId)
    || review.attempts.some(item => item.id === attempt.id))) return review;
  const original = review ?? {
    id: draft.id, problemId, title, tags, memo: '', dueDate: reviewDay(3), attempts: [],
  };
  return { ...original, attempts: [...original.attempts, attempt] };
}
