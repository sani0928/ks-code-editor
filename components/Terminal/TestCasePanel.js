'use client';

import { Badge, EmptyState } from '../UI/Controls.js';

import { useId, useImperativeHandle, useRef, useState } from 'react';
import { FiCopy, FiEdit3 } from 'react-icons/fi';
import ExecutionNotice from './ExecutionNotice.js';
import { executionNotice, stoppedExecution } from '../../lib/execution.js';
import styles from './TestCasePanel.module.css';

const sourceLabels = {
  example: '백준 예제',
  user: '사용자 테스트',
  ai: 'AI 반례',
};

const statusLabels = {
  pending: '대기',
  running: '실행 중',
  passed: '통과',
  failed: '실패',
  error: '실행 오류',
  cancelled: '중단됨',
  unverified: '확인 필요',
};

function TestCaseForm({ legacyInput, id, onAdd, running }) {
  const input = useRef(null);
  const [expectedUnknown, setExpectedUnknown] = useState(false);

  function submit(event) {
    event.preventDefault();
    if (running) return;

    const fields = new FormData(event.currentTarget);
    const suffix = globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
    onAdd({
      id: `user-${suffix}`,
      source: 'user',
      input: fields.get('input'),
      expected: expectedUnknown ? null : fields.get('expected'),
      verified: !expectedUnknown,
    });
  }

  return (
    <form id={id} onSubmit={submit}>
      <fieldset className={styles.form} disabled={running}>
        <legend>새 사용자 테스트</legend>
        <div className={styles.columns}>
          <label>
            입력
            <textarea ref={input} autoFocus name="input" rows={3} spellCheck={false} />
          </label>
          <label>
            기대 출력
            <textarea name="expected" rows={3} spellCheck={false} disabled={expectedUnknown} />
          </label>
        </div>
        {legacyInput != null && <button type="button" onClick={() => {
          input.current.value = legacyInput;
          input.current.focus();
        }}>이전 입력 불러오기</button>}
        <label className={styles.checkbox}>
          <input type="checkbox" checked={expectedUnknown} onChange={event => setExpectedUnknown(event.target.checked)} />
          기대 출력 미정
        </label>
        <p>빈 입력이나 빈 출력은 해당 칸을 비워 두세요.</p>
        <button type="submit">목록에 추가</button>
      </fieldset>
    </form>
  );
}

function InlineAction({ action, label, icon: Icon, onClick, className }) {
  return (
    <button type="button" className={className} aria-label={label + ' ' + action} title={action} onClick={onClick}>
      <Icon aria-hidden="true" />
      <span className={styles.actionText}>{action}</span>
    </button>
  );
}

function CaseValue({ label, value, emptyLabel, missingLabel, action }) {
  const lines = value?.split(/\r\n?|\n/) ?? [];
  const fullWidth = lines.length > 4 || lines.some(line => line.length > 32 || line.includes('\t'));
  return (
    <div className={styles.value} data-full-width={fullWidth || undefined}>
      <dt className={styles.valueHeading}>{label}{action}</dt>
      <dd>
        {value == null || value === ''
          ? <span>{value === '' ? emptyLabel : missingLabel}</span>
          : <pre tabIndex={0}>{value}</pre>}
      </dd>
    </div>
  );
}

function CaseOutput({ testCase, result, label, status }) {
  const [copyStatus, setCopyStatus] = useState('');
  const { actual, error, output, environment } = result ?? {};
  const showDetails = Boolean(result) && !['pending', 'running'].includes(status);
  const notice = executionNotice(environment, null, result?.status === 'cancelled' ? stoppedExecution(environment) : output);
  const showNotice = showDetails && environment && ['error', 'cancelled'].includes(result.status);
  const messages = [...new Set([output?.compilerOutput, output?.stderr, error].filter(Boolean))];
  const extraMessages = messages.filter(text => !showNotice || text !== notice.message);

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus('복사했습니다.');
    } catch {
      setCopyStatus('내용을 선택해 직접 복사해 주세요.');
    }
  }

  const copyError = showDetails && messages.length > 0 && (
    <InlineAction action="오류 복사" label={label} icon={FiCopy} className={styles.copyButton}
      onClick={() => copy(messages.join('\n'))} />
  );

  return <>
    <dl className={styles.values}>
      <CaseValue label="입력" value={testCase.input} emptyLabel="빈 입력" />
      <CaseValue label="기대 출력" value={testCase.expected} emptyLabel="빈 출력" missingLabel="미정" />
      <CaseValue label="실제 출력" value={actual} emptyLabel="빈 출력" missingLabel="출력 없음"
        action={showDetails && actual != null && (
          <InlineAction action="출력 복사" label={label} icon={FiCopy} className={styles.copyButton} onClick={() => copy(actual)} />
        )} />
    </dl>
    {showNotice && <ExecutionNotice {...notice} compact headingAction={copyError} />}
    {showDetails && notice.status === 'stopped' && <p>{notice.message}</p>}
    {showDetails && extraMessages.map((text, index) => (
      <div className={styles.diagnostic} key={text}>
        <div className={styles.valueHeading}>
          <strong>{text === output?.stderr ? '표준 오류' : '오류 메시지'}</strong>
          {!showNotice && index === 0 && copyError}
        </div>
        <pre tabIndex={0}>{text}</pre>
      </div>
    ))}
    {showDetails && (output?.version || output?.exitCode != null) && (
      <div className={styles.detailsMeta}>
        {output?.version && <small>런타임 {output.version}</small>}
        {output?.exitCode != null && <small>종료 코드 {output.exitCode}</small>}
      </div>
    )}
    <span className={styles.copyStatus} role="status">{copyStatus}</span>
  </>;
}

