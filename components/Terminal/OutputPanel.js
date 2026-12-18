'use client';

import { useMemo, useState } from 'react';
import { PiCopySimple, PiCaretDown, PiCaretUp } from 'react-icons/pi';
import ExecutionNotice from './ExecutionNotice';
import CodeEvaluation from './CodeEvaluation';
import { compileTimeoutMs, executionNotice, providerTimeoutMs } from '../../lib/execution';
import { batchEvidence, directEvidence, reviewAttempt } from '../../lib/reviewNotebook.js';

const verdicts = { passed: '통과', failed: '불일치', error: '실행 오류', unverified: '미확인' };

function RecordTests({ evaluation, onRecordMistake }) {
  const { problem, execution, batchResults } = evaluation;
  const rows = useMemo(() => batchEvidence(problem, execution, batchResults), [problem, execution, batchResults]);
  if (!rows.length) return null;
  const firstFailure = rows.find(row => row.status === 'failed' || row.status === 'error');
  return <form style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBlock: 8 }}
    onSubmit={event => {
      event.preventDefault();
      const row = rows.find(item => item.id === event.currentTarget.elements.testId.value);
      if (row) onRecordMistake(reviewAttempt(problem, execution.run, row));
    }}>
    <select name="testId" aria-label="오답노트에 기록할 테스트" defaultValue={firstFailure?.id}
      style={{ maxWidth: '100%', minWidth: 0, color: 'inherit', background: 'var(--color-bg-main)', font: 'inherit' }}>
      {rows.map((row, index) => <option key={row.id} value={row.id}>
        테스트 {index + 1} · {verdicts[row.status]} · {row.input.slice(0, 32) || '빈 입력'}
      </option>)}
    </select>
    <button type="submit">테스트를 오답노트에 기록</button>
  </form>;
}

const statusLabels = {
  success: '실행 완료',
  compile_error: '컴파일 오류',
  runtime_error: '실행 오류',
  timeout: '시간 초과',
  service_error: '실행 환경 오류',
  cancelled: '중단됨',
  memory: '메모리 부족',
  output: '출력 초과',
  network: '연결 오류',
  provider: '서비스 오류',
  preparing: '준비 중…',
  running: '실행 중…',
};

