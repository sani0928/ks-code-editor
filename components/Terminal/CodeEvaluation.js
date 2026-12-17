'use client';

import { useEffect, useRef, useState } from 'react';
import {
  codeEvaluationPoints, counterexampleCase, evaluationInput, evaluationKey, evaluationRows, evaluationTotals,
  isCodeEvaluationResult, missingImpact,
} from '../../lib/codeEvaluation';
import { loadCodeEvaluation, saveCodeEvaluation } from '../../lib/storage';
import { exampleOutputsMatch } from '../../lib/exampleComparison';

const statusLabels = {
  passed: '통과', failed: '불일치', error: '실행 오류', unverified: '기대 출력 확인 필요',
  compile_error: '컴파일 오류',
  runtime_error: '실행 오류',
  timeout: '실행 시간 초과',
};
const sourceLabels = { example: '백준 예제', user: '사용자 테스트', ai: 'AI 제안', single: '직접 입력' };
const pointLabels = { execution: '실행', logic: '로직', efficiency: '효율', clarity: '가독성' };
const block = { margin: '.4rem 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '10rem', overflow: 'auto' };

function evidenceRows(input) {
  if (input.execution.status === 'batch') return input.batch;
  const { execution, sample } = input;
  const status = execution.status !== 'success' ? execution.status
    : !sample ? 'unverified' : exampleOutputsMatch(execution.stdout, sample.expected) ? 'passed' : 'failed';
  return [{ id: 'single', source: sample ? 'example' : 'single', input: input.input, status,
    expected: sample?.expected ?? null, actual: execution.stdout,
    error: execution.compilerOutput || execution.stderr || execution.message }];
}

function TestOutput({ row }) {
  return <>
    <pre style={block}>입력{'\n'}{row.input || '(빈 입력)'}</pre>
    <pre style={block}>기대 출력{'\n'}{row.expected === null ? '미제공' : row.expected || '(빈 출력)'}</pre>
    {row.actual !== undefined && <pre style={block}>실제 출력{'\n'}{row.actual === null ? '없음' : row.actual || '(빈 출력)'}</pre>}
    {row.error && <pre style={block}>{row.error}</pre>}
  </>;
}

function Counterexample({ view, onAdd, onRun }) {
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState('');
  const [outcome, setOutcome] = useState(null);
  const [message, setMessage] = useState('');
  const { test, basis } = counterexampleCase(view.result.counterexample, view.problem, view.rows, view.caseId);

  async function perform(action) {
    setBusy(action);
    setMessage('');
    try {
      if (action === 'add') {
        if (await onAdd(test) === false) throw new Error('테스트를 추가하지 못했어요.');
        setAdded(true);
      } else {
        setOutcome(null);
        const result = await onRun(test);
        if (result?.stale || result?.id !== test.id || result.input !== test.input || result.expected !== test.expected)
          throw new Error('현재 코드의 반례 실행 결과를 확인할 수 없어요.');
        if (result.status === 'cancelled') return setMessage('실행을 중지했어요.');
        const [row] = evaluationRows([{ ...result, ...test }]);
        if (!row) throw new Error('실행 결과를 확인할 수 없어요.');
        setOutcome(row);
      }
    } catch (error) {
      setMessage(error?.message || '다시 시도해 주세요.');
    } finally {
      setBusy('');
    }
  }

  return <section>
    <h3>AI 반례 제안</h3>
    <p>{view.result.counterexample.reason}</p>
    <p>{basis ? `기대 출력 확인 · ${basis}와 일치` : '기대 출력 확인 필요 · 실행해도 통과로 집계하지 않아요.'}</p>
    <TestOutput row={outcome ?? test} />
    <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
      <button type="button" disabled={!onAdd || !!busy || added} onClick={() => perform('add')}>
        {added ? '테스트에 추가됨' : '테스트에 추가'}
      </button>
      <button type="button" disabled={!onRun || !!busy} onClick={() => perform('run')}>
        {busy === 'run' ? '실행 중' : '현재 코드로 실행'}
      </button>
    </div>
    <p role="status">{message || (outcome && (outcome.status === 'failed' ? '반례 확인 · 실제 출력 불일치'
      : statusLabels[outcome.status]))}</p>
    {outcome && <p className="code-evaluation-context">이번 실행은 위 평가 점수에 포함되지 않았어요.</p>}
  </section>;
}

function EvaluationDetails({ view, onAdd, onRun }) {
  const { result, rows, input } = view;
  const { example, extra, unverified } = evaluationTotals(rows);
  const lines = input.code.split('\n');
  const { timeLimit, memoryLimit } = input.problem;
  return <>
    <h3>실행 근거</h3>
    {input.missingRuns > 0 && <p>부분 평가 · 현재 코드에서 평가할 수 있는 실행 결과가 없는 테스트 {input.missingRuns}건을 제외했어요.</p>}
    {input.omitted > 0 && <p>부분 평가 · 전송 한도를 넘어 {input.omitted}건을 점수와 아래 집계에서 제외했어요.</p>}
    {input.execution.status === 'batch' && <p>예제 {example.passed}/{example.total} 통과 · 추가 테스트 {extra.passed}/{extra.total} 통과</p>}
    {unverified > 0 && <p>기대 출력 미확인 {unverified}건은 통과 집계에서 제외했어요.</p>}
    {rows.map((row, index) => <details key={row.id} style={{ marginTop: '.45rem' }}>
      <summary style={{ cursor: 'pointer' }}>테스트 {index + 1} · {sourceLabels[row.source]} · {statusLabels[row.status]}</summary>
      <TestOutput row={row} />
    </details>)}
    {result.missing.length > 0 && <section className="code-evaluation-context">
      <h3>평가에 빠진 자료와 영향</h3>
      {result.missing.map(key => <p key={key}>{missingImpact[key]}</p>)}
    </section>}
    <h3>AI 추론</h3>
    <p>{result.analysis.logic}</p>
    <p>시간 {result.analysis.time} · 공간 {result.analysis.space}</p>
    <p>문제 제한 · 시간 {timeLimit || '미확인'} · 메모리 {memoryLimit || '미확인'}</p>
    <p>{result.analysis.limits}</p>
    {result.deductions.length > 0 && <h3>감점 근거</h3>}
    {result.deductions.map(item => <details key={item.category} style={{ overflowWrap: 'anywhere' }}>
      <summary style={{ cursor: 'pointer' }}>{pointLabels[item.category]} −{item.amount}점 · {item.reason}</summary>
      {rows[item.testIndex] && <>
        <p>테스트 {item.testIndex + 1} · {statusLabels[rows[item.testIndex].status]}</p>
        <TestOutput row={rows[item.testIndex]} />
      </>}
      {item.line ? <pre style={block}>{item.line}행 · {lines[item.line - 1]}</pre>
        : !rows[item.testIndex] && <pre style={block}>{input.code}</pre>}
    </details>)}
    {result.counterexample && <Counterexample view={view} onAdd={onAdd} onRun={onRun} />}
  </>;
}

function scoreBand(score) {
  if (score >= 90) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 40) return 'fair';
  return 'low';
}

