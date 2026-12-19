'use client';

import AiProgress from '../UI/AiProgress.js';
import { fetchWithProgress } from '../../lib/aiProgress';
import Skeleton from '../UI/Skeleton.js';
import { dismissDialog } from '../../lib/dialogMotion';
import { Dialog, Tabs, Switch, Checkbox, IconButton } from '../UI/Controls.js';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  PiCaretRightBold, PiCheckCircleBold, PiPlayBold, PiPlusBold, PiQuestionBold,
  PiTargetBold, PiThumbsUpBold, PiWarningBold, PiXBold, PiXCircleBold,
} from 'react-icons/pi';
import {
  codeEvaluationPoints, counterexampleCase, evaluationInput, evaluationKey, evaluationRows, evaluationTotals,
  duplicateInput, excludedInputs, isCodeEvaluationResult, missingImpact, suggestedCase,
} from '../../lib/codeEvaluation';
import { evaluationHistory, loadCodeEvaluation, saveCodeEvaluation } from '../../lib/storage';
import { exampleOutputsMatch, firstDiffLine } from '../../lib/exampleComparison';
import { directEvidence, reviewAttempt } from '../../lib/reviewNotebook';
import { caseCodeKey, problemCases, rememberCase, replayCase, sharedCaseAdapter, sharedEvidence } from '../../lib/sharedCases';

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
  if (input.execution.status === 'unavailable') return [];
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

function TestOutput({ row, estimated = false }) {
  const diff = row.status === 'failed' ? firstDiffLine(row.actual, row.expected) : null;
  return <dl className="evaluation-output">
    <div><dt>입력</dt><dd><pre>{row.input || '(빈 입력)'}</pre></dd></div>
    <div><dt>{estimated ? 'AI 예상 출력' : '기대 출력'}</dt><dd><pre>{row.expected === null ? '미제공' : row.expected || '(빈 출력)'}</pre></dd></div>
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
    {failures.map((row, i) => <details key={row.id} className="evaluation-row" open={!view.searchOnly && i === 0}>
      <summary><PiCaretRightBold aria-hidden="true" /><strong>사례 {i + 1}</strong>
        <span>{sourceLabels[row.source]}</span><TestStatus status={row.status} /></summary>
      <TestOutput row={row} />
    </details>)}
  </section>;
}

function BoundaryGraphic() {
  return <svg className="boundary-graphic" viewBox="0 0 148 90" aria-hidden="true" fill="none">
    <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path opacity=".45" strokeDasharray="3 5" d="M6 50h132M25 22h94M25 76h94" />
      <path opacity=".55" d="M12 44v12m14-9v6m14-9v12m14-9v6m65-6v6m14-9v12" />
      <rect x="59" y="15" width="56" height="56" rx="12" fill="var(--color-bg-main)" strokeWidth="3" />
      <path d="M74 31h-5v24h5m26 0h5V31h-5" />
      <path d="m87 34 9 9-9 9-9-9z" fill="currentColor" />
      <path d="M44 10v12m-6-6h12m74 8v8m-4-4h8" />
    </g>
  </svg>;
}

