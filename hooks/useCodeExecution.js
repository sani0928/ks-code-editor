'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { disposePythonWorker, runSnapshot } from '../lib/codeRunner.js';
import { compareExample } from '../lib/exampleComparison.js';
import { stoppedExecution } from '../lib/execution.js';
import { batchView, caseResult, runBatch, sameTarget } from '../lib/testBatch.js';
import { customCase } from '../lib/testCases.js';

export function useCodeExecution(target, problem, cases, unavailable) {
  const [execution, setExecution] = useState(null);
  const [activeRun, setActiveRun] = useState(null);
  const [records, setRecords] = useState(() => new Map());
  const current = useRef(null);
  const latest = useRef(target);
  useLayoutEffect(() => { latest.current = target; }, [target]);
  useEffect(() => () => {
    const previous = current.current;
    current.current = null;
    previous?.controller.abort();
    disposePythonWorker();
  }, []);
  const view = useMemo(() => batchView(cases, records, target), [cases, records, target]);

  function stop() {
    const job = current.current;
    if (!job) return;
    // Abort publishes cancellations synchronously, before a new run can take ownership.
    job.controller.abort();
    current.current = null;
    setActiveRun(null);
    if (job.kind !== 'counterexample') setExecution(stoppedExecution(job.environment));
  }

  function resetProblem() {
    stop();
    setRecords(new Map());
    setExecution(null);
  }

  async function start(kind, work) {
    if (current.current || unavailable || !sameTarget(target, latest.current)) return;
    const environment = target.language === 'python' ? 'python' : 'remote';
    const job = { controller: new AbortController(), kind, environment };
    current.current = job;
    const { signal } = job.controller;
    const phase = value => {
      if (current.current === job) setActiveRun({ kind, environment, phase: value });
    };
    const execute = run => runSnapshot(run, signal, phase);
    if (kind !== 'counterexample') setExecution(null);
    try {
      return await work({ signal, execute, environment, job });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (current.current === job) {
        current.current = null;
        setActiveRun(null);
      }
    }
  }

  function runSingle(inputText) {
    return start('single', async ({ signal, execute, environment }) => {
      const run = { ...target, inputText };
      const output = await execute(run);
      if (signal.aborted) return;
      const comparison = output.status === 'success' ? compareExample(problem, inputText, output.stdout ?? '') : null;
      setExecution({
        ...output, environment, run: { ...run, status: output.status },
        ...(comparison && { comparison: { ...comparison, filename: run.filename, code: run.code } }),
      });
    });
  }

  function runTests(retry) {
    const queue = retry ? view.failed : cases;
    if (!queue.length) return;
    return start('batch', ({ signal, execute, job }) =>
      runBatch(target, queue, signal, execute, updates => {
        if (current.current === job) setRecords(retry ? new Map([...records, ...updates]) : updates);
      }));
  }

  async function runCounterexample(value) {
    const item = customCase(value);
    if (item?.source !== 'ai') return caseResult(value, 'error', '반례 형식을 확인해 주세요.');
    const result = await start('counterexample', async ({ signal, execute, job }) => {
      // Keep the evaluation anchor while the dialog runs a suggestion. A not-yet-added
      // suggestion becomes visible only when its exact case is added to the list.
      const updates = await runBatch(target, [item], signal, execute, () => {});
      if (current.current === job && !signal.aborted) setRecords(new Map([...records, ...updates]));
      return updates.get(item.id).result;
    });
    return {
      ...(result ?? caseResult(item, 'error', unavailable || '현재 실행을 마친 뒤 다시 시도해 주세요.')),
      stale: !sameTarget(target, latest.current),
    };
  }

  function forget(id) {
    setRecords(previous => {
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  }

  return {
    execution, activeRun, runSingle, stop, resetProblem, forget,
    batchExecution: view.execution, batchResults: view.batchResults, runCounterexample,
    panel: {
      cases, results: view.results, running: Boolean(activeRun), runUnavailableReason: unavailable,
      onRunAll: () => runTests(false), onRetryFailed: () => runTests(true), onStop: stop,
    },
  };
}
