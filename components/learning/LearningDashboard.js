'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { summarizeLearningDashboard } from './learningDashboardStats.js';
import styles from './LearningDashboard.module.css';

const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
const kindLabels = { test: '테스트', review: '복습' };
const outcomeLabels = { passed: '통과', failed: '실패', unverified: '결과 미확인' };
const numberFormat = new Intl.NumberFormat('ko-KR');

function shortDate(date) {
  const [, month, day] = date.split('-');
  return `${Number(month)}월 ${Number(day)}일`;
}

function dateRange({ from, to }) {
  return from === to ? shortDate(from) : `${shortDate(from)} ~ ${shortDate(to)}`;
}

function Metric({ label, count, unit }) {
  return (
    <div className={styles.metric}>
      <dt>{label}</dt>
      <dd className={count === null ? styles.unknownMetric : undefined}>
        {count === null ? '미확인' : <>{numberFormat.format(count)} <span>{unit}</span></>}
      </dd>
    </div>
  );
}

function StudyCalendar({ days, firstWeekday, labelId }) {
  return (
    <section className={styles.calendar} aria-labelledby={labelId}>
      <div className={styles.sectionHeading}>
        <h2 id={labelId}>학습 달력</h2>
        <span className={styles.calendarLegend}>학습한 날</span>
      </div>
      <div className={styles.weekdays} aria-hidden="true">
        {weekdays.map(day => <span key={day}>{day}</span>)}
      </div>
      <ol className={styles.days} role="list">
        {days.map(({ date, active, today, future }, index) => (
          <li key={date} data-active={active} data-future={future}
            aria-current={today ? 'date' : undefined}
            style={index === 0 ? { gridColumnStart: firstWeekday + 1 } : undefined}>
            <span aria-hidden="true">{Number(date.slice(-2))}</span>
            <span className={styles.srOnly}>
              {shortDate(date)}{future ? '' : active ? ', 학습함' : ', 학습 기록 없음'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function TagTable({ tags, coverage, labelId }) {
  const noteId = `${labelId}-note`;
  return (
    <section className={styles.panel} aria-labelledby={labelId}>
      <h2 id={labelId}>알고리즘별 기록</h2>
      {tags.length ? (
        <>
          <p id={noteId} className={styles.smallPrint}>한 문제는 각 태그에서 한 번씩 집계돼요.</p>
          <table className={styles.tagTable} aria-labelledby={labelId} aria-describedby={noteId}>
            <thead>
              <tr>
                <th scope="col">태그</th>
                <th scope="col">solved.ac <span>해결</span></th>
                <th scope="col">에디터 <span>시도</span></th>
              </tr>
            </thead>
            <tbody>
              {tags.map(({ tag, solved, attempted }) => (
                <tr key={tag}>
                  <th scope="row">{tag}</th>
                  <td>{solved || coverage.status === 'complete'
                    ? numberFormat.format(solved)
                    : <span className={styles.smallPrint}>미확인</span>}</td>
                  <td>{numberFormat.format(attempted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : <p className={styles.empty}>이번 달에 알고리즘 태그가 있는 기록이 없어요.</p>}
    </section>
  );
}

function RecentProblems({ recent, labelId, onOpenProblem }) {
  return (
    <section className={styles.panel} aria-labelledby={labelId}>
      <h2 id={labelId}>최근 시도한 문제</h2>
      {recent.length ? (
        <ul className={styles.attempts} role="list">
          {recent.map(({ problemId, date, kind, outcome, solved }) => (
            <li key={problemId}>
              <div>
                {onOpenProblem
                  ? <button type="button" onClick={() => onOpenProblem(problemId)} aria-label={`${problemId}번 문제 열기`}>{problemId}번</button>
                  : <strong>{problemId}번</strong>}
                <p className={styles.smallPrint}>{shortDate(date)} · {kindLabels[kind]} {outcomeLabels[outcome]}</p>
              </div>
              <span className={styles.solveStatus} data-confirmed={solved}>
                {solved ? 'solved.ac 해결 확인' : 'solved.ac 해결 미확인'}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>이번 달에 시도한 문제가 여기에 표시돼요.</p>}
    </section>
  );
}

function MemberDashboard({ member, activities, solves, coverage, onOpenProblem, goals }) {
  const id = useId();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const data = useMemo(() => summarizeLearningDashboard({ activities, solves, coverage }, now), [activities, solves, coverage, now]);
  const { period, studyDayCount, streaks, solvedCount } = data;
  const solveCoverage = data.coverage;
  const solveCount = solvedCount || solveCoverage.status === 'complete' ? solvedCount : null;

  return (
    <div className={styles.dashboard} role="region" aria-labelledby={`${id}-title`}>
      <div className={styles.content}>
        <header className={styles.header}>
          {/* 창 제목(내 학습)과 탭(대시보드)을 반복하지 않고 집계 기간을 제목으로 쓴다. */}
          <div>
            <h1 id={`${id}-title`}>{period.year}년 {period.month}월 기록</h1>
            <p className={styles.smallPrint}>{dateRange(period)} · 한국 시간{member.handle && ` · ${member.handle}`}</p>
          </div>
        </header>

        {goals}
        <div className={styles.overview}>
          <section className={styles.solvePanel} aria-labelledby={`${id}-solved`}>
            <h2 id={`${id}-solved`}>solved.ac 해결 기록</h2>
            <dl className={styles.metrics}>
              <Metric label="이번 달 해결" count={solveCount} unit="문제" />
            </dl>
            {solveCoverage.from && <p className={styles.smallPrint}>조회 기간 {dateRange(solveCoverage)}</p>}
            {solveCoverage.status === 'partial' && <p className={styles.notice}>일부 기록만 확인됐어요.</p>}
            {solveCoverage.status === 'unavailable' && <p className={styles.notice}>이번 달 해결 기록을 확인할 수 없어요.</p>}
            {solveCoverage.status === 'complete' && solvedCount === 0 && <p className={styles.smallPrint}>아직 해결한 문제가 없어요.</p>}
          </section>

          <section className={styles.editorPanel} aria-labelledby={`${id}-editor`}>
            <h2 id={`${id}-editor`}>에디터 학습 기록</h2>
            {studyDayCount || streaks.longest ? <>
              <dl className={styles.metrics}>
                <Metric label="이번 달 학습" count={studyDayCount} unit="일" />
                <Metric label="현재 연속" count={streaks.current} unit="일" />
                <Metric label="최장 연속" count={streaks.longest} unit="일" />
              </dl>
              <p className={styles.smallPrint}>테스트를 끝내거나 복습을 완료한 날을 세어요. 연속일은 저장된 전체 기록을 기준으로 해요.</p>
            </> : <div className={styles.firstRecord}>
              <p>아직 이번 달 학습 기록이 없어요.</p>
              <p className={styles.smallPrint}>문제를 가져와 OUTPUT에서 예제를 모두 실행하거나 오답노트 복습을 완료하면 그날이 학습일로 기록돼요.</p>
            </div>}
          </section>
        </div>

        <div className={styles.details}>
          <div className={styles.activityDetails}>
            <StudyCalendar days={data.days} firstWeekday={period.firstWeekday} labelId={`${id}-calendar`} />
            <RecentProblems recent={data.recent} labelId={`${id}-recent`} onOpenProblem={onOpenProblem} />
          </div>
          <TagTable tags={data.tags} coverage={solveCoverage} labelId={`${id}-tags`} />
        </div>
      </div>
    </div>
  );
}

export default function LearningDashboard(props) {
  if (props.member) return <MemberDashboard key={props.member.id ?? props.member.handle} {...props} />;
  return (
    <div className={styles.dashboard}>
      <div className={styles.content}>
        <p className={styles.empty}>solved.ac로 로그인하면 내 학습 기록을 볼 수 있어요.</p>
      </div>
    </div>
  );
}
