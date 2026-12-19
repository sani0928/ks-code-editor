'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PiCaretRightBold, PiCheckCircleBold, PiMagnifyingGlassBold, PiPlayBold, PiPlusBold, PiQuestionBold,
  PiTargetBold, PiThumbsUpBold, PiWarningBold, PiXBold, PiXCircleBold,
} from 'react-icons/pi';
import {
  codeEvaluationPoints, counterexampleCase, evaluationInput, evaluationKey, evaluationRows, evaluationTotals,
  duplicateInput, excludedInputs, isCodeEvaluationResult, missingImpact, suggestedCase,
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

function ConfirmedFailures({ view }) {
  const failures = (view.allRows ?? view.rows ?? []).filter(row => failureStatuses.has(row.status));
  if (!failures.length) return null;
  return <section className="evaluation-failures">
    <strong>실행에서 확인된 실패·오류 {failures.length}건</strong>
    {failures.map((row, i) => <details key={row.id} className="evaluation-row" open={i === 0}>
      <summary><PiCaretRightBold aria-hidden="true" /><strong>사례 {i + 1}</strong>
        <span>{sourceLabels[row.source]}</span><TestStatus status={row.status} /></summary>
      <TestOutput row={row} />
    </details>)}
  </section>;
}

function Counterexample({ view, onAdd, onRun, dailyUsage }) {
  const [proposal, setProposal] = useState(view.result?.counterexample ?? null);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState('');
  const [outcome, setOutcome] = useState(null);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const remote = view.input.language !== 'python';
  const [automatic, setAutomatic] = useState(!remote);
  const request = useRef(null);
  const seen = useRef([]);
  useEffect(() => () => request.current?.abort(), []);
  const rows = view.allRows ?? view.rows;
  const candidate = item => counterexampleCase(item, view.problem, rows, item.id ?? view.caseId);
  const { test, basis } = proposal ? candidate(proposal) : {};
  const duplicate = proposal && duplicateInput(proposal.input, view.known ?? rows.map(row => row.input));
  const exhausted = dailyUsage?.usage?.remaining === 0;

  async function execute(item) {
    setBusy('run');
    setMessage('');
    setOutcome(null);
    const result = await onRun(item);
    if (result?.stale || result?.id !== item.id || result.input !== item.input || result.expected !== item.expected)
      throw new Error('코드가 변경됐거나 실행 결과를 확인할 수 없어요. 다시 실행해 주세요.');
    if (result.status === 'cancelled') return setMessage('실행을 중지했어요.');
    const [row] = evaluationRows([{ ...result, ...item }]);
    if (!row) throw new Error('실행 결과를 확인할 수 없어요.');
    setOutcome(row);
  }

  async function search() {
    if (request.current || busy || !onRun || exhausted) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy('search');
    setFeedback('');
    try {
      const known = [...(proposal ? [proposal.input] : []), ...seen.current, ...(view.known ?? [])];
      const response = await fetch('/api/code-evaluation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...view.input, mode: 'counterexample', excludeInputs: excludedInputs(known) }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (data.code === 'DAILY_LIMIT') dailyUsage.markExhausted(data.quota);
        throw new Error(data.error || '반례를 찾지 못했어요. 다시 시도해 주세요.');
      }
      const next = suggestedCase(data.counterexample);
      if (data.duplicate || (next && duplicateInput(next.input, known)))
        return setFeedback('이미 확인한 입력과 같아 새로 실행하지 않았어요.');
      if (!next) return setFeedback('새로운 반례를 찾지 못했어요. 정답을 보장하지는 않아요.');
      if (proposal) seen.current = [proposal.input, ...seen.current].slice(0, 100);
      next.id = 'ai:' + crypto.randomUUID();
      setProposal(next);
      setOutcome(null);
      setAdded(false);
      setMessage('');
      if (automatic) await execute(candidate(next).test);
    } catch (error) {
      setFeedback(controller.signal.aborted ? '반례 찾기를 중지했어요.' :
        error.name === 'TimeoutError' ? '반례 찾기 시간이 초과됐어요.' : error.message);
    } finally {
      request.current = null;
      setBusy('');
      void dailyUsage.refresh();
    }
  }

  async function perform(action) {
    setMessage('');
    try {
      if (action === 'add') {
        setBusy('add');
        if (await onAdd(test) === false) throw new Error('테스트를 추가하지 못했어요.');
        setAdded(true);
      } else await execute(test);
    } catch (error) {
      setMessage(error?.message || '다시 시도해 주세요.');
    } finally {
      setBusy('');
    }
  }

  return <section className="evaluation-proposal">
    <div className="evaluation-search">
      <strong>경계값과 예외 조건 탐색</strong>
      <p className="evaluation-note">찾기 1회당 AI 한도 1회를 사용해요. {remote
        ? '실행하면 원격 실행 1회가 집계되며 중지해도 사용량이 발생할 수 있어요.'
        : 'Python은 이 브라우저에서 실행해요.'}</p>
      <div className="evaluation-actions">
        {busy === 'search'
          ? <button type="button" onClick={() => request.current?.abort()}>찾기 중지</button>
          : <button type="button" onClick={search} disabled={!!busy || !onRun || exhausted}>
            <PiMagnifyingGlassBold aria-hidden="true" />{proposal ? '다른 반례 찾기' : '반례 찾기'}
          </button>}
        <label><input type="checkbox" disabled={!!busy} checked={automatic}
          onChange={event => setAutomatic(event.target.checked)} /> 새 반례 자동 실행</label>
      </div>
      <div role="status">{busy === 'search' ? '중복되지 않는 반례를 찾고 있어요…' : feedback || (exhausted && '오늘의 AI 사용 한도를 모두 사용했어요.')}</div>
    </div>
    {proposal && <>
      <strong>AI 제안 · {outcome ? '실행 완료' : busy === 'run' ? '실행 중' : '미실행'}</strong>
      <p>{proposal.reason}</p>
      {duplicate && <p className="evaluation-note">기존 예제 또는 테스트와 같은 입력이에요.</p>}
      <p className="evaluation-note">{basis ? `기대 출력 확인 · ${basis}와 일치` : '기대 출력 확인 필요 · AI 추정은 통과나 오답으로 집계하지 않아요.'}</p>
      <TestOutput row={outcome ?? test} />
      <div className="evaluation-actions">
        <button type="button" disabled={!onRun || !!busy} onClick={() => perform('run')}>
          <PiPlayBold aria-hidden="true" />{busy === 'run' ? '실행 중' : '현재 코드로 실행'}
        </button>
        <button type="button" disabled={!onAdd || !!busy || added || duplicate} onClick={() => perform('add')}>
          <PiPlusBold aria-hidden="true" />{added ? '테스트에 추가됨' : '테스트에 추가'}
        </button>
      </div>
      <div role="status">
        {message && <p>{message}</p>}
        {outcome && <>
          <TestStatus status={outcome.status}>{outcome.status === 'failed' && '반례 확인 · 실제 출력 불일치'}</TestStatus>
          {outcome.status === 'unverified' && outcome.expected !== null && <p>{exampleOutputsMatch(outcome.actual, outcome.expected)
            ? 'AI 예상과 실제 출력이 같아요.' : 'AI 예상과 실제 출력이 달라요. 문제 조건으로 기대 출력을 확인해 주세요.'}</p>}
          <p className="evaluation-note">이 실행으로 평가 점수는 바뀌지 않아요.</p>
        </>}
      </div>
    </>}
    <ConfirmedFailures view={view} />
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

function EvaluationDetails({ view, onAdd, onRun, onRecord, dailyUsage }) {
  const [selected, setSelected] = useState(0);
  const details = useRef(null);
  const tabs = [
    ['실행 근거', <RunEvidence key="runs" view={view} onRecord={onRecord} />],
    ['AI 분석', <Analysis key="analysis" view={view} />],
  ];
  if (view.result.deductions.length) tabs.push(['감점 근거', <Deductions key="deductions" view={view} />]);
  tabs.push([view.result.counterexample ? 'AI 반례' : '반례 찾기',
    <Counterexample key="proposal" view={view} onAdd={onAdd} onRun={onRun} dailyUsage={dailyUsage} />]);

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

export function EvaluationDialog({ view, close, retry, onStopCounterexample, onAdd, onRun, onRecordMistake, dailyUsage }) {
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
          <h2 id="code-evaluation-title">{view.searchOnly ? '반례 찾기' : '옜다평가'}</h2>
          <p>문제 {problem.problemId}번 · {title} / {filename}</p>
        </div>
        {onStopCounterexample && <button type="button" onClick={onStopCounterexample}>반례 중지</button>}
        <button type="button" aria-label="닫기" onClick={() => dialog.current.close()}><PiXBold aria-hidden="true" /></button>
      </header>
      <div className="code-evaluation-content">
        {view.searchOnly ? <Counterexample view={view} onAdd={onAdd} onRun={onRun} dailyUsage={dailyUsage} /> : result ? <>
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
          <EvaluationDetails view={view} onAdd={onAdd} onRun={onRun} dailyUsage={dailyUsage} onRecord={onRecordMistake && record} />
        </> : error ? <>
          <p role="alert">{error}</p>
          <ConfirmedFailures view={view} />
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

function EvaluationControl({ accountId, problem, execution, unavailableReason, dailyUsage, batchResults = [], caseCount, cases = [],
  onAddCounterexample, onRunCounterexample, onStopCounterexample, onRecordMistake }) {
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  const unavailable = Boolean(unavailableReason || !accountId || !problem || !execution?.run
    || String(problem.problemId) !== execution.run.problemId);
  useEffect(() => () => request.current?.abort(), []);

  async function evaluate(searchOnly = false) {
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
      const rows = evidenceRows(input);
      const allRows = batchResults.length ? evaluationRows(batchResults) : rows;
      const known = [...(problem.sampleInputs ?? []), ...cases.map(item => item.input), ...allRows.map(row => row.input)];
      const evidence = { ...context, execution, input, rows, known, allRows };
      if (searchOnly) {
        setView({ ...evidence, searchOnly: true });
        return;
      }
      input.excludeInputs = excludedInputs(known);
      const key = await evaluationKey(input, run, execution).catch(() => null);
      if (controller.signal.aborted) return;
      const snapshot = { ...evidence, caseId: 'ai:' + (key || Date.now()),
        history: evaluationHistory(accountId, problem.problemId, key) };
      const cached = key && loadCodeEvaluation(accountId, key);
      if (cached) {
        setView({ ...snapshot, result: cached, fromCache: true });
        return;
      }
      if (dailyUsage.usage?.remaining === 0) {
        setView({ ...evidence, error: '오늘의 AI 사용 한도를 모두 사용했어요.', quota: true });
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
        setView({ ...evidence, error: result?.error || '평가 서버가 응답하지 않았어요. 다시 시도해 주세요.', quota });
      } else if (isCodeEvaluationResult(result)) {
        if (key && !(input.problem.images.length && result.missing.includes('images'))) saveCodeEvaluation(accountId, key, result, problem.problemId);
        setView({ ...snapshot, result });
      } else {
        throw new Error('평가 결과를 읽지 못했습니다. 다시 시도해 주세요.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setView({ ...context, allRows: evaluationRows(batchResults),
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
      <button type="button" className="execution-evaluation" disabled={unavailable || pending} onClick={() => evaluate()}>
        옜다평가
      </button>
      <button type="button" className="execution-find-case" aria-label="반례 찾기" title={unavailableReason || '평가 없이 반례 찾기'}
        disabled={unavailable || pending} onClick={() => evaluate(true)}>
        <PiMagnifyingGlassBold aria-hidden="true" /><span>반례 찾기</span>
      </button>
    </span>
    {/* The terminal is hidden when a narrow viewport switches to the code view. */}
    {open && view && (!view.input || view.input.code === execution?.run?.code) && createPortal(
      <EvaluationDialog view={view} dailyUsage={dailyUsage} close={() => { onStopCounterexample?.(); setOpen(false); }}
        onRecordMistake={onRecordMistake}
        onStopCounterexample={onStopCounterexample} onAdd={unavailable ? undefined : onAddCounterexample} onRun={unavailable ? undefined : onRunCounterexample}
        retry={view.error && !view.quota && !pending && !unavailable ? () => evaluate() : undefined} />, document.body)}
  </>;
}
