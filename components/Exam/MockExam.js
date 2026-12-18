'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMockExam } from '../../hooks/useMockExam';
import { remaining, written } from '../../lib/mockExam';
import ExamSetup, { languages } from './ExamSetup';
import ExamWorkspace from './ExamWorkspace';
import styles from './MockExam.module.css';

function examDate(exam) {
  return new Date(exam.started).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

function summary(exam) {
  const count = exam.answers.filter(answer => written(exam, answer)).length;
  return `${languages[exam.language]} · ${Math.ceil((exam.ended - exam.started) / 60000)}분 · ${count}/${exam.answers.length}문제 작성`;
}

function ExamDialog({ children, close, wide }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return createPortal(
    <dialog ref={dialog} aria-labelledby="exam-title" className={styles.dialog} data-wide={wide}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
        event.stopPropagation();
      }}>
      {children}
    </dialog>, document.body,
  );
}

export default function MockExam({ tools, scope, styleCss, initialProblem }) {
  const { entries, status, active, now, start, dispatch, retry } = useMockExam(scope);
  const [open, setOpen] = useState(Boolean(active));
  const [resultId, setResultId] = useState(active?.id);
  const [review, setReview] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [problems, setProblems] = useState(new Map());
  const result = entries.find(item => item.id === resultId && item.ended !== null);
  const exam = active || review;
  const failed = status !== 'saved';
  const timer = active && remaining(active, now);

  function close() {
    setOpen(false);
    setConfirm(false);
    setReview(null);
  }

  function select(index) {
    if (active) dispatch({ type: 'select', index });
    else setReview({ ...review, index });
  }

  function edit(patch) {
    const { id } = exam.answers[exam.index];
    if (active) dispatch({ type: 'edit', id, patch });
    else setReview(previous => ({
      ...previous, answers: previous.answers.map(answer => answer.id === id ? { ...answer, ...patch } : answer),
    }));
  }

  const trigger = <button type="button" className="workspace-learning" aria-haspopup="dialog"
      onClick={() => { setResultId(active?.id); setOpen(true); }}>
      모의시험{active && ' · ' + timer}{failed && ' · 저장 확인'}
    </button>;
  return <>
    {tools && !active && !failed ? createPortal(trigger, tools) : trigger}
    {open && <ExamDialog close={close} wide={Boolean(exam)}>
      <div className={styles.header}>
        <h2 id="exam-title">{active ? '모의시험' : review ? '답안 복습' : result ? '시험 결과' : '모의시험'}</h2>
        {active && <strong role="timer" aria-label={'남은 시간 ' + timer}
          data-urgent={active.deadline - now <= 60000}>{timer}</strong>}
        <div className={styles.row}>
          {active && <button onClick={() => setConfirm(!confirm)} aria-expanded={confirm}>시험 종료</button>}
          {!active && review && <button onClick={() => setReview(null)}>결과 보기</button>}
          {!active && !review && result && <button onClick={() => setResultId(null)}>목록</button>}
          <button onClick={close} aria-label={active ? '시험 창 닫기 · 시간은 계속 흐릅니다' : '닫기'}>닫기</button>
        </div>
      </div>
      {failed && <div className={styles.notice} role="alert">
        {status === 'failed' ? '저장 실패 · 새로고침하면 변경 내용이 사라집니다. 브라우저 저장 공간을 확인해 주세요.'
          : '시험 기록을 읽지 못해 새 시험을 시작할 수 없습니다.'}
        <button onClick={retry}>다시 시도</button>
      </div>}
      {active && confirm && <div className={styles.notice} role="alert">
        지금 종료하면 답안이 확정됩니다.
        <button onClick={() => setConfirm(false)}>계속 풀기</button>
        <button className={styles.primary} onClick={() => {
          setResultId(active.id);
          setConfirm(false);
          dispatch({ type: 'finish' });
        }}>종료 확정</button>
      </div>}
      {exam ? <ExamWorkspace key={exam.id + (active ? '-live' : '-review')} exam={exam} scope={scope}
        styleCss={styleCss} select={select} edit={edit} problems={problems} />
        : result ? <section className={styles.result}>
          <h3 role="status">{result.ended === result.deadline ? '제한 시간 만료' : '시험 종료'} · {summary(result)}</h3>
          <p>{examDate(result)} 시작 · 제한 시간 {(result.deadline - result.started) / 60000}분</p>
          <p>빈 답안과 원본 템플릿은 미작성으로 표시합니다. 문제를 선택하면 복습할 수 있습니다.</p>
          {result.answers.map((answer, index) => <button key={answer.id} onClick={() => setReview({ ...result, index })}>
            <b>{answer.id} · {answer.title}</b>
            <span>{answer.flagged && '★ '}{written(result, answer) ? '작성' : '미작성'} · 복습 ›</span>
          </button>)}
        </section>
          : <div className={styles.lobby}>
            <ExamSetup scope={scope} initialProblem={initialProblem} blocked={failed}
              onStart={(next, cache) => {
                setResultId(next.id);
                setProblems(cache);
                setConfirm(false);
                start(next);
              }} />
            <section className={styles.history}>
              <h3>최근 결과</h3>
              {!entries.length && <p>시험이 끝나면 여기에서 답안을 다시 열고 복습할 수 있습니다.</p>}
              {entries.map(entry => <button key={entry.id} onClick={() => setResultId(entry.id)}>
                <b>{examDate(entry)}</b>
                <span>{summary(entry)}</span>
                <span>{entry.answers.map(answer => answer.id).join(' · ')}</span>
              </button>)}
            </section>
          </div>}
      <footer className={styles.footer}>
        {active ? (failed ? '저장 대기' : '이 브라우저에 자동 저장 · 닫아도 시간은 계속 흐릅니다.')
          : review ? '복습 중 변경한 내용은 결과로 돌아가거나 닫으면 사라집니다.' : null}
        {' '}백준에 제출하거나 채점하지 않습니다.
      </footer>
    </ExamDialog>}
  </>;
}
