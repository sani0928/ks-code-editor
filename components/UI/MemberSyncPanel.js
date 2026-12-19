'use client';

import Skeleton from './Skeleton.js';
import { useId, useRef, useState } from 'react';
import styles from './MemberSyncPanel.module.css';

const statusLabels = {
  checking: '확인 중',
  saving: '저장 중',
  synced: '동기화됨',
  error: '동기화 실패',
  conflict: '사본 선택 필요',
  off: '꺼짐',
  empty: '저장된 기록 없음',
};

export function CopyChoices({ label, copies, selected, onSelect, disabled }) {
  const name = useId();
  return <div className={styles.copies} role="radiogroup" aria-label={label}>
    {copies.map(({ source, title, summary, download }) => <div key={source}>
      <label>
        <input type="radio" name={name} aria-label={title} disabled={disabled} checked={selected === source}
          onChange={() => onSelect(source)} />
        <strong>{title}</strong>
        <span>{summary}</span>
      </label>
      {download && <button type="button" aria-label={title + ' JSON 백업'} onClick={download}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M8 1v9m-4-4 4 4 4-4M2 10v4h12v-4" />
        </svg>백업
      </button>}
    </div>)}
  </div>;
}

export default function MemberSyncPanel({
  rows = [], onRefresh, onChoose, onToggleChat, chatEnabled, onDeleteChat, message,
}) {
  const chatHelpId = useId();
  const confirmRef = useRef(null);
  const [choice, setChoice] = useState(null);
  const [deleteChat, setDeleteChat] = useState(false);
  const isChecking = rows.some(({ status }) => status === 'checking');

  function focusConfirmation(element) {
    if (element) element.focus();
  }

  return (
    <div className={styles.panel}>
      <div className={styles.body}>
        <ul className={styles.rows}>
          {rows.map(({ kind, label, status, detail, localSummary, remoteSummary, conflictToken }) => {
            const selectedSource = choice?.kind === kind && choice.token === conflictToken ? choice.source : null;

            return (
              <li key={kind} className={styles.row}>
                <div className={styles.rowHeading}>
                  <strong>{label}</strong>
                  <span className={styles.status} data-state={status} role="status">{status === 'checking' ? <Skeleton variant="inline" label={statusLabels[status]} /> : statusLabels[status]}</span>
                </div>
                {detail && <p>{detail}</p>}
                {status === 'conflict' && (
                  <>
                    <CopyChoices label={label + ' 사본 선택'} selected={selectedSource}
                      onSelect={source => { setDeleteChat(false); setChoice({ kind, source, token: conflictToken }); }}
                      copies={[
                        { source: 'local', title: '이 기기의 사본', summary: localSummary ?? '요약 없음' },
                        { source: 'remote', title: '클라우드 사본', summary: remoteSummary ?? '요약 없음' },
                      ]} />
                      <div className={styles.confirmation}>
                        <p aria-live="polite">
                          {label} 항목만 적용해요. {selectedSource ? '선택한 사본으로 반대쪽을 덮어씁니다.' : '사용할 사본을 선택해 주세요.'}
                        </p>
                        <div className={styles.actions}>
                          {selectedSource && <button type="button" onClick={() => setChoice(null)}>선택 취소</button>}
                          <button type="button" className={styles.primary} disabled={!selectedSource} onClick={() => {
                            setChoice(null);
                            onChoose(kind, selectedSource);
                            confirmRef.current?.focus();
                          }}>{!selectedSource ? '선택한 사본 적용' : selectedSource === 'local' ? '클라우드에 저장' : '이 기기의 사본 교체'}</button>
                        </div>
                      </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {onToggleChat && (
          <section className={styles.row}>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={Boolean(chatEnabled)}
                aria-describedby={chatHelpId}
                onChange={(event) => onToggleChat(event.target.checked)}
              />
              <strong>이 기기에서 대화 동기화</strong>
            </label>
            <p id={chatHelpId}>옜다힌트·옜다추천 대화에 코드가 포함될 수 있습니다. 동기화를 끈 뒤에도 서버에 저장된 대화는 유지됩니다.</p>
            {message && <p role="status">{message}</p>}
            {onDeleteChat && (deleteChat ? (
              <div className={styles.confirmation}>
                <p ref={focusConfirmation} tabIndex={-1}>서버에 저장된 내 대화 전체를 삭제할까요? 이 기기의 사본은 유지되고 대화 동기화가 꺼집니다.</p>
                <div className={styles.actions}>
                  <button type="button" onClick={() => { setDeleteChat(false); confirmRef.current?.focus(); }}>취소</button>
                  <button type="button" className={styles.danger} onClick={() => {
                    setDeleteChat(false);
                    onDeleteChat();
                    confirmRef.current?.focus();
                  }}>전체 삭제 확인</button>
                </div>
              </div>
            ) : (
              <button type="button" className={styles.danger} onClick={() => { setChoice(null); setDeleteChat(true); }}>서버 대화 전체 삭제</button>
            ))}
          </section>
        )}
      </div>
      <footer className={styles.footer}>
        <button ref={confirmRef} type="button" disabled={isChecking} onClick={onRefresh}>전체 새로고침</button>
      </footer>
    </div>
  );
}
