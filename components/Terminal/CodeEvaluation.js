'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PiCaretRightBold, PiCheckCircleBold, PiPlayBold, PiPlusBold, PiQuestionBold,
  PiTargetBold, PiThumbsUpBold, PiWarningBold, PiXBold, PiXCircleBold,
} from 'react-icons/pi';
import {
  codeEvaluationPoints, counterexampleCase, evaluationInput, evaluationKey, evaluationRows, evaluationTotals,
  isCodeEvaluationResult, missingImpact,
} from '../../lib/codeEvaluation';
import { evaluationHistory, loadCodeEvaluation, saveCodeEvaluation } from '../../lib/storage';
import { exampleOutputsMatch, firstDiffLine } from '../../lib/exampleComparison';
import { directEvidence, reviewAttempt } from '../../lib/reviewNotebook';

const statusLabels = {
  passed: '통과', failed: '불일치', error: '실행 오류', unverified: '기대 출력 확인 필요',
  compile_error: '컴파일 오류',
  runtime_error: '실행 오류',
  timeout: '실행 시간 초과',
};
const sourceLabels = { example: '백준 예제', user: '사용자 테스트', ai: 'AI 제안', single: '직접 입력' };
const pointLabels = { execution: '실행', logic: '로직', efficiency: '효율', clarity: '가독성' };
const failureStatuses = new Set(['failed', 'error', 'compile_error', 'runtime_error', 'timeout']);

function evidenceRows(input) {
  if (input.execution.status === 'batch') return input.batch;
  const { execution, sample } = input;
  const status = execution.status !== 'success' ? execution.status
    : !sample ? 'unverified' : exampleOutputsMatch(execution.stdout, sample.expected) ? 'passed' : 'failed';
  return [{ id: 'single', source: sample ? 'example' : 'single', input: input.input, status,
    expected: sample?.expected ?? null, actual: execution.stdout,
    error: execution.compilerOutput || execution.stderr || execution.message }];
}

function TestStatus({ status, children }) {
  const Icon = status === 'passed' ? PiCheckCircleBold : status === 'failed' ? PiXCircleBold
    : status === 'unverified' ? PiQuestionBold : PiWarningBold;
  return <span className="evaluation-status" data-verdict={status}>
    <Icon aria-hidden="true" />{children || statusLabels[status]}
  </span>;
}

function TestOutput({ row }) {
  const diff = row.status === 'failed' ? firstDiffLine(row.actual, row.expected) : null;
  return <dl className="evaluation-output">
    <div><dt>입력</dt><dd><pre>{row.input || '(빈 입력)'}</pre></dd></div>
    <div><dt>기대 출력</dt><dd><pre>{row.expected === null ? '미제공' : row.expected || '(빈 출력)'}</pre></dd></div>
    {row.actual !== undefined && <div><dt>실제 출력{diff && <span data-verdict="failed"> · 첫 차이 {diff}행</span>}</dt><dd>
      <pre data-verdict={row.status}>{row.actual === null ? '없음' : row.actual || '(빈 출력)'}</pre>
    </dd></div>}
    {row.error && <div className="evaluation-error"><dt>오류 메시지</dt><dd><pre>{row.error}</pre></dd></div>}
  </dl>;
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

  return <section className="evaluation-proposal">
    <p>{view.result.counterexample.reason}</p>
    <p className="evaluation-note">{basis ? `기대 출력 확인 · ${basis}와 일치` : '기대 출력 확인 필요 · 실행해도 통과로 집계하지 않아요.'}</p>
    <TestOutput row={outcome ?? test} />
    <div className="evaluation-actions">
      <button type="button" disabled={!onRun || !!busy} onClick={() => perform('run')}>
        <PiPlayBold aria-hidden="true" />{busy === 'run' ? '실행 중' : '현재 코드로 실행'}
      </button>
      <button type="button" disabled={!onAdd || !!busy || added} onClick={() => perform('add')}>
        {added ? <PiCheckCircleBold aria-hidden="true" /> : <PiPlusBold aria-hidden="true" />}
        {added ? '테스트에 추가됨' : '테스트에 추가'}
      </button>
    </div>
    <div role="status">
      {message && <p>{message}</p>}
      {outcome && <>
        <TestStatus status={outcome.status}>{outcome.status === 'failed' && '반례 확인 · 실제 출력 불일치'}</TestStatus>
        <p className="evaluation-note">이번 실행은 위 평가 점수에 포함되지 않았어요.</p>
      </>}
    </div>
  </section>;
}