export function EvaluationDialog({ view, close, retry, onAdd, onRun }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);

  const { filename, problem, result, fromCache, error } = view;
  const title = problem.title.replace(/\b([A-Za-z])\s*\+\s*(?=[A-Za-z]\b)/g, '$1 + ');
  return (
    <dialog ref={dialog} className="code-evaluation-dialog" aria-labelledby="code-evaluation-title" onClose={close}>
      <header>
        <div>
          <h2 id="code-evaluation-title">옜다평가</h2>
          <p>문제 {problem.problemId}번: {title} / {filename}</p>
        </div>
        <button type="button" onClick={() => dialog.current.close()}>닫기</button>
      </header>
      <div className="code-evaluation-content">
        {result ? <>
          <div className="code-evaluation-summary" role="status">
            <strong data-score-band={scoreBand(result.score)}>{result.score}<small> / 100점</small></strong>
            <span>백준 채점 미확인 · 평가 기준 v{result.version}{fromCache && ' · 저장된 평가'}</span>
          </div>
          <dl className="code-evaluation-points">
            <div><dt>실행</dt><dd>{result.points.execution}/{codeEvaluationPoints.execution}</dd></div>
            <div><dt>로직</dt><dd>{result.points.logic}/{codeEvaluationPoints.logic}</dd></div>
            <div><dt>효율</dt><dd>{result.points.efficiency}/{codeEvaluationPoints.efficiency}</dd></div>
            <div><dt>가독성</dt><dd>{result.points.clarity}/{codeEvaluationPoints.clarity}</dd></div>
          </dl>
          <EvaluationDetails view={view} onAdd={onAdd} onRun={onRun} />
          <dl className="code-evaluation-comments">
            <div data-feedback="strength"><dt>좋은 점</dt><dd>{result.strength}</dd></div>
            <div data-feedback="improvement"><dt>개선할 점</dt><dd>{result.improvement}</dd></div>
          </dl>
        </> : error ? <>
          <p role="alert">{error}</p>
          {retry && <button type="button" onClick={retry}>다시 시도</button>}
        </> : <p role="status">코드와 실행 결과를 종합해서 평가중이에요<span className="chat-loading-dots" aria-hidden="true">...</span></p>}
      </div>
    </dialog>
  );
}

