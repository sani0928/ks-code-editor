'use client';

import { useEffect, useRef, useState } from 'react';
import { requestLearning } from '../../lib/learningClient.js';
import LearningGoals from './LearningGoals';
import styles from './LearningHub.module.css';

export function GoalSummary({ goals: { settings, progress, error }, onOpen }) {
  if (!settings?.enabled || error) return null;
  const { solvedCount, coverage, reviewCount } = progress;
  return (
    <button type="button" className={styles.goalSummary} onClick={onOpen}>
      <strong>이번 주 목표</strong>
      <span>solved.ac {coverage === 'partial' && '일부 확인 · '}
        {solvedCount ?? '미확인'} / {settings.weeklyTarget}문제</span>
      <span>에디터 복습 {reviewCount}건 완료</span>
      <span>목표 보기 →</span>
    </button>
  );
}

export default function GoalPanel({ goals, onAction }) {
  const { record, settings, progress, error, reload, busy, onSave } = goals;
  const [shown, setShown] = useState(null);
  const pending = useRef(null);
  const reached = settings?.enabled && settings.notificationsEnabled
    && progress.solvedCount >= settings.weeklyTarget;
  const week = progress?.weekStart;
  const key = reached ? week + ':' + record.revision : null;
  const claim = key && record.notifiedWeek !== week && !error && !busy;

  useEffect(() => {
    if (!claim) return;
    // Strict Mode can subscribe twice before the first request finishes.
    if (pending.current?.key !== key) {
      pending.current = { key, result: requestLearning(record.memberId,
        { kind: 'notice', revision: record.revision, value: week }, '/goals') };
    }
    let active = true;
    pending.current.result.then(({ claimed }) => {
      if (active && claimed) setShown(key);
    }).catch(() => {
      // A missed notice is preferable to showing an unclaimed duplicate.
      if (active) pending.current = null;
    });
    return () => { active = false; };
  }, [claim, key, record, week]);

  const warning = error && (
    <div className={styles.notice} role="alert">{error}
      <button type="button" onClick={reload}>목표 다시 불러오기</button>
    </div>
  );
  if (!record) return warning || <p role="status">주간 목표를 불러오는 중…</p>;
  const notice = key && key === shown ? '이번 주 목표 ' + settings.weeklyTarget + '문제를 달성했어요!' : null;
  return (
    <>
      {warning}
      <LearningGoals key={record.memberId} settings={settings} progress={{ ...progress, notice }} busy={busy}
        onSave={onSave} onAction={onAction} />
    </>
  );
}
