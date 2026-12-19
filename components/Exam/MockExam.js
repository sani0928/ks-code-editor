'use client';

import { PiX } from 'react-icons/pi';
import { dismissDialog } from '../../lib/dialogMotion.js';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMockExam } from '../../hooks/useMockExam';
import { changedAnswers, remaining, written } from '../../lib/mockExam';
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
      onCancel={close}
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
  const [copy, setCopy] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [problems, setProblems] = useState(new Map());
  const result = entries.find(item => item.id === resultId && item.ended !== null);
  const exam = active || review;
  const failed = status !== 'saved';
  const timer = active && remaining(active, now);

  const changed = changedAnswers(review);
  const dirty = changed.length > 0;

  useEffect(() => {
    if (!dirty) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function copyCode(answer) {
    try {
      await navigator.clipboard.writeText(answer.code);
      setCopy({ answer, message: '수정 코드를 복사했어요.' });
    } catch {
      setCopy({ answer, message: '복사하지 못했어요. 답안에서 코드를 선택해 직접 복사해 주세요.' });
    }
  }

  function canLeaveReview() {
    return !dirty || window.confirm(changed.map(answer => answer.id + '번').join(', ') +
      ' 복습에서 수정한 코드나 입력이 사라집니다. 확정 답안은 그대로입니다. 나갈까요?');
  }

  function clearReview() {
    setReview(null);
    setCopy(null);
  }

  function close(event) {
    if (!canLeaveReview()) return event.preventDefault();
    dismissDialog(event, () => {
      clearReview();
      setOpen(false);
      setConfirm(false);
    });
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

  const trigger = <button id="open-mock-exam" type="button" className="workspace-learning" aria-haspopup="dialog"
      onClick={() => { setResultId(active?.id); setOpen(true); }}>
      모의시험{active && ' · ' + timer}{failed && ' · 저장 확인'}
    </button>;
  return <>
    {tools && !active && !failed ? createPortal(trigger, tools) : trigger}
    {open && <ExamDialog close={close} wide={Boolean(exam)}>
      <div data-window-head="" className={styles.header}>
        <h2 id="exam-title">{active ? '모의시험' : review ? '답안 복습' : result ? '시험 결과' : '모의시험'}</h2>
        {active && <strong role="timer" aria-label={'남은 시간 ' + timer}
          data-urgent={active.deadline - now <= 60000}>{timer}</strong>}
        <div className={styles.row}>
          {active && <button onClick={() => setConfirm(!confirm)} aria-expanded={confirm}>시험 종료</button>}
          {!active && review && <button onClick={() => { if (canLeaveReview()) clearReview(); }}>결과 보기</button>}
          {!active && !review && result && <button onClick={() => setResultId(null)}>목록</button>}
          {active ? <button onClick={close}>접기 · 시간 계속</button> :
            <button data-window-close="" aria-label="닫기" onClick={close}><PiX aria-hidden="true" /></button>}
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
      {!active && dirty && <div className={styles.notice}>
        <span>복습 수정본 · {changed.map(answer => answer.id + '번').join(', ')}</span>
        {changed.includes(review.answers[review.index]) &&
          <button onClick={() => copyCode(review.answers[review.index])}>수정 코드 복사</button>}
        {copy?.answer === review.answers[review.index] && <span role="status">{copy.message}</span>}
      </div>}
      {exam ? <ExamWorkspace key={exam.id + (active ? '-live' : '-review')} exam={exam} scope={scope}
        styleCss={styleCss} select={select} edit={edit} problems={problems} />
        : result ? <section className={styles.result}>
          <h3 role="status">{result.ended === result.deadline ? '제한 시간 만료' : '시험 종료'} · {summary(result)}</h3>
          <p>{examDate(result)} 시작 · 제한 시간 {(result.deadline - result.started) / 60000}분</p>
          <p>빈 답안과 원본 템플릿은 미작성으로 표시합니다. 문제를 선택하면 복습할 수 있습니다.</p>
          {result.answers.map((answer, index) => <button key={answer.id} onClick={() => setReview({ ...result, originalAnswers: result.answers, index })}>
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
        {active ? (failed ? '저장 대기' : '자동 저장 · 닫아도 시간은 계속 흐릅니다.')
          : review ? '복습 수정본은 확정 답안에 저장되지 않습니다.' : null}
        {' '}백준에 제출하거나 채점하지 않습니다.
      </footer>
    </ExamDialog>}
  </>;
}
