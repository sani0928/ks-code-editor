'use client';

import { useState } from 'react';
import { PiNotebookBold, PiArrowCounterClockwiseBold } from 'react-icons/pi';
import { appendReviewAttempt, reviewDay } from '../../lib/reviewNotebook.js';
import { exampleOutputsMatch } from '../../lib/exampleComparison.js';
import styles from './ReviewNotebook.module.css';

const outcomeLabels = { passed: '테스트 통과', failed: '실패', unverified: '기대 출력 미확인' };
const time = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function Attempt({ attempt, label, onRetry, disabled }) {
  return <section className={styles.attempt} aria-label={label}>
    <header className={styles.row}>
      <strong>{label}</strong>
      <span data-outcome={attempt.outcome}>{outcomeLabels[attempt.outcome]}</span>
    </header>
    <p className={styles.muted}>
      <time dateTime={attempt.at}>{time.format(new Date(attempt.at))}</time> · {attempt.fileName} · {attempt.language}
    </p>
    <dl className={styles.values}>
      <div><dt>입력</dt><dd><pre tabIndex={0}>{attempt.input || '(빈 입력)'}</pre></dd></div>
      <div><dt>기대 출력</dt><dd><pre tabIndex={0}>{attempt.expected == null ? '미확인' : attempt.expected || '(빈 출력)'}</pre></dd></div>
      <div><dt>실제 출력</dt><dd><pre tabIndex={0}>{attempt.actual || '(빈 출력)'}</pre></dd></div>
    </dl>
    <details open>
      <summary>당시 코드</summary>
      <pre tabIndex={0}><code>{attempt.code || '(빈 코드)'}</code></pre>
    </details>
    {attempt.feedback && <div className={styles.feedback}><strong>피드백</strong><p>{attempt.feedback}</p></div>}
    {onRetry && <button type="button" disabled={disabled} aria-label={`${label}로 재도전`} onClick={() => onRetry(attempt)}>
      <PiArrowCounterClockwiseBold aria-hidden="true" /> 이 시도로 재도전
    </button>}
  </section>;
}

function History({ attempts, draft, onRetry, disabled }) {
  const [selectedId, setSelectedId] = useState('');
  const first = attempts[0];
  const current = attempts.find(item => item.id === selectedId) ?? attempts.at(-1);
  if (!first) return null;
  const comparable = first.expected != null && current.expected != null
    && exampleOutputsMatch(first.input, current.input) && exampleOutputsMatch(first.expected, current.expected);
  const label = attempt => attempt.id === draft?.id ? '새 시도' : attempt === first ? '첫 시도' : `${attempts.indexOf(attempt) + 1}차 시도`;
  return <>
    <div className={styles.row}>
      <h4>시도 기록 <span className={styles.muted}>{attempts.length}건</span></h4>
      {attempts.length > 2 && <select aria-label="첫 시도와 비교할 기록" value={current.id}
        onChange={event => setSelectedId(event.target.value)}>
        {attempts.slice(1).map(item => <option key={item.id} value={item.id}>
          {label(item)} · {outcomeLabels[item.outcome]}
        </option>)}
      </select>}
    </div>
    {current !== first && <p className={styles.muted}>{comparable
      ? '첫 시도와 같은 입력·기대 출력입니다.'
      : '입력이나 기대 출력이 다르거나 미확인 상태예요. 각 결과를 따로 확인하세요.'}</p>}
    <div className={styles.comparison}>
      {(current === first ? [first] : [first, current]).map(item => <Attempt key={item.id}
        attempt={item} label={label(item)} onRetry={item.id === draft?.id ? null : onRetry} disabled={disabled} />)}
    </div>
  </>;
}

