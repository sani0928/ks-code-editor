'use client';

import { useId, useRef, useState } from 'react';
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

function TestCaseForm({ initial, id, onAdd, running }) {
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
            <textarea defaultValue={initial} name="input" rows={3} spellCheck={false} />
          </label>
          <label>
            기대 출력
            <textarea name="expected" rows={3} spellCheck={false} disabled={expectedUnknown} />
          </label>
        </div>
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

function CaseValue({ label, value, emptyLabel, missingLabel, fullWidth }) {
  return (
    <div className={styles.value} data-full-width={fullWidth || undefined}>
      <dt>{label}</dt>
      <dd>
        {value == null || value === ''
          ? <span>{value === '' ? emptyLabel : missingLabel}</span>
          : <pre tabIndex={0}>{value}</pre>}
      </dd>
    </div>
  );
}

export default function TestCasePanel({ cases, results, running, runUnavailableReason, onRunAll, onRetryFailed, input, filename, batchRunning, recordable, onRecord, onAdd, onRemove }) {
  const formId = useId();
  const addButton = useRef(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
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
      <div className={styles.header}>
        <h3>전체 테스트 · {filename}</h3>
        <div className={styles.summary} role="status">
          <strong>{!results.length ? `미실행 · ${cases.length}개` : judged ? `${passed}/${judged} 통과` : '판정 없음'}</strong>
          {remaining > 0 && remaining < cases.length && !batchRunning && <span>부분 실행 · 미실행 {remaining}개</span>}
          <span>{Object.entries(sourceCounts).filter(([, n]) => n).map(([key, n]) => `${sourceLabels[key]} ${n}`).join(' · ')}</span>
          {comparableCount < cases.length && <span>기대 출력 확인 필요 {cases.length - comparableCount}개</span>}
          {batchRunning && <span>실행 중</span>}
        </div>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={blocked || !cases.length} title={runUnavailableReason || undefined} onClick={() => onRunAll()}>
          전체 테스트 실행 ({cases.length})
        </button>
        <button type="button" disabled={blocked || !canRetry} title={runUnavailableReason || undefined} onClick={() => onRetryFailed()}>
          실패만 다시 실행
        </button>
        {!adding && <button type="button" disabled={running} onClick={() => { setDraft(input); setAdding(true); }}>현재 입력으로 추가</button>}
        <button type="button" ref={addButton} disabled={running} aria-expanded={adding}
          aria-controls={adding ? formId : undefined} onClick={() => { setDraft(''); setAdding(!adding); }}>
          {adding ? '추가 취소' : '사용자 테스트 추가'}
        </button>
      </div>
      {adding && <TestCaseForm initial={draft} id={formId} onAdd={addCase} running={running} />}
      {hasStaleResults && (
        <p className={styles.note}>이전 코드 결과는 집계에서 제외됩니다. 최신 통과 수를 확인하려면 전체 테스트를 다시 실행하세요.</p>
      )}
      {rows.length ? (
        <ul className={styles.cases}>
          {rows.map(({ testCase, result, status, comparable, label }) => (
            <li key={testCase.id}>
              <details className={styles.case}>
                <summary>
                  <span className={styles.caseHeading}>
                    <strong>{label}</strong>
                    <span className={styles.status} data-status={status}>{statusLabels[status]}</span>
                    {result?.stale && <span className={styles.annotation}>이전 코드</span>}
                    {status === 'failed' && result.firstDiffLine != null && (
                      <span className={styles.annotation}>첫 차이 {result.firstDiffLine}번째 줄</span>
                    )}
                  </span>
                </summary>
                <div className={styles.caseBody}>
                  {!comparable && <p>기대 출력 확인 필요</p>}
                  <dl className={styles.columns}>
                    <CaseValue label="입력" value={testCase.input} emptyLabel="빈 입력" fullWidth />
                    <CaseValue label="기대 출력" value={testCase.expected} emptyLabel="빈 출력" missingLabel="미정" />
                    <CaseValue label="실제 출력" value={result?.actual} emptyLabel="빈 출력" missingLabel="출력 없음" />
                    {result?.error && <CaseValue label="오류 메시지" value={result.error} fullWidth />}
                  </dl>
                  {testCase.source !== 'example' && (
                    <button type="button" disabled={running} aria-label={`${label} 삭제`} onClick={() => onRemove(testCase.id)}>
                      삭제
                    </button>
                  )}
                </div>
              </details>
              {!running && !result?.stale && (status === 'failed' || status === 'error') && recordable?.has(testCase.id) &&
                <button type="button" aria-label={label + ' 오답 기록'} onClick={() => onRecord(testCase.id)}>오답 기록</button>}
            </li>
          ))}
        </ul>
      ) : <p>테스트케이스가 없습니다.</p>}
    </section>
  );
}