function RunEvidence({ view: { input, rows }, onRecord }) {
  const [failuresOnly, setFailuresOnly] = useState(false);
  const { example, extra, unverified } = evaluationTotals(rows);
  const failures = rows.filter(row => failureStatuses.has(row.status)).length;
  return <>
    <div className="evaluation-totals">
      {input.execution.status === 'batch' && <>
        <span>예제 {example.passed}/{example.total} 통과</span>
        <span>추가 테스트 {extra.passed}/{extra.total} 통과</span>
      </>}
      {failures > 0 && failures < rows.length &&
        <label><input type="checkbox" checked={failuresOnly} onChange={event => setFailuresOnly(event.target.checked)} />
          실패·오류만 ({failures})</label>}
    </div>
    {input.missingRuns > 0 && <p className="evaluation-note">부분 평가 · 현재 코드에서 평가할 수 있는 실행 결과가 없는 테스트 {input.missingRuns}건을 제외했어요.</p>}
    {input.omitted > 0 && <p className="evaluation-note">부분 평가 · 전송 한도를 넘어 {input.omitted}건을 점수와 아래 집계에서 제외했어요.</p>}
    {unverified > 0 && <p className="evaluation-note">기대 출력 미확인 {unverified}건은 통과 집계에서 제외했어요.</p>}
    {rows.map((row, index) => <details className="evaluation-row" key={row.id}
      hidden={failuresOnly && !failureStatuses.has(row.status)}>
      <summary>
        <PiCaretRightBold aria-hidden="true" />
        <strong>테스트 {index + 1}</strong>
        <span>{sourceLabels[row.source]}</span>
        <TestStatus status={row.status} />
      </summary>
      <TestOutput row={row} />
      {onRecord && <div className="evaluation-actions">
        <button type="button" onClick={() => onRecord(row)}>테스트 {index + 1} 오답 기록 · 평가 포함</button>
      </div>}
    </details>)}
  </>;
}

function Analysis({ view: { result, input } }) {
  const { timeLimit, memoryLimit } = input.problem;
  const { logic, time, space, limits } = result.analysis;
  return <dl className="evaluation-analysis">
    <div><dt>로직</dt><dd>{logic}</dd></div>
    <div><dt>시간 복잡도</dt><dd>{time}</dd></div>
    <div><dt>공간 복잡도</dt><dd>{space}</dd></div>
    <div><dt>문제 제한</dt><dd>시간 {timeLimit || '미확인'} · 메모리 {memoryLimit || '미확인'}</dd></div>
    <div><dt>제한 해석</dt><dd>{limits}</dd></div>
  </dl>;
}

function Deductions({ view: { input, rows, result } }) {
  const lines = input.code.split('\n');
  return result.deductions.map((item, index) => {
    const row = rows[item.testIndex];
    return <details className="evaluation-row" key={item.category} open={index === 0}>
      <summary>
        <PiCaretRightBold aria-hidden="true" />
        <strong>{pointLabels[item.category]}</strong>
        <span>{row && `테스트 ${item.testIndex + 1}`}{row && item.line && ' · '}{item.line && `${item.line}행`}</span>
        <strong data-verdict="failed">−{item.amount}점</strong>
      </summary>
      <p>{item.reason}</p>
      {row && <>
        <TestStatus status={row.status} />
        <TestOutput row={row} />
      </>}
      {item.line ? <pre>{item.line}행 · {lines[item.line - 1]}</pre> : !row && <pre>{input.code}</pre>}
    </details>;
  });
}