export default function TestCasePanel({ ref, cases, results, running, runUnavailableReason, onRetryFailed, legacyInput,
  batchRunning, recordable, onRecord, onAskHint, onAdd, onRemove }) {
  const formId = useId();
  const addButton = useRef(null);
  const [adding, setAdding] = useState(false);
  useImperativeHandle(ref, () => ({
    openForm() {
      setAdding(true);
      requestAnimationFrame(() => document.getElementById(formId)?.elements.namedItem('input')?.focus());
    },
  }), [formId]);
  const resultsById = new Map(results.map(result => [result.id, result]));
  const sourceCounts = { example: 0, user: 0, ai: 0 };
  const rows = cases.map(testCase => {
    const result = resultsById.get(testCase.id);
    const verdict = result?.status ?? 'pending';
    const comparable = testCase.verified && typeof testCase.expected === 'string'
      && result?.verified !== false && verdict !== 'unverified';
    const status = !comparable && (verdict === 'passed' || verdict === 'failed') ? 'unverified' : verdict;
    const label = `${sourceLabels[testCase.source]} ${++sourceCounts[testCase.source]}`;
    return { testCase, result, status, comparable, label };
  });
  const comparableCount = rows.filter(row => row.comparable).length;
  const judged = rows.filter(row => row.comparable && !row.result?.stale && ['passed', 'failed', 'error'].includes(row.status)).length;
  const passed = rows.filter(row => row.status === 'passed' && !row.result?.stale).length;
  const remaining = rows.filter(row => row.result?.stale || ['pending', 'cancelled'].includes(row.status)).length;
  const hasStaleResults = rows.some(row => row.result?.stale);
  const canRetry = rows.some(row => row.status === 'failed' || row.status === 'error');
  const blocked = running || Boolean(runUnavailableReason);

  function addCase(testCase) {
    if (onAdd(testCase) === false) return;
    setAdding(false);
    addButton.current?.focus();
  }

  return (
    <section className={styles.panel} aria-label="테스트케이스">
      <div className={styles.overview}>
        <div className={styles.header}>
          {/* 파일명은 OUTPUT 헤더, 출처는 각 행에 있으므로 요약은 제목·상태·개수만 간격으로 구분한다. */}
          <h3>전체테스트</h3>
          <div className={styles.summary} role="status">
            <strong>{!results.length ? `미실행 ${cases.length}개` : judged ? `${passed}/${judged} 통과` : '판정 없음'}</strong>
            {remaining > 0 && remaining < cases.length && !batchRunning && <span>미실행 {remaining}개</span>}
            {comparableCount < cases.length && <span>기대 출력 확인 필요 {cases.length - comparableCount}개</span>}
            {batchRunning && <span>실행 중</span>}
          </div>
        </div>
        <div className={styles.actions}>
          <button type="button" disabled={blocked || !canRetry} title={runUnavailableReason || undefined} onClick={() => onRetryFailed()}>
            실패만 다시 실행
          </button>
          <button type="button" className={styles.primary} ref={addButton} disabled={running} aria-expanded={adding}
            aria-controls={adding ? formId : undefined} onClick={() => setAdding(!adding)}>
            {adding ? '추가 취소' : '사용자 테스트 추가'}
          </button>
        </div>
      </div>
      {adding && <TestCaseForm legacyInput={legacyInput} id={formId} onAdd={addCase} running={running} />}
      {hasStaleResults && (
        <p className={styles.note}>이전 코드 결과는 집계에서 제외됩니다. 최신 통과 수를 확인하려면 전체 테스트를 다시 실행하세요.</p>
      )}
      {rows.length ? (
        <ul className={styles.cases}>
          {rows.map(({ testCase, result, status, comparable, label }, index) => (
            <li className={styles.caseRow} key={testCase.id}>
              <details className={styles.case}>
                <summary>
                  <span className={styles.caseHeading}>
                    <strong>{label}</strong>
                    <Badge className={styles.status} data-status={status}>{statusLabels[status]}</Badge>
                    {result?.stale && <span className={styles.annotation}>이전 코드</span>}
                    {status === 'failed' && result.firstDiffLine != null && (
                      <span className={styles.annotation}>첫 차이 {result.firstDiffLine}번째 줄</span>
                    )}
                  </span>
                </summary>
                <div className={styles.caseBody}>
                  {!comparable && testCase.expected != null && <p>기대 출력 확인 필요</p>}
                  <CaseOutput testCase={testCase} result={result} label={label} status={status} />
                  {onAskHint && !running && !result?.stale && status === 'failed' && testCase.source === 'example' &&
                    <button type="button" onClick={() => onAskHint(result, index + 1)}>불일치 힌트 받기</button>}
                  {testCase.source !== 'example' && (
                    <button type="button" disabled={running} aria-label={`${label} 삭제`} onClick={() => onRemove(testCase.id)}>
                      삭제
                    </button>
                  )}
                </div>
              </details>
              {!running && !result?.stale && (status === 'failed' || status === 'error') && recordable?.has(testCase.id) &&
                <InlineAction action="오답 기록" label={label} icon={FiEdit3} className={styles.recordButton}
                  onClick={() => onRecord(testCase.id)} />}
            </li>
          ))}
        </ul>
      ) : !adding && <EmptyState>테스트케이스가 없습니다. 사용자 테스트를 추가하세요. 문제 없이도 빈 입력으로 실행할 수 있습니다.</EmptyState>}
    </section>
  );
}
