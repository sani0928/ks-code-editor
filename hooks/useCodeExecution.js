'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { disposePythonWorker, runSnapshot, runnableLanguages } from '../lib/codeRunner.js';
import { compareExample } from '../lib/exampleComparison.js';
import { singleOutcome } from '../lib/learning.js';
import { stoppedExecution } from '../lib/execution.js';
import { sameTarget } from '../lib/testBatch.js';
import { getLanguageFromFile } from '../lib/fileManager.js';
import { firstWorkspaceFile } from '../lib/workspaceSnapshot.js';
import { skeletonCodes } from '../constants/skeletonCode.js';
import { trackConversion } from '../lib/googleTagManager.js';

const runnable = file => Boolean(file) && runnableLanguages.includes(getLanguageFromFile(file));

export function useExecutionTarget(initial, files, activeFile, problemId, restoredTarget) {
  const [codeRevisions, setCodeRevisions] = useState(() => new Map());
  const [last, setLast] = useState(() => {
    const group = initial?.groups?.find(group => group.id === initial.activeGroupId);
    const filename = initial?.lastCodeFile ?? group?.tabs.findLast(runnable)
      ?? initial?.openTabs?.findLast(runnable) ?? firstWorkspaceFile(initial?.files ?? skeletonCodes);
    return { filename, problemId };
  });
  const language = getLanguageFromFile(activeFile || '');
  const activeFileRunnable = runnableLanguages.includes(language);
  const preferred = last.problemId === problemId ? last.filename : restoredTarget ?? last.filename;
  const names = Object.keys(files);
  const keepPreferred = !names.length || (Object.hasOwn(files, preferred) && runnable(preferred));
  const lastCodeFile = activeFileRunnable ? activeFile : keepPreferred ? preferred
    : names.find(runnable) ?? firstWorkspaceFile(files);
  if (lastCodeFile !== last.filename || last.problemId !== problemId) setLast({ filename: lastCodeFile, problemId });
  const codeLanguage = getLanguageFromFile(lastCodeFile);
  const runFilename = activeFileRunnable ? activeFile : lastCodeFile;
  const runLanguage = getLanguageFromFile(runFilename);
  const runCode = files[runFilename] ?? '';
  const revision = codeRevisions.get(`${problemId}:${runFilename}`) ?? 0;
  const target = useMemo(() => ({
    filename: runFilename, language: runLanguage, code: runCode, problemId, revision,
  }), [runFilename, runLanguage, runCode, problemId, revision]);

  function markEdited(filename) {
    if (!runnableLanguages.includes(getLanguageFromFile(filename))) return;
    const key = `${problemId}:${filename}`;
    setCodeRevisions(previous => new Map(previous).set(key, (previous.get(key) ?? 0) + 1));
  }

  function changeTarget(source, name) {
    if (source) markEdited(source);
    if (name) markEdited(name);
    if (source === lastCodeFile && runnable(name)) setLast({ filename: name, problemId });
  }

  return { target, markEdited, changeTarget, lastCodeFile, language, codeLanguage, activeFileRunnable };
}

export function useCodeExecution(target, problem, unavailable, onComplete) {
  const { problemId } = target;
  const [history, setHistory] = useState(() => new Map());
  const [running, setRunning] = useState(null);
  const activeRun = running?.problemId === problemId ? running : null;
  const execution = history.get(problemId) ?? null;
  const current = useRef(null);
  const latest = useRef(target);
  useLayoutEffect(() => { latest.current = target; }, [target]);
  useLayoutEffect(() => {
    // 다른 문제로 이동한 뒤에는 남은 예제나 반례를 계속 실행하지 않습니다.
    const job = current.current;
    if (job && job.problemId !== problemId && job.kind !== 'single') job.controller.abort();
  }, [problemId]);
  useEffect(() => () => {
    const previous = current.current;
    current.current = null;
    previous?.controller.abort();
    disposePythonWorker();
  }, []);

  function setExecution(value) {
    // 단일 실행이 문제 전환 뒤 끝나도 시작한 문제의 기록만 갱신합니다.
    setHistory(previous => new Map(previous).set(problemId, value));
  }

  function stop() {
    const job = current.current;
    if (!job || job.problemId !== problemId) return;
    job.controller.abort();
    current.current = null;
    setRunning(null);
    if (job.kind === 'single') setExecution(stoppedExecution(job.environment));
  }

  function isCurrentTarget() {
    return sameTarget(target, latest.current);
  }

  async function start(kind, work) {
    if (unavailable || !isCurrentTarget() || current.current?.problemId === problemId) return;
    current.current?.controller.abort();
    const environment = target.language === 'python' ? 'python' : 'remote';
    const job = { controller: new AbortController(), kind, environment, problemId };
    current.current = job;
    const { signal } = job.controller;
    const ownsRun = () => current.current === job;
    const phase = value => {
      if (ownsRun()) setRunning({ kind, environment, problemId, phase: value });
    };
    const execute = async run => {
      const output = await runSnapshot(run, signal, phase);
      if (ownsRun() && !signal.aborted && output.status === 'success') trackConversion('first_run');
      return output;
    };
    if (kind === 'single') setExecution(null);
    try {
      return await work({ signal, execute, environment, ownsRun });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (ownsRun()) {
        current.current = null;
        setRunning(null);
      }
    }
  }

  function runSingle(inputText, sample, { caseId, onResult } = {}) {
    return start('single', async ({ signal, execute, environment, ownsRun }) => {
      const run = { ...target, inputText, sample };
      const output = await execute(run);
      if (!ownsRun() || signal.aborted || output.status === 'cancelled') return;
      const comparison = output.status === 'success' ? compareExample(problem, inputText, output.stdout ?? '', sample) : null;
      onComplete?.(problem, singleOutcome(output, comparison));
      const execution = {
        ...output, environment, caseId, run: { ...run, status: output.status },
        ...(comparison && { comparison: { ...comparison, filename: run.filename, code: run.code } }),
      };
      setExecution(execution);
      onResult?.(execution);
    });
  }

  return {
    execution, activeRun, runSingle, stop, start, isCurrentTarget,
    stale: Boolean(execution?.run && !sameTarget(execution.run, target)),
  };
}
