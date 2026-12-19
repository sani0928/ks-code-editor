'use client';

import AiProgress from '../UI/AiProgress.js';
import { fetchWithProgress } from '../../lib/aiProgress.js';
import Skeleton from '../UI/Skeleton.js';
import { useEffect, useRef, useState } from 'react';
import { FiArrowRight, FiCalendar, FiCheck, FiChevronRight, FiRefreshCw, FiRotateCcw } from 'react-icons/fi';
import {
  addDays, assemblePlan, changeStart, isCurriculum, kstDate, learningSummary, preparePlan, reopenLastWeek, weekProgress, WEEK_COUNT,
} from '../../lib/curriculum.js';
import { convertTierLevel } from '../../lib/utils.js';
import styles from './Curriculum.module.css';

const defaultWeeks = () => Array.from({ length: WEEK_COUNT }, (_, i) => ({
  start: addDays(kstDate(), i * 7), done: false, tasks: [],
}));
const taskKey = task => task.kind + task.problemId;
const taskLabel = task => (task.kind === 'review' ? '복습 ' : '') + task.problemId + '번';
const time = week => week.tasks.reduce((sum, task) => sum + task.minutes, 0);
const range = week => week.start.slice(5).replace('-', '.') + ' – ' + addDays(week.start, 6).slice(5).replace('-', '.');

function Difference({ before, after }) {
  const removed = before.tasks.filter(task => !after.tasks.some(next => taskKey(next) === taskKey(task)));
  const added = after.tasks.filter(task => !before.tasks.some(old => taskKey(old) === taskKey(task)));
  const moved = before.start !== after.start;
  const reordered = !removed.length && !added.length && before.tasks.some((task, i) => taskKey(task) !== taskKey(after.tasks[i]));
  return (
    <div className={styles.diff}>
      {moved && <p>{before.start} → {after.start}</p>}
      {!!removed.length && <p>제외 · {removed.map(taskLabel).join(', ')}</p>}
      {!!added.length && <p>추가 · {added.map(taskLabel).join(', ')}</p>}
      {reordered && <p>풀이 순서 변경 · 기존 {before.tasks.map(taskLabel).join(' → ')}</p>}
      {!reordered && !added.length && !removed.length && <p>과제 유지</p>}
    </div>
  );
}

function Task({ task, reviews, onRetry, onOpenProblem, status, checking }) {
  const review = task.kind === 'review';
  const note = review && reviews.find(item => String(item.problemId) === task.problemId);
  const attempt = note?.attempts?.at(-1);
  const retry = attempt && onRetry;
  return (
    <li>
      <button type="button" className={styles.task}
        onClick={() => retry ? onRetry(note, attempt) : onOpenProblem(task.problemId)}>
        <span className={review ? styles.review : styles.level}>{review ? '복습' : task.tier}</span>
        <span><b>{task.problemId}번</b> {review ? note?.title || task.topic : task.title}
          <span className={styles.destination}>
            {status !== undefined && <span className={styles.mark} data-passed={status === true}>
              {status === null ? checking ? <Skeleton variant="inline" label="확인 중" /> : '미확인' : status ? <><FiCheck aria-hidden />{review ? '복습 통과' : '해결'}</> : review ? '복습 대기' : '미해결'}
            </span>}
            {retry ? '최근 시도로 재도전' : '문제 열기'}
          </span>
        </span>
        <span className={styles.duration}>{task.minutes}분 <FiChevronRight aria-hidden /></span>
      </button>
    </li>
  );
}

