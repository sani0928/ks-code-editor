'use client';

import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  tools, rows = [], onRefresh, onChoose, onToggleChat, chatEnabled, onDeleteChat, message,
}) {
  const titleId = useId();
  const chatHelpId = useId();
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const confirmRef = useRef(null);
  const [choice, setChoice] = useState(null);
  const [deleteChat, setDeleteChat] = useState(false);
  const hasConflict = rows.some(({ status }) => status === 'conflict');
  const hasError = rows.some(({ status }) => status === 'error');
  const isChecking = rows.some(({ status }) => status === 'checking');

  if (!tools) return null;

  function findMoreButton() {
    return Array.from(tools.ownerDocument.querySelectorAll('button[popovertarget]'))
      .find((button) => button.popoverTargetElement === tools);
  }

  function openDialog(event) {
    const button = event.currentTarget;
    openerRef.current = tools.contains(button) ? findMoreButton() || button : button;
    dialogRef.current?.showModal();
  }

  function resetDialog() {
    setChoice(null);
    setDeleteChat(false);
    const opener = openerRef.current;
    (opener?.isConnected ? opener : findMoreButton())?.focus();
  }

  function focusConfirmation(element) {
    if (element) element.focus();
  }

  return (
    <>
      {createPortal(
        <button className={styles.trigger} type="button" aria-haspopup="dialog" onClick={openDialog}>
          기기 동기화
        </button>,
        tools,
      )}
      {(hasConflict || hasError) && (
        <div className={styles.notice}>
          <span role="status">{hasConflict ? '동기화할 사본을 선택해 주세요.' : '기기 동기화에 실패했어요.'}</span>
          <button type="button" aria-haspopup="dialog" onClick={openDialog}>동기화 열기</button>
        </div>
      )}
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onClose={resetDialog}>
        <header className={styles.header}>
          <h2 id={titleId}>기기 동기화</h2>
          <button type="button" onClick={() => dialogRef.current?.close()}>닫기</button>
        </header>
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
      </dialog>
    </>
  );
}