function Counterexample({ view, onAdd, onRun, dailyUsage }) {
  const [items, setItems] = useState(view.shared ?? []);
  const initial = view.result?.counterexample;
  const [proposal, setProposal] = useState(() => items.find(e => initial && duplicateInput(e.input, [initial.input])) ?? initial ?? items[0] ?? null);
  const [addedInputs, setAddedInputs] = useState([]);
  const added = proposal && duplicateInput(proposal.input, addedInputs);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState('');
  const [outcome, setOutcome] = useState(() => replayCase(proposal, view.codeKey, view.problem, view.references ?? view.rows));
  const [storageError, setStorageError] = useState(view.storageError);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const remote = view.input.language !== 'python';
  const [automatic, setAutomatic] = useState(!remote);
  const request = useRef(null);
  const seen = useRef([]);
  useEffect(() => () => request.current?.abort(), []);
  const rows = view.references ?? view.allRows ?? view.rows;
  const candidate = item => counterexampleCase(item, view.problem, rows, item.id ?? view.caseId);
  const { test, basis } = proposal ? candidate(proposal) : {};
  const duplicate = proposal && duplicateInput(proposal.input, view.known ?? rows.map(row => row.input));
  const exhausted = dailyUsage?.usage?.remaining === 0;

  function remember(item, row) {
    try {
      const entry = rememberCase(view, item, item.origin ?? 'search', row);
      if (!entry) return item;
      setItems(list => [entry, ...list.filter(e => !duplicateInput(entry.input, [e.input]))].slice(0, 50));
      setProposal(entry);
      setStorageError(false);
      return entry;
    } catch {
      setStorageError(true);
      return item;
    }
  }

  async function execute(item, source) {
    setBusy('run');
    setMessage('');
    setOutcome(null);
    const result = await onRun(item);
    if (result?.stale || result?.id !== item.id || result.input !== item.input || result.expected !== item.expected)
      throw new Error('코드가 변경됐거나 실행 결과를 확인할 수 없어요. 다시 실행해 주세요.');
    if (result.status === 'cancelled') return setMessage('실행을 중지했어요.');
    const [row] = evaluationRows([{ ...result, ...item }]);
    if (!row) throw new Error('실행 결과를 확인할 수 없어요.');
    remember(source, row);
    setOutcome(row);
  }

  async function search() {
    if (request.current || busy || !onRun || exhausted) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress('');
    setBusy('search');
    setFeedback('');
    try {
      const known = [...(proposal ? [proposal.input] : []), ...items.map(e => e.input), ...seen.current, ...(view.known ?? [])];
      const response = await fetchWithProgress('/api/code-evaluation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...view.input, mode: 'counterexample', excludeInputs: excludedInputs(known) }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      }, setProgress);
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
      setMessage('');
      const saved = remember(next);
      setFeedback('새 입력을 찾았어요.');
      if (automatic) await execute(candidate(saved).test, saved);
    } catch (error) {
      setFeedback(controller.signal.aborted ? '탐색을 중지했어요.' :
        error.name === 'TimeoutError' ? '탐색 시간이 초과됐어요.' : error.message);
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
        setAddedInputs(previous => [...previous, test.input]);
      } else await execute(test, proposal);
    } catch (error) {
      setMessage(error?.message || '다시 시도해 주세요.');
    } finally {
      setBusy('');
    }
  }

  const previous = proposal?.codeKey && proposal.codeKey !== view.codeKey;
  return <section className="evaluation-proposal">
    {view.recheckOnly ? <p className="evaluation-search">저장된 입력은 바로 실행할 수 있어요. 새 반례를 찾으려면 전체 테스트를 실행해 주세요.</p> : <div className="evaluation-search">
      {!proposal && <div className="boundary-intro">
        <div><h3>예제에서 놓친 조건을 찾아볼까요?</h3>
          <p>AI가 문제 조건과 코드를 살펴보고, 경계값이나 예외 상황에서 풀이가 틀릴 수 있는 입력을 제안해요.</p>
        </div>
        <BoundaryGraphic />
      </div>}
      <div className="evaluation-actions">
        {busy === 'search'
          ? <button type="button" onClick={() => request.current?.abort()}>탐색 중지</button>
          : <button type="button" onClick={search} disabled={!!busy || !onRun || exhausted}>
            {proposal ? '새 반례 탐색' : '옜다반례'}
          </button>}
        <span className="boundary-cost">AI 한도 1회를 사용해요.</span>
        <label><Switch disabled={!!busy} checked={automatic}
          onChange={event => setAutomatic(event.target.checked)} /> 현재 코드로 자동 실행</label>
      </div>
      {remote && automatic && <p className="evaluation-note">새 입력이 나오면 원격 실행 1회가 집계돼요.</p>}
      <div role="status">{busy === 'search' ? <AiProgress kind="counterexample" text={progress}><Skeleton label="중복되지 않는 반례를 찾고 있어요" /></AiProgress> : feedback || (exhausted && '오늘의 AI 사용 한도를 모두 사용했어요.')}</div>
    </div>}
    {storageError && <p role="alert">반례를 저장하거나 불러오지 못했어요. 브라우저 저장 공간을 확인해 주세요.</p>}
    {items.length > 0 && <label className="evaluation-shared">저장된 반례 · {items.length}
      <select disabled={!!busy} value={proposal?.id ?? ''} onChange={event => {
        const selected = items.find(e => e.id === event.target.value);
        setProposal(selected);
        setOutcome(replayCase(selected, view.codeKey, view.problem, rows));
        setMessage('');
        setFeedback('');
      }}>
        {!items.includes(proposal) && <option value={proposal?.id ?? ''}>현재 제안</option>}
        {items.map((e, i) => <option key={e.id} value={e.id}>
          {i + 1}. {e.origin === 'evaluation' ? '옜다평가' : '옜다반례'} · {e.codeKey === view.codeKey ? '현재 코드' : '이전 코드'} · {e.input.trim().replace(/\s+/g, ' ').slice(0, 42) || '빈 입력'}
        </option>)}
      </select>
    </label>}
    {proposal && <article className="boundary-result">
      <div className="boundary-heading">
        <h3>확인할 조건</h3>
        {outcome ? <TestStatus status={outcome.status}>{outcome.status === 'failed' && '반례 확인 · 실제 출력 불일치'}</TestStatus>
          : <span>{busy === 'run' ? '실행 중' : previous ? '이전 코드 · 재검증 필요' : '미실행'}</span>}
      </div>
      <p>{proposal.reason || '현재 코드로 실행해 출력을 비교해 보세요.'}</p>
      {duplicate && <p className="evaluation-note">기존 예제 또는 테스트와 같은 입력이에요.</p>}
      <TestOutput row={outcome ?? test} estimated={!basis} />
      <div className="boundary-verdict" role="status">
        {outcome?.status === 'unverified' && outcome.expected !== null && <strong>{exampleOutputsMatch(outcome.actual, outcome.expected)
          ? 'AI 예상과 실제 출력이 같아요.' : 'AI 예상과 실제 출력이 달라요.'}</strong>}
        <p>{basis ? `기대 출력 확인 · ${basis}와 일치` : outcome?.status === 'unverified'
          ? '문제 조건에 맞는 출력인지 직접 확인해 주세요.' : '기대 출력 확인 필요 · AI 예상만으로 정답 여부를 판정하지 않아요.'}</p>
        {outcome && !view.searchOnly && <p>이 실행으로 평가 점수는 바뀌지 않아요.</p>}
      </div>
      <div className="evaluation-actions">
        <button type="button" disabled={!onRun || !!busy} onClick={() => perform('run')}>
          <PiPlayBold aria-hidden="true" />{busy === 'run' ? '실행 중' : previous ? '현재 코드로 재검증' : '현재 코드로 실행'}
        </button>
        <button type="button" disabled={!onAdd || !!busy || added || duplicate} onClick={() => perform('add')}>
          <PiPlusBold aria-hidden="true" />{added ? '테스트에 추가됨' : '테스트에 추가'}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </article>}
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
        <label><Checkbox checked={failuresOnly} onChange={event => setFailuresOnly(event.target.checked)} />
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
    ...(view.input.execution.status === 'unavailable' ? [] : [['실행 근거', <RunEvidence key="runs" view={view} onRecord={onRecord} />]]),
    ['AI 분석', <Analysis key="analysis" view={view} />],
  ];
  if (view.result.deductions.length) tabs.push(['감점 근거', <Deductions key="deductions" view={view} />]);
  tabs.push(['옜다반례',
    <Counterexample key="proposal" view={view} onAdd={onAdd} onRun={onRun} dailyUsage={dailyUsage} />]);

  function select(index) {
    const group = details.current;
    const content = group.parentElement;
    const offset = group.getBoundingClientRect().top - content.getBoundingClientRect().top;
    if (offset < 0) content.scrollTop += offset;
    setSelected(index);
  }

  return <div ref={details} className="evaluation-details">
    <Tabs prefix="evaluation" label="평가 상세" tabs={tabs} selected={selected} onSelect={select} />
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
  const codeOnly = view.input?.execution.status === 'unavailable' || view.execution?.status === 'unavailable';
  const maxScore = codeOnly ? 75 : 100;
  function record(row) {
    const evidence = view.input.execution.status === 'batch' ? row : directEvidence(problem, view.execution);
    if (!evidence) return;
    const attempt = reviewAttempt(problem, view.execution.run, evidence, result);
    dialog.current.close();
    onRecordMistake(attempt);
  }
  const title = problem.title.replace(/\b([A-Za-z])\s*\+\s*(?=[A-Za-z]\b)/g, '$1 + ');
  return (
    <Dialog size="wide" ref={dialog} className="code-evaluation-dialog" data-counterexample={view.searchOnly || undefined} aria-labelledby="code-evaluation-title" onCancel={dismissDialog} onClose={close}>
      <header data-window-head="">
        <div>
          <h2 id="code-evaluation-title">{view.searchOnly ? '옜다반례' : '옜다평가'}</h2>
          <p>문제 {problem.problemId}번 · {title} / {filename}</p>
        </div>
        {onStopCounterexample && <button type="button" className="boundary-stop" onClick={onStopCounterexample}>실행 중지</button>}
        <IconButton data-window-close="" label="닫기" onClick={dismissDialog}><PiXBold aria-hidden="true" /></IconButton>
      </header>
      <div className="code-evaluation-content">
        {codeOnly && <p className="evaluation-note">원격 실행 결과가 없어 문제와 코드만 분석해요. {view.searchOnly
          ? '제안한 반례는 실행으로 확인되지 않았어요.' : '실행 25점은 제외하고 75점 만점으로 평가해요.'}</p>}
        {view.searchOnly && view.input ? <Counterexample view={view} onAdd={onAdd} onRun={onRun} dailyUsage={dailyUsage} /> : result ? <>
          <div className="evaluation-summary" role="status">
            <div>
              <strong data-score-band={scoreBand(result.score * 100 / maxScore)}>{result.score}<small> / {maxScore}점</small></strong>
              <p>백준 채점 미확인</p>
              <p>평가 기준 v{result.version}{fromCache && ' · 저장된 평가'}</p>
            </div>
            <dl className="evaluation-points">
              {Object.entries(codeEvaluationPoints).map(([key, max]) => result.points[key] !== null && <div key={key}>
                <dt>{pointLabels[key]}</dt>
                <dd>
                  <span aria-hidden="true"><span style={{ width: `${result.points[key] / max * 100}%` }} /></span>
                  <strong>{result.points[key]}</strong><small> / {max}</small>
                </dd>
              </div>)}
            </dl>
          </div>
          {view.newCase && <p className="evaluation-note">새로운 반례 발견 · 옜다반례 탭에서 확인하세요. 저장된 점수는 그대로예요.</p>}
          <ScoreHistory history={view.history} result={result} />
          <dl className="evaluation-feedback">
            <div><dt><PiTargetBold aria-hidden="true" />{result.score === maxScore ? '한마디' : '먼저 고칠 점'}</dt><dd>{result.improvement}</dd></div>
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
        </> : view.searchOnly ? <Skeleton variant="evaluation" label="저장된 반례 확인 중" />
          : <AiProgress kind="evaluation" text={view.progress}><Skeleton variant="evaluation" label="코드 평가 중" /></AiProgress>}
      </div>
    </Dialog>
  );
}