function Notebook({ reviews = [], draftAttempt, onClearDraft, onSaveReview, onRetry, onOpenProblem }) {
  const [selected, setSelected] = useState('');
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [discard, setDiscard] = useState(false);
  const today = reviewDay();
  const notes = [...reviews].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const existing = draftAttempt && notes.find(item => String(item.problemId) === String(draftAttempt.problemId));
  const pending = draftAttempt && appendReviewAttempt(existing, draftAttempt);
  const draft = pending && pending !== existing ? draftAttempt : null;
  // A retry from the shared save notice can commit the draft before it is cleared.
  const note = (draft && pending) || notes.find(item => item.id === selected) || notes[0];
  const due = notes.filter(item => item.dueDate <= today).length;

  if (!note) return <div className={styles.empty}>
    <PiNotebookBold aria-hidden="true" size={32} />
    <h3>아직 기록한 오답이 없어요</h3>
    <p>실행 결과나 옜다평가의 실행 근거에서 테스트를 골라 오답노트에 기록해 보세요.</p>
  </div>;

  const { id, problemId } = note;
  const memo = edits[id]?.memo ?? note.memo;
  const dueDate = edits[id]?.dueDate ?? note.dueDate;
  const dirty = Boolean(draft || memo !== note.memo || dueDate !== note.dueDate);
  const notice = message?.noteId === id && message.draftId === draft?.id ? message : null;
  function change(patch) {
    setEdits({ ...edits, [id]: { ...edits[id], ...patch } });
    setMessage(null);
    setDiscard(false);
  }

  async function perform(action, error) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch {
      setMessage({ noteId: id, draftId: draft?.id, error: true, text: error });
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    if (busy || !dirty) return;
    setSelected(id);
    perform(async () => {
      await onSaveReview({ ...note, dueDate, memo });
      setEdits({ ...edits, [id]: undefined });
      setDiscard(false);
      if (draft) onClearDraft();
      setMessage({ noteId: id, text: '오답노트에 저장했어요.' });
    }, '저장하지 못했어요. 입력한 내용은 이 화면에 남아 있어요. 다시 저장해 주세요.');
  }

  return <div className={styles.layout}>
    <aside>
      <div className={styles.row}><h3>복습 목록</h3><span className={styles.count}>오늘까지 {due}문제</span></div>
      <nav aria-label="복습 날짜순">
        {notes.map(item => <button type="button" key={item.id} aria-current={item.id === id ? 'true' : undefined}
          disabled={busy || !!draft} onClick={() => { setSelected(item.id); setMessage(null); }}>
          <strong>{item.problemId} · {item.title}</strong>
          <span className={styles.muted}>
            <time dateTime={item.dueDate} data-due={item.dueDate <= today}>
              {item.dueDate === today ? '오늘' : item.dueDate < today ? `기한 지남 · ${item.dueDate}` : item.dueDate}
            </time> · {item.attempts.length}회{edits[item.id] && ' · 편집 중'}
          </span>
        </button>)}
        {!notes.length && <p className={styles.muted}>저장하면 복습 날짜순으로 표시돼요.</p>}
      </nav>
    </aside>
    <article>
      <header className={styles.row}>
        <div>
          <h3>{problemId} · {note.title}</h3>
          {!!note.tags.length && <p className={styles.muted}>{note.tags.join(' · ')}</p>}
        </div>
        {onOpenProblem && <button type="button" disabled={busy || dirty}
          onClick={() => perform(() => onOpenProblem(problemId), '문제를 열지 못했어요. 다시 시도해 주세요.')}>문제 열기</button>}
      </header>
      <form onSubmit={save}>
        <label>복습 메모
          <textarea rows={2} value={memo} disabled={busy} placeholder="어디서 막혔나요? 다음에 확인할 점을 남겨 보세요."
            onChange={event => change({ memo: event.target.value })} />
        </label>
        <div className={styles.row}>
          <label>복습일 (한국 시간)
            <input type="date" required value={dueDate} disabled={busy} max="9999-12-31"
              onChange={event => change({ dueDate: event.target.value })} />
          </label>
          <div className={styles.actions}>
            {draft && <button type="button" disabled={busy} onClick={() => {
              if (!discard) return setDiscard(true);
              setDiscard(false);
              setMessage(null);
              setEdits({ ...edits, [id]: undefined });
              onClearDraft();
            }}>{discard ? '새 시도 삭제 확인' : '취소'}</button>}
            <button className={styles.primary} type="submit" disabled={!dirty || busy}>
              {busy ? '처리 중…' : draft ? '새 시도 저장' : '변경 저장'}
            </button>
          </div>
        </div>
        {notice ? <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>
          : dirty && <p className={styles.muted}>변경 내용을 저장한 뒤 문제를 열거나 재도전할 수 있어요.</p>}
      </form>
      <History key={note.attempts.at(-1)?.id ?? id} attempts={note.attempts} draft={draft} disabled={busy || dirty}
        onRetry={onRetry && (attempt => perform(() => onRetry(note, attempt), '재도전을 열지 못했어요. 저장된 기록으로 다시 시도해 주세요.'))} />
    </article>
  </div>;
}

export default function ReviewNotebook({ member, ...props }) {
  return <section className={styles.notebook} aria-label="오답노트">
    {member ? <Notebook key={member.id ?? member} {...props} />
      : <p className={styles.empty}>로그인하면 문제별로 오답과 복습 일정을 저장할 수 있어요.</p>}
  </section>;
}
