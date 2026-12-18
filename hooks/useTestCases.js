'use client';

import { useMemo, useState } from 'react';
import { matchExampleIndex } from '../lib/exampleComparison.js';
import { batchView, recordSingle, caseResult, runBatch } from '../lib/testBatch.js';
import { testOutcome } from '../lib/learning.js';
import { addTestCase, customCase, problemCases, removeTestCase } from '../lib/testCases.js';

const empty = new Map();

export function useTestCases(initialCases, problem, target, runner, unavailable, onComplete) {
  const { problemId } = target;
  const key = problemId || 'standalone';
  const { activeRun, start, isCurrentTarget } = runner;
  const [testCases, setTestCases] = useState(initialCases ?? {});
  const [results, setResults] = useState(() => new Map());
  const records = results.get(problemId) ?? empty;
  const cases = useMemo(() => problemCases(problem, testCases), [problem, testCases]);
  const view = useMemo(() => batchView(cases, records, target), [cases, records, target]);

  // 실행 결과는 문제별로 메모리에만 보관하고 사용자 테스트와 반례만 저장합니다.
  function setRecords(next) {
    setResults(previous => new Map(previous).set(problemId, next));
  }

  function addCase(value) {
    const item = customCase(value);
    if (!isCurrentTarget() || !item || activeRun) return false;
    setTestCases(previous => addTestCase(previous, key, item));
    return true;
  }
  function removeCase(id) {
    if (activeRun || !testCases[key]?.some(item => item.id === id)) return;
    setTestCases(previous => removeTestCase(previous, key, id));
    const next = new Map(records);
    next.delete(id);
    setRecords(next);
  }

  function runSingle(inputText, sample) {
    // problemCases keeps the problem's examples first, in their original order.
    const item = cases[matchExampleIndex(problem, inputText, sample)];
    if (!item) return runner.runSingle(inputText, sample);
    return runner.runSingle(inputText, sample, {
      caseId: item.id,
      onResult(output) {
        setRecords(recordSingle(records, item, output));
      },
    });
  }

  function runTests(retry) {
    const queue = retry ? view.failed : cases;
    if (!queue.length) return;
    return start('batch', async ({ signal, execute, ownsRun }) => {
      const results = await runBatch(target, queue, signal, execute, updates => {
        if (ownsRun()) setRecords(retry ? new Map([...records, ...updates]) : updates);
      });
      if (ownsRun() && !signal.aborted) onComplete?.(problem, testOutcome(results));
    });
  }

  async function runCounterexample(value) {
    const item = customCase(value);
    if (item?.source !== 'ai') return caseResult(value, 'error', '반례 형식을 확인해 주세요.');
    const result = await start('counterexample', async ({ signal, execute, ownsRun }) => {
      // Keep the evaluation anchor while the dialog runs a suggestion. A not-yet-added
      // suggestion becomes visible only when its exact case is added to the list.
      const updates = await runBatch(target, [item], signal, execute, () => {});
      if (ownsRun() && !signal.aborted) {
        setRecords(new Map([...records, ...updates]));
        onComplete?.(problem, testOutcome(updates));
      }
      return updates.get(item.id).result;
    });
    return {
      ...(result ?? caseResult(item, 'error', unavailable || '현재 실행을 마친 뒤 다시 시도해 주세요.')),
      stale: !isCurrentTarget(),
    };
  }

  // A later batch or retry supersedes the single result for that ID.
  const single = runner.execution;
  const execution = single?.caseId && records.get(single.caseId)?.output !== single ? null : single;
  return {
    execution, runSingle, testCases, cases, addCase, removeCase,
    batchExecution: view.execution, batchResults: view.batchResults, runCounterexample,
    panel: {
      cases, results: view.results, running: Boolean(activeRun), runUnavailableReason: unavailable,
      onRunAll: () => runTests(false), onRetryFailed: () => runTests(true), batchRunning: activeRun?.kind === 'batch',
    },
  };
}
