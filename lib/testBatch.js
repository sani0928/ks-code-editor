import { firstDiffLine } from './exampleComparison.js';
import { sameCase } from './testCases.js';

export function sameTarget(a, b) {
  return a.problemId === b.problemId && a.filename === b.filename && a.language === b.language
    && a.revision === b.revision && a.code === b.code;
}

export function caseResult(item, status, error = null) {
  return { ...item, status, actual: null, error, firstDiffLine: null, stale: false };
}

export function judgeCase(item, output) {
  const actual = output.stdout ?? '';
  if (output.status === 'cancelled') return caseResult(item, 'cancelled');
  if (output.status !== 'success') {
    const message = output.compilerOutput || output.stderr || output.message || '코드를 실행하지 못했습니다.';
    return { ...caseResult(item, 'error', message), actual };
  }
  if (!item.verified || item.expected === null) return { ...caseResult(item, 'unverified'), actual };
  const line = firstDiffLine(actual, item.expected);
  return { ...caseResult(item, line === null ? 'passed' : 'failed'), actual, firstDiffLine: line };
}

export function recordSingle(records, item, output) {
  if (output.status === 'cancelled' || output.caseId !== item.id) return records;
  const record = { run: output.run, result: judgeCase(item, output), output };
  return new Map(records).set(item.id, record);
}

export function batchView(cases, records, target) {
  const results = [];
  const batchResults = [];
  const failed = [];
  let execution = null;
  let codeOnly = null;
  for (const item of cases) {
    const record = records.get(item.id);
    if (!record || record.run.problemId !== target.problemId || !sameCase(record.result, item)) continue;
    const { run, result, output } = record;
    const stale = !sameTarget(run, target);
    // Diagnostics belong to the display row only, never to the evaluation payload.
    results.push({ ...result, stale, output, environment: run.language === 'python' ? 'python' : 'remote' });
    // Failed cases can be retried against edited code, while old passes remain visibly stale.
    if (['failed', 'error'].includes(result.status)) failed.push(item);
    // A provider failure is retryable in the panel, but says nothing about the code.
    if (!stale && run.language !== 'python' && output?.status === 'service_error') {
      codeOnly ??= { status: 'unavailable', run: { ...run, inputText: '', status: 'unavailable' } };
    }
    if (stale || !['success', 'compile_error', 'runtime_error', 'timeout'].includes(output?.status)) continue;
    const inputText = run.inputText ?? item.input;
    batchResults.push({ ...result, input: inputText });
    // The evaluation dialog also needs a real run when the user only ran the batch.
    if (!execution) {
      execution = { ...output, fromBatch: true, caseId: item.id, run: { ...run, inputText, status: output.status } };
    }
  }
  return { results, batchResults, failed, execution, evaluation: execution ?? codeOnly };
}

// Input stays in the run snapshot. No editor files or external case objects are mutated.
export async function runBatch(target, cases, signal, execute, publish) {
  const run = { ...target };
  const queue = cases.map(item => ({ ...item }));
  const records = new Map(queue.map(item => [item.id, { run, result: caseResult(item, 'pending') }]));
  const update = (item, result, output) => {
    records.set(item.id, { run, result, output });
    publish(new Map(records));
  };
  const cancel = () => {
    for (const [id, record] of records) {
      if (['pending', 'running'].includes(record.result.status)) {
        records.set(id, { run, result: caseResult(record.result, 'cancelled') });
      }
    }
    publish(new Map(records));
  };
  if (signal.aborted) {
    cancel();
    return records;
  }
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (const item of queue) {
      if (signal.aborted) break;
      update(item, caseResult(item, 'running'));
      let output;
      try {
        output = await execute({ ...run, inputText: item.input }, signal);
      } catch {
        output = { status: 'service_error', message: '실행 환경을 시작하지 못했습니다.' };
      }
      if (signal.aborted) break;
      update(item, judgeCase(item, output), output);
    }
    return records;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