export default function OutputPanel({ result, stale, environment, runPhase, runUnavailableReason, onRunCode, onStopCode,
  isCollapsed, onCollapseChange, samples, input, selected, onEditInput, onSelectInput, oldInput, inputAvailable, stopLabel, filename, onAskHint, evaluation, onRecordMistake, children }) {
  const [expanded, setExpanded] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const canCopy = Boolean(result?.stdout || result?.stderr || result?.compilerOutput);
  const runDisabled = !runPhase && Boolean(runUnavailableReason);
  const statusLabel = statusLabels[runPhase] || statusLabels[result?.errorKind] || statusLabels[result?.status];
  const resultStatus = runPhase ? 'idle' : result?.status;
  const notice = executionNotice(environment, runPhase, result);
  const record = evaluation?.accountId && !runPhase ? onRecordMistake ?? evaluation.onRecordMistake : undefined;
  const direct = record && !oldInput && !stale && directEvidence(evaluation.problem, result);

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(result.stdout || [result.compilerOutput, result.stderr].filter(Boolean).join('\n'));
      setCopyStatus('복사했습니다.');
    } catch {
      setCopyStatus('출력을 선택해 직접 복사해 주세요.');
    }
  }

  function runOrStop() {
    setCopyStatus('');
    if (runPhase) {
      onStopCode();
      return;
    }
    if (isCollapsed) onCollapseChange(false);
    onRunCode();
  }

  return (
    <section className="execution-panel" aria-label="실행 결과">
      <div className="execution-toolbar">
        <strong className="execution-file" title={filename}>{filename}</strong>
        <div className="execution-actions">
          <button type="button" onClick={runOrStop} className="execution-run"
            disabled={runDisabled} title={runDisabled ? runUnavailableReason : undefined}>
            {runPhase ? stopLabel : '▶ 입력 실행'}
          </button>
          <CodeEvaluation key={evaluation?.problem?.problemId} {...evaluation} onRecordMistake={record} />
        </div>
        {isCollapsed && <span role="status" data-result={resultStatus}>{statusLabel}</span>}
        <button type="button" onClick={copyOutput} disabled={!canCopy} aria-label="출력 복사">
          <PiCopySimple />
        </button>
        <div className="execution-tools">
          <button type="button" aria-expanded={!isCollapsed} aria-label={isCollapsed ? '출력 펼치기' : '출력 접기'}
            onClick={() => onCollapseChange(!isCollapsed)}>
            {isCollapsed ? <PiCaretUp /> : <PiCaretDown />}
          </button>
        </div>
      </div>
      {!isCollapsed && (
        <div className="execution-content">
          <div className="execution-input">
            <label htmlFor="stdin">입력</label>
            <select aria-label="입력 선택" value={selected ?? 'direct'} disabled={!inputAvailable}
              onChange={event => onSelectInput(event.target.value === 'direct' ? null : Number(event.target.value))}>
              <option value="direct">직접 입력</option>
              {samples?.map((_, i) => <option key={i} value={i}>예제 {i + 1}</option>)}
            </select>
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '입력 줄이기' : '입력 확장'}</button>
            <textarea id="stdin" spellCheck={false} rows={expanded ? 10 : 2} placeholder="빈 입력" value={input}
              disabled={!inputAvailable} onChange={event => onEditInput(event.target.value)} />
          </div>
          {!inputAvailable && <p>입력 저장 공간이 부족합니다. 백업 후 파일 수를 줄여 주세요.</p>}
          {runUnavailableReason && <small>{runUnavailableReason}</small>}
          {oldInput && <details><summary>이전 입력 결과 · 실행 당시 입력 보기</summary><pre>{result.run.inputText || '(빈 입력)'}</pre></details>}
          {stale && <p role="status">{result.run.filename}의 이전 코드 실행 결과입니다. 현재 코드를 다시 실행해 주세요.</p>}
          {environment && (result || runPhase) && <ExecutionNotice {...notice} compact />}
          {notice.status === 'stopped' && notice.message && <p>{notice.message}</p>}
          {environment === 'remote' && (
            <details>
              <summary>원격 요청과 중지 범위</summary>
              컴파일 {compileTimeoutMs / 1000}초, 실행 {notice.limits.timeMs / 1000}초를 요청합니다.
              실제 적용은 제공자에 따라 다릅니다. 서버는 응답을 최대 {providerTimeoutMs / 1000}초 동안 기다리고
              1 MiB까지만 받습니다. 요청을 중단해도 원격 작업은 계속될 수 있습니다.
            </details>
          )}
          {copyStatus && <p role="status">{copyStatus}</p>}
          {result?.version && <small>런타임 {result.version}</small>}
          {result?.exitCode != null && <small>종료 코드 {result.exitCode}</small>}
          {result?.compilerOutput && result.compilerOutput !== notice.message && <><h3>컴파일 메시지</h3><pre>{result.compilerOutput}</pre></>}
          {result?.stderr && result.stderr !== notice.message && <><h3>표준 오류</h3><pre>{result.stderr}</pre></>}
          {result?.comparison ? (
            <div className="execution-comparison">
              <h3>단일 실행 · 예제 {result.comparison.number} · {result.comparison.matches ? '출력 일치' : '출력 불일치'}</h3>
              <div className="execution-comparison-grid">
                <div><h4>기대 출력</h4><pre>{result.comparison.expected}</pre></div>
                <div><h4>내 출력</h4><pre>{result.comparison.actual}</pre></div>
              </div>
              {!result.comparison.matches && onAskHint && <button type="button" onClick={() => onAskHint(result.comparison)}>불일치 힌트 받기</button>}
            </div>
          ) : result?.stdout && <><h3>표준 출력</h3><pre>{result.stdout}</pre></>}
          {result?.status === 'success' && !result.stdout && !result.comparison && <p>표준 출력이 없습니다.</p>}
          {direct && <button type="button" onClick={() => record(reviewAttempt(evaluation.problem, result.run, direct))}>
            실행 결과를 오답노트에 기록
          </button>}
          {record && <RecordTests key={evaluation.problem?.problemId} evaluation={evaluation} onRecordMistake={record} />}
          {children}
        </div>
      )}
    </section>
  );
}