function Planner({ memberId, active = true, plan: saved, planHistory = [], activities, solves, coverage, reviews = [], onOpenProblem, onRetry, onSavePlan, dailyUsage, recent }) {
  const [starting, setStarting] = useState(false);
  const [archive, setArchive] = useState(-1);
  const past = planHistory[archive];
  const plan = starting ? null : saved;
  const [weeks, setWeeks] = useState(() => plan?.weeks ?? defaultWeeks());
  const [goal, setGoal] = useState(plan?.goal ?? 11);
  const [minutes, setMinutes] = useState(plan?.minutes ?? 90);
  const [preview, setPreview] = useState(null);
  const [aiStatus, setAiStatus] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const controller = useRef(null);
  const summary = learningSummary({ activities, solves, reviews, coverage });
  const { counts } = summary;
  const next = weeks.findIndex(week => !week.done);
  const last = weeks.findLastIndex(week => week.done);
  const scheduled = preview || plan;
  const changed = plan && (minutes !== plan.minutes || goal !== plan.goal);
  const moved = plan && weeks.some((week, i) => week.start !== plan.weeks[i].start);
  const scheduleOnly = moved && !changed;
  const canEdit = !past && !preview && !changed && !moved;
  const settings = { goal, minutes, weeks, reviews, summary };
  const prepared = preparePlan(settings);
  const usesAi = prepared.request.slots.some(Boolean);
  const [check, setCheck] = useState({ statuses: {} });
  const [refresh, setRefresh] = useState(0);
  const forceLookup = useRef(false);
  const showProgress = Boolean(plan && !past && !preview);
  const needsLookup = showProgress && weeks.some(week => week.tasks.some(task => task.kind === 'problem'));
  const progress = weeks.map(week => weekProgress(week, check.statuses, activities, reviews));

  useEffect(() => {
    if (!active || !needsLookup) return;
    let request;
    async function load() {
      if (request || document.hidden) return;
      const current = new AbortController();
      request = current;
      setCheck(previous => ({ ...previous, checking: true }));
      try {
        const url = forceLookup.current ? '/api/curriculum?refresh=1' : '/api/curriculum';
        forceLookup.current = false;
        const response = await fetch(url, { cache: 'no-store',
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(13000)]) });
        const result = await response.json();
        if (current.signal.aborted) return;
        if (result.code === 'SOLVES_REQUIRED') return setCheck({ statuses: {}, connect: true });
        if (!response.ok || result.memberId !== memberId || !result.statuses) throw new Error();
        setCheck({ statuses: result.statuses });
      } catch {
        if (!current.signal.aborted) setCheck(previous => ({ ...previous, checking: false }));
      } finally {
        request = null;
      }
    }
    void load();
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      request?.abort();
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [active, memberId, needsLookup, refresh]);

  useEffect(() => () => controller.current?.abort(), []);

  function reset() {
    setPreview(null);
    setError(null);
    setNotice('');
    if (plan) {
      setWeeks(plan.weeks);
      setGoal(plan.goal);
      setMinutes(plan.minutes);
    }
  }

  async function generate(event) {
    event.preventDefault();
    if (busy) return;
    // Enter in the date field should keep the existing tasks and avoid an AI request.
    if (scheduleOnly && event.nativeEvent.submitter?.value !== 'generate') return save({ ...plan, weeks });
    setError(null);
    setNotice('');
    setAiStatus('');
    setBusy('generate');
    controller.current = new AbortController();
    try {
      let result = {};
      if (usesAi) {
        const response = await fetchWithProgress('/api/curriculum', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...prepared.request, memberId }), signal: controller.current.signal,
        }, setAiStatus);
        result = await response.json();
        if (result.code === 'DAILY_LIMIT' && result.quota) dailyUsage?.markExhausted(result.quota);
        else void dailyUsage?.refresh();
        if (!response.ok) {
          setError(result);
          return;
        }
      }
      const proposal = assemblePlan(prepared, result);
      if (!proposal.weeks.some(week => !week.done && week.tasks.length)) {
        setError({ error: result.notice || '배정할 복습이 없어요. 새 문제는 주 30분부터 시작할 수 있어요.' });
        return;
      }
      setPreview(proposal);
      setNotice(result.notice || '');
    } catch {
      setError({ error: '계획을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' });
    } finally {
      setBusy('');
    }
  }

  async function save(value, action = starting ? 'restart' : undefined) {
    if (busy) return;
    setBusy('save');
    setError(null);
    try {
      await onSavePlan(value, action);
      setPreview(null);
      setNotice('저장했어요.');
    } catch {
      setError({ error: '저장하지 못했어요. 변경 내용을 확인하고 다시 저장해 주세요.' });
    } finally {
      setBusy('');
    }
  }

  function complete() {
    if (!progress[next]?.ready) return;
    const updated = weeks.map((week, i) => i === next ? { ...week, done: true } : week);
    save({ ...plan, weeks: updated }, 'complete');
  }

  return (
    <section className={styles.root} aria-label="AI 커리큘럼">
      {!!planHistory.length && <div className={styles.history}>
        <button type="button" aria-expanded={!!past} disabled={!!busy}
          onClick={() => setArchive(past ? -1 : 0)}><FiCalendar aria-hidden />
          {past ? '현재 계획으로 돌아가기' : '이전 계획 보기 · ' + planHistory.length}
        </button>
        {past && <select aria-label="이전 계획 선택" value={archive} onChange={e => setArchive(Number(e.target.value))}>
          {planHistory.map((item, i) => <option key={i} value={i}>
            {planHistory.length - i}회차 · {item.weeks[0].start} · {convertTierLevel(item.goal)}
          </option>)}
        </select>}
      </div>}
      {past ? <header className={styles.heading}>
        <div><h3>이전 계획 · 읽기 전용</h3>
          <p>{past.weeks[0].start} – {addDays(past.weeks.at(-1).start, 6)} · 목표 {convertTierLevel(past.goal)} · 주 {past.minutes}분</p>
        </div>
      </header> : <>
      <header className={styles.heading}>
        <div>
          <h3>{next < 0 ? '4주 계획을 마쳤어요' : plan ? '나의 4주 계획' : '4주 학습 계획 만들기'}</h3>
          {plan && <p>{plan.basis || '복습 중심'} → 목표 {convertTierLevel(plan.goal)} · 주 {plan.minutes}분</p>}
        </div>
        {plan && <span className={styles.progress}>{next < 0 ? WEEK_COUNT : next} / {WEEK_COUNT}주 완료</span>}
      </header>

      {next < 0 && <div className={styles.history}>
        <button type="button" className={styles.primary} disabled={!!busy}
          onClick={() => { reset(); setWeeks(defaultWeeks()); setStarting(true); }}>
          <FiArrowRight aria-hidden />새 커리큘럼 시작
        </button>
        <p className={styles.hint}>새 계획을 저장하면 이 계획은 이전 계획에서 볼 수 있어요.</p>
      </div>}
      {starting && <div className={styles.history}>
        <button type="button" disabled={!!busy} onClick={() => {
          reset(); setWeeks(saved.weeks); setGoal(saved.goal); setMinutes(saved.minutes); setStarting(false);
        }}>새 계획 취소</button>
        <p className={styles.hint}>저장 전까지 기존 4주 계획이 유지돼요.</p>
      </div>}

      {next >= 0 && <>
        <div className={styles.summary}>
          <strong>최근 28일</strong>
          <span>에디터 {counts.attempted}문제 시도</span>
          <span>복습 {counts.reviewPassed}개 통과 · {counts.reviewFailed}개 실패</span>
          <span>solved.ac {counts.coverage === 'unavailable' ? '해결 기록 미확인'
            : counts.solved + '문제 해결' + (counts.coverage === 'partial'
              ? ' (일부 · ' + summary.solveFrom.slice(5) + ' ~ ' + summary.solveTo.slice(5) + ')' : '')}</span>
        </div>
        {!preview && <form className={styles.controls} onSubmit={generate}>
          <fieldset disabled={!!busy}>
            <label>목표 티어
              <select value={goal} onChange={event => setGoal(Number(event.target.value))}>
                {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{convertTierLevel(i + 1)}</option>)}
              </select>
            </label>
            <label>주당 시간 (분)
              <input type="number" required min="1" max="10080" value={minutes}
                onChange={event => setMinutes(event.target.value === '' ? '' : Number(event.target.value))} />
            </label>
            <label>{next + 1}주차 시작일
              <input type="date" key={weeks[next].start} defaultValue={weeks[next].start} required
                min={next ? addDays(weeks[next - 1].start, 7) : '2000-01-01'} max="9999-12-01"
                onChange={event => {
                  const date = event.target.value;
                  if (date && event.target.validity.valid) setWeeks(changeStart(weeks, next, date));
                }} />
            </label>
          </fieldset>
          <div className={styles.actions}>
            {scheduleOnly && <button type="submit" className={styles.primary} disabled={!!busy}>일정만 저장</button>}
            <button type="submit" value="generate" className={scheduleOnly ? undefined : styles.primary} disabled={!!busy}>
              {plan ? <FiRefreshCw aria-hidden /> : <FiArrowRight aria-hidden />}
              {busy === 'generate' ? <Skeleton variant="inline" label="계획 만드는 중" /> : plan
                ? (usesAi ? 'AI로 남은 주차 다시 제안' : '남은 복습 다시 배정') : '계획 미리보기'}
            </button>
            {(changed || moved) && <button type="button" disabled={!!busy} onClick={reset}>변경 취소</button>}
          </div>
          {busy === 'generate' && usesAi && <AiProgress kind="curriculum" text={aiStatus} />}
          {scheduleOnly && <p className={styles.hint}>일정만 저장하면 기존 과제와 완료한 주차를 유지하고 AI를 사용하지 않아요.</p>}
          <p className={styles.hint}>새 문제 30분 · 복습 15분 기준 · {usesAi
            ? '생성 시 AI 추천 1회 사용' : '복습만 배정 · AI 사용 없음'}</p>
        </form>}
      </>}
      <div role="status">
        {notice && <p className={styles.hint}>{notice}</p>}
        {busy === 'save' && <p>저장 중…</p>}
        {preview && <div className={styles.preview}>
          <strong>{plan ? '변경안' : '미리보기'} · {preview.basis && preview.basis + ' → '}
            목표 {convertTierLevel(preview.goal)} · 주 {preview.minutes}분</strong>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={!!busy} onClick={() => save(preview)}>
              <FiCheck aria-hidden />{plan ? '변경 확정' : '계획 저장'}
            </button>
            <button type="button" disabled={!!busy} onClick={reset}>{plan ? '취소 · 기존 계획 유지' : '다시 설정'}</button>
          </div>
        </div>}
      </div>
      {error && <p role="alert" className={styles.error}>{error.error}
        {error.code === 'SOLVES_REQUIRED' && <a href="/api/auth/solved-ac">다시 로그인</a>}
      </p>}

      {!scheduled && <div className={styles.empty}>
        <FiCalendar aria-hidden />
        <strong>첫 주에 풀 문제부터 정해 보세요</strong>
        <p>현재 티어와 목표에 맞춰 미해결 문제와 오답 복습을 배치해요.</p>
        <p>기록이 적으면 기준 난이도부터 시작해요.</p>
      </div>}

      </>}
      {showProgress && next >= 0 && <div className={styles.tracking}>
        <span>새 문제는 solved.ac 해결, 복습은 오답노트 재도전 통과로 집계해요.</span>
        {needsLookup && <button type="button" disabled={check.checking || !!busy} onClick={() => { forceLookup.current = true; setRefresh(n => n + 1); }}>
          <FiRefreshCw aria-hidden />{check.checking ? <Skeleton variant="inline" label="확인 중" /> : '진행률 새로고침'}
        </button>}
        {needsLookup && !check.checking && progress.some(item => item.unknown) &&
          <span role="status">{check.connect ? <a href="/api/auth/solved-ac">다시 로그인</a>
            : '확인하지 못한 문제가 있어요. 잠시 후 진행률을 새로고침해 주세요.'}</span>}
      </div>}
      {(past || scheduled) && <ol className={styles.weeks}>
        {(past?.weeks ?? preview?.weeks ?? weeks).map((week, index) => (
          <li key={index} className={styles.week} data-current={!past && index === next}>
            <div className={styles.weekTitle}>
              <span className={styles.number}>{index + 1}주차</span>
              <h4>{week.topic}</h4>
              {showProgress && !!week.tasks.length && <span className={styles.tally} data-ready={progress[index].ready}>
                {progress[index].unknown && (check.checking ? <Skeleton variant="inline" label="확인 중" /> : '확인된 수 · ')}
                {progress[index].count}/{week.tasks.length}문제
              </span>}
              {week.done && <span className={styles.complete}>{week.tasks.length ? <><FiCheck aria-hidden />완료</> : '건너뜀'}</span>}
            </div>
            <p className={styles.date}>{range(week)} · 예상 {time(week)}분</p>
            {!past && preview && plan && !week.done && <Difference before={plan.weeks[index]} after={week} />}
            {week.reason && <p className={styles.reason}>{week.reason}</p>}
            {!!week.tasks.length && <ul>
              {week.tasks.map((task, i) => <Task key={taskKey(task)} {...{ task, reviews, onRetry, onOpenProblem }}
                status={showProgress ? progress[index].states[i] : undefined} checking={check.checking} />)}
            </ul>}
            {index === last && canEdit && <div className={styles.undo} data-recent={recent === index}>
              <span role="status">{recent === index && (index + 1) + (week.tasks.length ? '주차를 완료했어요.' : '주차를 건너뛰었어요.')}</span>
              <button type="button" disabled={!!busy} onClick={() => save(reopenLastWeek(plan), 'undo')}>
                <FiRotateCcw aria-hidden />{recent === index ? '실행 취소' : week.tasks.length ? '완료 취소' : '건너뛰기 취소'}
              </button>
            </div>}
            {index === next && canEdit && !!week.tasks.length && progress[index].ready && !check.checking &&
              <p role="status" className={styles.success}>이번 주차의 모든 문제를 해결했어요!</p>}
            {index === next && canEdit && <button type="button" className={styles.finish}
              disabled={!!busy || !progress[index].ready || (check.checking && week.tasks.some(task => task.kind === 'problem'))} onClick={complete}><FiCheck aria-hidden />
              {week.tasks.length ? (index + 1) + '주차 완료' : '빈 주차 건너뛰기'}
            </button>}
          </li>
        ))}
      </ol>}
    </section>
  );
}

function Course({ plan, onSavePlan, ...props }) {
  // The editor remounts when a save commits. Keep the short undo notice above it.
  const [recent, setRecent] = useState(null);
  useEffect(() => {
    if (!recent) return;
    const timer = setTimeout(() => setRecent(null), 5000);
    return () => clearTimeout(timer);
  }, [recent]);
  async function save(value, action) {
    const complete = action === 'complete';
    await onSavePlan(value, complete ? undefined : action);
    setRecent(complete ? { index: value.weeks.findLastIndex(week => week.done) } : null);
  }
  return <Planner key={JSON.stringify(plan)} plan={plan} onSavePlan={save} recent={recent?.index} {...props} />;
}

export default function Curriculum({ member, plan, ...props }) {
  if (!member) return <p className={styles.empty}>로그인하면 나만의 4주 계획을 만들 수 있어요.</p>;
  if (plan && !isCurriculum(plan)) return <p role="alert">저장된 계획을 읽을 수 없어요. 새로고침해서 다시 확인해 주세요.</p>;
  return <Course key={member.id} memberId={member.id} plan={plan} {...props} />;
}
