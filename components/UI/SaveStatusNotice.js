'use client';

import styles from './SaveStatusNotice.module.css';

const scopeLabels = {
  browser: '이 브라우저',
  cloud: '클라우드',
};

export default function SaveStatusNotice({ state, scope, onRetry, onResolve }) {
  const scopeLabel = scopeLabels[scope];
  const messages = {
    saving: `${scopeLabel}에 저장 중`,
    saved: `${scopeLabel}에 저장됨`,
    failed: `저장 실패 · ${scopeLabel}`,
    conflict: `저장 충돌 · ${scopeLabel}`,
  };
  const message = scopeLabel ? messages[state] : undefined;

  return (
    <div className={styles.notice} data-state={message ? state : 'idle'}>
      <span role="status" aria-atomic="true">{message}</span>
      {message && state === 'failed' && onRetry && (
        <button type="button" onClick={onRetry}>다시 저장</button>
      )}
      {message && state === 'conflict' && onResolve && (
        <button type="button" onClick={onResolve}>작업 선택</button>
      )}
    </div>
  );
}