export default function CodeEvaluation(props) {
  const { accountId, problem, execution } = props;
  const run = execution?.run;
  const identity = JSON.stringify([accountId, problem?.problemId, run?.filename, run?.revision]);
  return <EvaluationControl key={identity} {...props} />;
}

function EvaluationControl({ accountId, problem, execution, unavailableReason, dailyUsage, batchResults = [], caseCount,
  onAddCounterexample, onRunCounterexample }) {
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  const unavailable = Boolean(unavailableReason || !accountId || !problem || !execution?.run
    || String(problem.problemId) !== execution.run.problemId);
  useEffect(() => () => request.current?.abort(), []);

  async function evaluate() {
    if (unavailable || request.current) return;
    const run = execution.run;
    const context = { filename: run.filename, problem };
    const controller = new AbortController();
    request.current = controller;
    setOpen(true);
    setPending(true);
    setView(context);
    let contactedServer = false;
    try {
      const input = evaluationInput(run, problem, execution, batchResults, caseCount);
      const key = await evaluationKey(input, run, execution).catch(() => null);
      if (controller.signal.aborted) return;
      const snapshot = { ...context, input, rows: evidenceRows(input), caseId: 'ai:' + (key || Date.now()) };
      const cached = key && loadCodeEvaluation(accountId, key);
      if (cached) {
        setView({ ...snapshot, result: cached, fromCache: true });
        return;
      }
      if (dailyUsage.usage?.remaining === 0) {
        setView({ ...context, error: '오늘의 AI 사용 한도를 모두 사용했어요.', quota: true });
        return;
      }
      contactedServer = true;
      const response = await fetch('/api/code-evaluation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      });
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        const quota = result?.code === 'DAILY_LIMIT';
        if (quota) dailyUsage.markExhausted(result.quota);
        setView({ ...context, error: result?.error || '평가 서버가 응답하지 않았어요. 다시 시도해 주세요.', quota });
      } else if (isCodeEvaluationResult(result)) {
        if (key && !(input.problem.images.length && result.missing.includes('images'))) saveCodeEvaluation(accountId, key, result);
        setView({ ...snapshot, result });
      } else {
        throw new Error('평가 결과를 읽지 못했습니다. 다시 시도해 주세요.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setView({ ...context,
        error: error.name === 'TimeoutError' ? '평가 시간이 초과됐습니다.' : error.message || '평가를 가져오지 못했습니다.' });
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(false);
        if (contactedServer) void dailyUsage.refresh();
      }
    }
  }

  return <>
    <span className="execution-evaluation-control" title={unavailableReason || undefined}>
      <button type="button" className="execution-evaluation" disabled={unavailable || pending} onClick={evaluate}>
        옜다평가
      </button>
    </span>
    {open && view && (!view.input || view.input.code === execution?.run?.code) && <EvaluationDialog view={view} close={() => setOpen(false)}
      onAdd={unavailable ? undefined : onAddCounterexample} onRun={unavailable ? undefined : onRunCounterexample}
      retry={view.error && !view.quota && !pending && !unavailable ? evaluate : undefined} />}
  </>;
}
