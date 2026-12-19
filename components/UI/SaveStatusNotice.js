'use client';

import styles from './SaveStatusNotice.module.css';

const scopeLabels = {
  browser: '이 브라우저',
  cloud: '클라우드',
};

// 헤더에서는 한 줄로 줄이고, 항목 이름은 title과 데이터 관리 창에서 확인한다.
function syncNames(labels) {
  return labels.length === 1 ? labels[0] : `${labels.length}개 항목`;
}

// 작업공간 저장 상태를 먼저 보여 주고, 일부 항목의 동기화 문제는 같은 줄에 덧붙인다.
export default function SaveStatusNotice({ state, scope, onRetry, onResolve, sync, note, actions }) {
  const scopeLabel = scopeLabels[scope];
  const messages = {
    saving: `${scopeLabel}에 저장 중`,
    saved: `${scopeLabel}에 저장됨`,
    failed: `저장 실패 · ${scopeLabel}`,
    conflict: `${scopeLabel} 저장 충돌`,
  };
  const message = scopeLabel ? messages[state] : undefined;
  const issues = message && sync?.labels?.length ? sync.labels : null;
  const workspaceOk = state === 'saving' || state === 'saved';
  const detail = issues && (workspaceOk
    ? sync.conflict ? `${syncNames(issues)} 사본을 선택해 주세요` : `${syncNames(issues)} 동기화에 실패했어요`
    : `동기화 확인 ${issues.length}건`);
  const visibleState = message ? issues && workspaceOk ? 'partial' : state : 'idle';
  // 좁은 화면은 짧은 문구를 보여 주고, 전체 문구는 보조기기에 그대로 전달한다.
  const shortMessage = { saving: '저장 중', saved: '저장됨', failed: '저장 실패', conflict: '저장 충돌' }[state];

  return (
    <div className={styles.notice} data-state={visibleState}
      title={[issues && `${message} · ${issues.join(', ')} 확인 필요`, note].filter(Boolean).join(' · ') || undefined}>
      <span role="status" aria-atomic="true" className={styles.full}>
        {issues && workspaceOk ? `작업공간은 ${message}` : message}
        {detail && <span className={styles.detail}> · {detail}</span>}
      </span>
      {message && visibleState !== 'partial' && <span className={styles.short} aria-hidden="true">{shortMessage}</span>}
      {message && state === 'failed' && onRetry && (
        <button type="button" onClick={onRetry}>다시 저장</button>
      )}
      {message && state === 'conflict' && onResolve && (
        <button type="button" onClick={onResolve}>작업 선택</button>
      )}
      {actions}
      {issues && workspaceOk && sync.onOpen && (
        <button type="button" aria-haspopup="dialog" onClick={sync.onOpen}>
          <span className={styles.full}>동기화 열기</span>
          <span className={styles.short} aria-hidden="true">{sync.conflict ? '사본 선택' : '동기화 실패'}</span>
        </button>
      )}
      {/* 저장 경고 문구는 별도 행 없이 보조기기와 툴팁으로 전달한다. */}
      {note && <span role="alert" className={styles.hidden}>{note}</span>}
    </div>
  );
}