function EvaluationDetails({ view, onAdd, onRun, onRecord }) {
  const [selected, setSelected] = useState(0);
  const details = useRef(null);
  const tabs = [
    ['실행 근거', <RunEvidence key="runs" view={view} onRecord={onRecord} />],
    ['AI 분석', <Analysis key="analysis" view={view} />],
  ];
  if (view.result.deductions.length) tabs.push(['감점 근거', <Deductions key="deductions" view={view} />]);
  if (view.result.counterexample) tabs.push(['AI 반례', <Counterexample key="proposal" view={view} onAdd={onAdd} onRun={onRun} />]);

  function select(index) {
    const group = details.current;
    const content = group.parentElement;
    const offset = group.getBoundingClientRect().top - content.getBoundingClientRect().top;
    if (offset < 0) content.scrollTop += offset;
    setSelected(index);
  }

  function navigate(event) {
    const next = { ArrowRight: (selected + 1) % tabs.length, ArrowLeft: (selected + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.children[next].focus();
    select(next);
  }

  return <div ref={details} className="evaluation-details">
    <div role="tablist" aria-label="평가 상세" onKeyDown={navigate}>
      {tabs.map(([label], index) => <button key={label} type="button" role="tab"
        id={`evaluation-tab-${index}`} aria-controls={`evaluation-panel-${index}`}
        aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
        onClick={() => select(index)}>{label}</button>)}
    </div>
    {tabs.map(([label, panel], index) => <div key={label} role="tabpanel" tabIndex={0}
      id={`evaluation-panel-${index}`} aria-labelledby={`evaluation-tab-${index}`} hidden={selected !== index}>
      {panel}
    </div>)}
  </div>;
}

function scoreBand(score) {
  if (score >= 90) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 40) return 'fair';
  return 'low';
}

function ScoreHistory({ history, result }) {
  if (!history?.length) return null;
  const change = result.score - history[0].result.score;
  return <details className="evaluation-history">
    <summary>이전 평가 비교 · 직전 대비 {change > 0 ? '+' : ''}{change}점</summary>
    <div>
      <table>
        <thead><tr><th>평가일</th>{Object.values(pointLabels).map(label => <th key={label}>{label}</th>)}<th>총점</th></tr></thead>
        <tbody>{[{ result }, ...history].map(({ key, at, result: row }) => <tr key={key || 'now'}>
          <th scope="row">{at ? new Date(at).toLocaleDateString('ko-KR') : '현재'}</th>
          {Object.keys(pointLabels).map(field => <td key={field}>{row.points[field]}</td>)}
          <td><strong>{row.score}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>같은 문제의 이전 평가입니다. 실행한 테스트와 제공 자료에 따라 점수가 달라질 수 있어요.</p>
  </details>;
}

export function EvaluationDialog({ view, close, retry, onStopCounterexample, onAdd, onRun, onRecordMistake }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);

  const { filename, problem, result, fromCache, error } = view;
  function record(row) {
    const evidence = view.input.execution.status === 'batch' ? row : directEvidence(problem, view.execution);
    if (!evidence) return;
    const attempt = reviewAttempt(problem, view.execution.run, evidence, result);
    dialog.current.close();
    onRecordMistake(attempt);
  }
  const title = problem.title.replace(/\b([A-Za-z])\s*\+\s*(?=[A-Za-z]\b)/g, '$1 + ');
  return (
    <dialog ref={dialog} className="code-evaluation-dialog" aria-labelledby="code-evaluation-title" onClose={close}>
      <header>
        <div>
          <h2 id="code-evaluation-title">옜다평가</h2>
          <p>문제 {problem.problemId}번 · {title} / {filename}</p>
        </div>
        {onStopCounterexample && <button type="button" onClick={onStopCounterexample}>반례 중지</button>}
        <button type="button" aria-label="닫기" onClick={() => dialog.current.close()}><PiXBold aria-hidden="true" /></button>
      </header>
      <div className="code-evaluation-content">
        {result ? <>
          <div className="evaluation-summary" role="status">
            <div>
              <strong data-score-band={scoreBand(result.score)}>{result.score}<small> / 100점</small></strong>
              <p>백준 채점 미확인</p>
              <p>평가 기준 v{result.version}{fromCache && ' · 저장된 평가'}</p>
            </div>
            <dl className="evaluation-points">
              {Object.entries(codeEvaluationPoints).map(([key, max]) => <div key={key}>
                <dt>{pointLabels[key]}</dt>
                <dd>
                  <span aria-hidden="true"><span style={{ width: `${result.points[key] / max * 100}%` }} /></span>
                  <strong>{result.points[key]}</strong><small> / {max}</small>
                </dd>
              </div>)}
            </dl>
          </div>
          <ScoreHistory history={view.history} result={result} />
          <dl className="evaluation-feedback">
            <div><dt><PiTargetBold aria-hidden="true" />{result.score === 100 ? '한마디' : '먼저 고칠 점'}</dt><dd>{result.improvement}</dd></div>
            <div><dt><PiThumbsUpBold aria-hidden="true" />좋은 점</dt><dd>{result.strength}</dd></div>
          </dl>
          {result.missing.length > 0 && <details className="evaluation-missing">
            <summary><PiCaretRightBold aria-hidden="true" />평가에 빠진 자료와 영향 ({result.missing.length})</summary>
            {result.missing.map(key => <p key={key}>{missingImpact[key]}</p>)}
          </details>}
          {onRecordMistake && view.rows.length > 0 && <p className="evaluation-note">
            실행 근거에서 테스트를 펼치면 평가와 함께 오답노트에 기록할 수 있어요.
          </p>}
          <EvaluationDetails view={view} onAdd={onAdd} onRun={onRun} onRecord={onRecordMistake && record} />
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
  onAddCounterexample, onRunCounterexample, onStopCounterexample, onRecordMistake }) {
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
      const snapshot = { ...context, execution, input, rows: evidenceRows(input), caseId: 'ai:' + (key || Date.now()),
        history: evaluationHistory(accountId, problem.problemId, key) };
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
        if (key && !(input.problem.images.length && result.missing.includes('images'))) saveCodeEvaluation(accountId, key, result, problem.problemId);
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
    {/* The terminal is hidden when a narrow viewport switches to the code view. */}
    {open && view && (!view.input || view.input.code === execution?.run?.code) && createPortal(
      <EvaluationDialog view={view} close={() => setOpen(false)}
        onRecordMistake={onRecordMistake}
        onStopCounterexample={onStopCounterexample} onAdd={unavailable ? undefined : onAddCounterexample} onRun={unavailable ? undefined : onRunCounterexample}
        retry={view.error && !view.quota && !pending && !unavailable ? evaluate : undefined} />, document.body)}
  </>;
}