export default function CodeEvaluation(props) {
  const { accountId, problem, execution } = props;
  const run = props.recheckTarget ?? execution?.run;
  const identity = JSON.stringify([accountId, problem?.problemId, run?.filename, run?.revision]);
  return <EvaluationControl key={identity} {...props} />;
}

function EvaluationControl({ accountId, problem, execution, recheckTarget, running, unavailableReason, dailyUsage, batchResults = [], caseCount, cases = [],
  onAddCounterexample, onRunCounterexample, onStopCounterexample, onRecordMistake }) {
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  const unavailable = Boolean(unavailableReason || !accountId || !problem || !execution?.run
    || String(problem.problemId) !== execution.run.problemId);
  const archive = useMemo(() => sharedCaseAdapter(accountId), [accountId]);
  const canRecheck = useSyncExternalStore(archive.subscribeView, () => {
    if (!accountId || !problem || !recheckTarget || running) return false;
    try { return Boolean(archive.read()?.some(e => e.problemId === String(problem.problemId))); }
    catch { return false; }
  }, () => false);
  useEffect(() => () => request.current?.abort(), []);
  const reasonId = useId();
  const [shownReason, setShownReason] = useState('');
  useEffect(() => {
    if (!shownReason) return;
    const timer = setTimeout(() => setShownReason(''), 4000);
    return () => clearTimeout(timer);
  }, [shownReason]);
  // 비활성 사유는 title 대신 버튼 설명과 눌렀을 때의 안내로 보여 준다.
  const evaluationReason = unavailable ? unavailableReason || '현재 문제에서 이 코드를 실행한 뒤 평가할 수 있어요.' : '';
  const caseReason = unavailable && !canRecheck ? evaluationReason.replace('옜다평가', '옜다반례') : '';

  async function evaluate(searchOnly = false) {
    const recheckOnly = searchOnly && canRecheck;
    if ((unavailable && !recheckOnly) || request.current) return;
    const run = recheckOnly ? recheckTarget : execution.run;
    const context = { filename: run.filename, problem, accountId, recheckOnly, searchOnly };
    const controller = new AbortController();
    request.current = controller;
    setOpen(true);
    setPending(true);
    setView({ ...context, execution });
    let contactedServer = false;
    try {
      let shared = [];
      try {
        context.codeKey = await caseCodeKey(run);
        shared = problemCases(archive.read() ?? [], problem.problemId, context.codeKey);
      } catch { context.storageError = true; }
      if (controller.signal.aborted) return;
      const references = [...cases, ...evaluationRows(batchResults)];
      const extra = searchOnly || execution.status === 'unavailable' ? []
        : sharedEvidence(shared, context.codeKey, problem, references, batchResults);
      const input = recheckOnly ? { language: run.language, code: run.code, execution: { status: 'not_run' } }
        : evaluationInput(run, problem, execution, [...batchResults, ...extra], (caseCount ?? 0) + extra.length);
      const rows = recheckOnly ? [] : evidenceRows(input);
      const allRows = batchResults.length ? evaluationRows(batchResults) : rows;
      const known = [...(problem.sampleInputs ?? []), ...cases.map(item => item.input), ...allRows.map(row => row.input)];
      const evidence = { ...context, execution, input, rows, known, allRows, references, shared };
      if (searchOnly) {
        setView({ ...evidence, searchOnly: true });
        return;
      }
      input.excludeInputs = excludedInputs(known);
      const key = await evaluationKey(input, run, execution).catch(() => null);
      if (controller.signal.aborted) return;
      // Discovery history steers suggestions but must not invalidate an unchanged score.
      input.excludeInputs = excludedInputs([...shared.map(e => e.input), ...known]);
      const snapshot = { ...evidence, caseId: 'ai:' + (key || Date.now()),
        history: evaluationHistory(accountId, problem.problemId, key).filter(entry =>
          (entry.result.evidence === 'unavailable') === (input.execution.status === 'unavailable')) };
      const cached = key && loadCodeEvaluation(accountId, key);
      function showResult(result, fromCache) {
        const item = result.counterexample;
        if (item && !shared.some(e => duplicateInput(item.input, [e.input]))) {
          try {
            const entry = rememberCase(snapshot, item, 'evaluation');
            if (entry) snapshot.shared = [entry, ...shared].slice(0, 50);
          } catch { snapshot.storageError = true; }
        }
        const at = fromCache && evaluationHistory(accountId, problem.problemId, null).find(e => e.key === key)?.at;
        const newCase = at && shared.some(e => e.origin === 'search' && e.codeKey === context.codeKey && e.at > at);
        setView({ ...snapshot, result, fromCache, newCase });
      }
      if (cached) {
        showResult(cached, true);
        return;
      }
      if (dailyUsage.usage?.remaining === 0) {
        setView({ ...evidence, error: '오늘의 AI 사용 한도를 모두 사용했어요.', quota: true });
        return;
      }
      contactedServer = true;
      const response = await fetchWithProgress('/api/code-evaluation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      }, progress => setView(previous => ({ ...previous, progress })));
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        const quota = result?.code === 'DAILY_LIMIT';
        if (quota) dailyUsage.markExhausted(result.quota);
        setView({ ...evidence, error: result?.error || '평가 서버가 응답하지 않았어요. 다시 시도해 주세요.', quota });
      } else if (isCodeEvaluationResult(result)) {
        if (result.counterexample && duplicateInput(result.counterexample.input, [...known, ...shared.map(e => e.input)]))
          result.counterexample = null;
        if (key && !(input.problem.images.length && result.missing.includes('images'))) saveCodeEvaluation(accountId, key, result, problem.problemId);
        showResult(result, false);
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
    <span className="execution-evaluation-control">
      <button type="button" className="execution-evaluation" disabled={pending} aria-disabled={Boolean(evaluationReason) || undefined}
        aria-describedby={evaluationReason ? reasonId + '-evaluation' : undefined}
        title={evaluationReason || (execution?.status === 'unavailable' ? '실행 결과 없이 코드만 평가해요 (75점 만점)' : '옜다평가 · 실행 근거로 코드 평가')}
        onClick={() => evaluationReason ? setShownReason(evaluationReason) : evaluate()}>
        옜다평가
      </button>
      <button type="button" className="execution-find-case" aria-label="옜다반례" disabled={pending} aria-disabled={Boolean(caseReason) || undefined}
        aria-describedby={caseReason ? reasonId + '-case' : undefined}
        title={caseReason || (canRecheck ? '옜다반례 · 저장된 반례 재검증' : '옜다반례 · 코드가 놓친 입력 탐색')}
        onClick={() => caseReason ? setShownReason(caseReason) : evaluate(true)}>
        옜다반례
      </button>
      <span hidden id={reasonId + '-evaluation'}>{evaluationReason}</span>
      <span hidden id={reasonId + '-case'}>{caseReason}</span>
      <span className="execution-reason" role="status" aria-live="polite">{shownReason}</span>
    </span>
    {/* The terminal is hidden when a narrow viewport switches to the code view. */}
    {open && view && (!view.input || view.input.code === (view.recheckOnly ? recheckTarget : execution?.run)?.code) && createPortal(
      <EvaluationDialog view={view} dailyUsage={dailyUsage} close={() => { onStopCounterexample?.(); setOpen(false); }}
        onRecordMistake={onRecordMistake}
        onStopCounterexample={onStopCounterexample} onAdd={unavailable && !canRecheck ? undefined : onAddCounterexample} onRun={unavailable && !canRecheck ? undefined : onRunCounterexample}
        retry={view.error && !view.quota && !pending && !unavailable ? () => evaluate() : undefined} />, document.body)}
  </>;
}
