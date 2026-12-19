'use client';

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
          {rows.map(({ kind, label, status, detail, localSummary, remoteSummary }) => {
            const selectedSource = choice?.kind === kind ? choice.source : null;

            return (
              <li key={kind} className={styles.row}>
                <div className={styles.rowHeading}>
                  <strong>{label}</strong>
                  <span className={styles.status} data-state={status} role="status">{statusLabels[status]}</span>
                </div>
                {detail && <p>{detail}</p>}
                {status === 'conflict' && (
                  <>
                    <div className={styles.copies}>
                      <div><strong>이 기기의 사본</strong><p>{localSummary ?? '요약 없음'}</p></div>
                      <div><strong>클라우드 사본</strong><p>{remoteSummary ?? '요약 없음'}</p></div>
                    </div>
                    {selectedSource ? (
                      <div className={styles.confirmation}>
                        <p ref={focusConfirmation} tabIndex={-1}>
                          {selectedSource === 'local' ? '이 기기의 사본' : '클라우드 사본'}으로 동기화할까요? 반대쪽 사본을 덮어씁니다.
                        </p>
                        <div className={styles.actions}>
                          <button type="button" onClick={() => { setChoice(null); confirmRef.current?.focus(); }}>취소</button>
                          <button type="button" onClick={() => {
                            setChoice(null);
                            onChoose(kind, selectedSource);
                            confirmRef.current?.focus();
                          }}>선택 확인</button>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.actions}>
                        <button type="button" onClick={() => { setDeleteChat(false); setChoice({ kind, source: 'local' }); }}>이 기기의 사본 사용</button>
                        <button type="button" onClick={() => { setDeleteChat(false); setChoice({ kind, source: 'remote' }); }}>클라우드 사본 사용</button>
                      </div>
                    )}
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
