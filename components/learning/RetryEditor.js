'use client';

import { useEffect, useRef, useState } from 'react';
import { runnableLanguages, runSnapshot } from '../../lib/codeRunner.js';
import { retryResult, singleOutcome } from '../../lib/learning.js';
import { readRecovery, storeRecovery } from '../../lib/learningClient.js';
import styles from './LearningHub.module.css';

const labels = { passed: '통과', failed: '실패', unverified: '기대 출력 미확인' };

export default function RetryEditor({ memberId, review, attempt, onBack, onSave, onComplete, busy }) {
  const key = 'ksc:retry:1:' + JSON.stringify([memberId, review.id, attempt.id]);
  const [code, setCode] = useState(() => {
    const draft = readRecovery(key);
    return typeof draft === 'string' ? draft : attempt.code;
  });
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [volatile, setVolatile] = useState(false);
  const controller = useRef(null);
  const available = runnableLanguages.includes(attempt.language);
  const saved = result && review.attempts.some(item => item.id === result.id);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (saved) storeRecovery(key, null);
  }, [key, saved]);

  function edit(value) {
    setCode(value);
    setResult(null);
    setMessage('');
    // Only the working copy is local to this tab. Input and original code
    // always come from the explicitly saved attempt.
    setVolatile(!storeRecovery(key, value === attempt.code ? null : value));
  }

  async function run() {
    if (controller.current) return;
    const job = new AbortController();
    controller.current = job;
    setRunning(true);
    setResult(null);
    setMessage('');
    try {
      const output = await runSnapshot({ language: attempt.language, code, inputText: attempt.input }, job.signal);
      if (job.signal.aborted) return;
      if (!singleOutcome(output)) {
        setMessage(output.message || '실행 환경을 확인하고 다시 시도해 주세요.');
        return;
      }
      const next = retryResult(attempt, code, output);
      setResult(next);
      onComplete(review, next.outcome, 'review');
    } catch {
      if (!job.signal.aborted) setMessage('재도전을 실행하지 못했습니다.');
    } finally {
      controller.current = null;
      setRunning(false);
    }
  }

  async function save() {
    try {
      await onSave({ ...review, attempts: [...review.attempts, result] });
      storeRecovery(key, null);
      onBack();
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <section className={styles.retry} aria-label="오답 재도전">
      <div className={styles.actions}>
        <button type="button" onClick={onBack} disabled={busy}>← 오답노트</button>
        <h3>{review.problemId}번 · {review.title}</h3>
      </div>
      <p>기존 파일과 원본은 그대로 둡니다. 수정한 코드는 이 탭에서만 임시 보관합니다.</p>
      {volatile && <p role="alert">임시 보관에 실패했습니다. 닫기 전에 수정한 코드를 복사해 주세요.</p>}
      <div className={styles.columns}>
        <label className={styles.source}>{attempt.fileName}
          <textarea spellCheck={false} disabled={busy || running} value={code}
            onChange={event => edit(event.target.value)} aria-label="재도전 코드" />
        </label>
        <div className={styles.evidence}>
          <div>당시 입력<pre>{attempt.input || '빈 입력'}</pre></div>
          <div>기대 출력<pre>{attempt.expected === null ? '미확인' : attempt.expected || '빈 출력'}</pre></div>
          <div>당시 출력<pre>{attempt.actual ?? '미확인'}</pre></div>
          {result && <div role="status"><strong>새 출력 · {labels[result.outcome]}</strong>
            <pre>{result.feedback || result.actual || '빈 출력'}</pre></div>}
        </div>
      </div>
      {review.memo && <p>메모 · {review.memo}</p>}
      {saved ? <p role="status">새 시도를 오답노트에 저장했습니다.</p> : message && <p role="alert">{message}</p>}
      {!available && <p>이 언어는 현재 실행할 수 없습니다.</p>}
      <div className={styles.actions}>
        {running ? <button type="button" onClick={() => controller.current?.abort()}>실행 중지</button>
          : <button type="button" className={styles.primary} disabled={!available || !code.trim() || busy} onClick={run}>
            같은 입력으로 실행
          </button>}
        <button type="button" disabled={!result || saved || busy || running} onClick={save}>새 시도 저장</button>
      </div>
    </section>
  );
}
