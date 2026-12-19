'use client';

import Skeleton from '../UI/Skeleton.js';
import { useId, useRef, useState } from 'react';
import { PiArrowRight, PiBell, PiCheckCircle, PiFlag, PiGear, PiTrophy } from 'react-icons/pi';
import styles from './LearningGoals.module.css';

const numberFormat = new Intl.NumberFormat('ko-KR');
const defaultSettings = {
  enabled: false, weeklyTarget: 3, showWidget: false, notificationsEnabled: false,
};

function WeekRange({ weekStart, weekEnd }) {
  return (
    <span className={styles.weekRange}>
      <time dateTime={weekStart}>{weekStart} (월)</time>
      {' ~ '}
      <time dateTime={weekEnd}>{weekEnd} (일)</time>
      <span className={styles.timeZone}>한국 시간</span>
    </span>
  );
}

function remainingLabel(count, target) {
  if (count == null) return '이번 주 해결 기록을 확인할 수 없어요.';
  if (count === 0) return '이번 주 첫 문제를 풀어 보세요.';
  return `목표까지 ${numberFormat.format(target - count)}문제 남았어요.`;
}

function WeeklyProgress({ progress, target, headingId }) {
  const { solvedCount, reviewCount, coverage } = progress;
  const count = coverage === 'unavailable' ? null : solvedCount;
  const reached = count != null && count >= target;
  return (
    <section className={styles.weekly} aria-labelledby={headingId}>
      <div className={styles.panelHeading}>
        <h2 id={headingId}>이번 주 진행률</h2>
        {reached && <span className={styles.reached}><PiCheckCircle aria-hidden="true" />목표 달성</span>}
      </div>
      <WeekRange {...progress} />
      <div className={styles.metrics}>
        <div className={styles.solveMetric}>
          <p className={styles.source}>solved.ac 해결 기록</p>
          <p className={styles.count}>
            <strong data-unknown={count == null}>{count == null ? '미확인' : numberFormat.format(count)}</strong>
            <span>/ 목표 {target}문제</span>
          </p>
          {count != null && (
            <meter className={styles.meter} min={0} max={target} value={Math.min(count, target)}
              aria-label="확인된 해결 문제 수 기준 주간 목표 진행률" />
          )}
          {coverage === 'partial' && <p className={styles.detail}>일부 확인 · 조회된 기록만 반영했어요.</p>}
          {coverage === 'unavailable' && <p className={styles.detail}>이번 주 해결 기록을 확인할 수 없어요.</p>}
          {coverage === 'complete' && !reached && <p className={styles.detail}>{remainingLabel(count, target)}</p>}
        </div>
        <div className={styles.reviewMetric}>
          <p className={styles.source}>에디터 학습 기록</p>
          <p className={styles.count}><strong>{numberFormat.format(reviewCount)}</strong><span>건 완료</span></p>
          <p className={styles.detail}>오답 복습</p>
        </div>
      </div>
    </section>
  );
}

function Milestones({ milestones, headingId }) {
  return (
    <section aria-labelledby={headingId} className={styles.panel}>
      <h2 id={headingId}><PiTrophy aria-hidden="true" />학습 이정표</h2>
      {milestones.length ? (
        <ul className={styles.milestones} role="list">
          {milestones.map(({ id, title, description, date }) => (
            <li key={id}>
              <strong>{title}</strong>
              <time dateTime={date}>{date}</time>
              <p className={styles.detail}>{description}</p>
            </li>
          ))}
        </ul>
      ) : <p className={styles.detail}>알고리즘 유형별 해결과 오답 복습을 마치면 이정표가 여기에 표시돼요.</p>}
    </section>
  );
}

function SettingsFields({ settings, locked, onEdit, onSubmit }) {
  const id = useId();
  const savedKey = Object.keys(defaultSettings).map(key => settings[key]).join(':');
  const [form, setForm] = useState(() => ({
    savedKey, draft: { ...settings, weeklyTarget: String(settings.weeklyTarget) },
  }));
  if (form.savedKey !== savedKey) {
    setForm({ savedKey, draft: { ...settings, weeklyTarget: String(settings.weeklyTarget) } });
  }
  const { draft } = form;
  const target = Number(draft.weeklyTarget);
  const next = { ...draft,
    weeklyTarget: !draft.enabled && !(Number.isInteger(target) && target >= 1 && target <= 100)
      ? settings.weeklyTarget
      : target,
  };
  const changed = Object.keys(defaultSettings).some(key => next[key] !== settings[key]);

  function edit(key, value) {
    setForm(current => ({ ...current, draft: { ...current.draft, [key]: value } }));
    onEdit();
  }

  return (
    <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      if (!locked && changed) onSubmit(next);
    }}>
      <fieldset className={styles.fields} disabled={locked}>
        <label className={styles.option}>
          <input type="checkbox" checked={draft.enabled} onChange={event => edit('enabled', event.target.checked)}
            aria-labelledby={`${id}-enabled`} aria-describedby={`${id}-enabled-help`} />
          <span>
            <strong id={`${id}-enabled`}>주간 목표 사용</strong>
            <small id={`${id}-enabled-help`}>매주 월요일부터 일요일까지 해결한 문제를 확인해요.</small>
          </span>
        </label>
        <fieldset className={styles.fields} disabled={!draft.enabled}>
          <div className={styles.target}>
            <label htmlFor={`${id}-target`}>일주일에 해결할 문제 수</label>
            <div>
              <input id={`${id}-target`} type="number" inputMode="numeric" min={1} max={100} step={1} required
                value={draft.weeklyTarget} onChange={event => edit('weeklyTarget', event.target.value)}
                aria-describedby={`${id}-range`} />
              <span id={`${id}-range`}>1~100문제</span>
            </div>
          </div>
          <label className={styles.option}>
            <input type="checkbox" checked={draft.showWidget} onChange={event => edit('showWidget', event.target.checked)}
              aria-labelledby={`${id}-widget`} aria-describedby={`${id}-widget-help`} />
            <span>
              <strong id={`${id}-widget`}>학습 목표 위젯 표시</strong>
              <small id={`${id}-widget-help`}>에디터에 이번 주 목표 바로가기를 표시해요.</small>
            </span>
          </label>
          <label className={styles.option}>
            <input type="checkbox" checked={draft.notificationsEnabled} onChange={event => edit('notificationsEnabled', event.target.checked)}
              aria-labelledby={`${id}-notices`} aria-describedby={`${id}-notices-help`} />
            <span>
              <strong id={`${id}-notices`}>앱 내 알림 받기</strong>
              <small id={`${id}-notices-help`}>학습 목표 화면에서 이번 주 안내를 받아요.</small>
            </span>
          </label>
        </fieldset>
      </fieldset>
      <button className={styles.primaryButton} type="submit" aria-disabled={locked || !changed}>설정 저장</button>
    </form>
  );
}

function GoalSettings({ settings, heading, headingId, onSave, busy }) {
  const [status, setStatus] = useState('idle');
  const inFlight = useRef(false);

  async function save(next) {
    if (inFlight.current || busy) return;
    inFlight.current = true;
    setStatus('saving');
    try {
      await onSave(next);
      setStatus('saved');
    } catch {
      setStatus('error');
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} ref={heading} tabIndex={-1}><PiGear aria-hidden="true" />목표 설정</h2>
      <SettingsFields settings={settings} locked={busy || status === 'saving'}
        onEdit={() => setStatus('idle')} onSubmit={save} />
      <p className={styles.feedback} role="status">
        {status === 'saving' && '설정을 저장하는 중이에요.'}
        {status === 'saved' && '설정을 저장했어요.'}
      </p>
      {status === 'error' && (
        <p className={styles.error} role="alert">설정을 저장하지 못했어요. 입력한 설정을 다시 저장해 주세요.</p>
      )}
    </section>
  );
}

// Mount LearningGoals with a member ID key so each account owns its draft and save status.
export default function LearningGoals({ settings = defaultSettings, progress, onSave, onAction, busy = false }) {
  const id = useId();
  const settingsHeading = useRef(null);
  const nextAction = progress?.nextAction;

  return (
    <div className={styles.goals} role="region" aria-labelledby={`${id}-title`}>
      <header className={styles.header}>
        <h1 id={`${id}-title`}><PiFlag aria-hidden="true" />학습 목표</h1>
        <button className={`${styles.button} ${styles.jump}`} type="button" onClick={() => {
          const heading = settingsHeading.current;
          heading.scrollIntoView({ block: 'start' });
          const first = heading.parentElement.querySelector('input:enabled');
          (first ?? heading).focus({ preventScroll: true });
        }}>
          <PiGear aria-hidden="true" />목표 설정으로 이동
        </button>
      </header>
      {settings.enabled && settings.notificationsEnabled && progress?.notice && (
        <div className={styles.notice} role="status">
          <PiBell aria-hidden="true" /><p>{progress.notice}</p>
        </div>
      )}
      <div className={styles.layout}>
        <div className={styles.overview}>
          {settings.enabled ? (
            <>
              {progress ? <WeeklyProgress progress={progress} target={settings.weeklyTarget} headingId={`${id}-week`} /> : (
                <section className={styles.weekly} aria-labelledby={`${id}-week`}>
                  <h2 id={`${id}-week`}>이번 주 진행률</h2>
                  <p className={styles.detail} role="status">{busy ? <Skeleton label="학습 기록을 불러오는 중이에요." /> : '이번 주 학습 기록을 확인할 수 없어요.'}</p>
                </section>
              )}
              {nextAction && (
                <section className={styles.panel} aria-labelledby={`${id}-next`}>
                  <h2 id={`${id}-next`}>다음 학습</h2>
                  <button className={styles.button} type="button" disabled={busy} onClick={() => onAction(nextAction.kind)}>
                    {nextAction.label}<PiArrowRight aria-hidden="true" />
                  </button>
                </section>
              )}
              {progress && <Milestones milestones={progress.milestones} headingId={`${id}-milestones`} />}
            </>
          ) : (
            <div className={styles.weekly}>
              <h2>주간 목표가 꺼져 있어요</h2>
              <p className={styles.detail}>목표 설정에서 주간 목표를 켜고 나에게 맞는 문제 수를 정해 보세요.</p>
            </div>
          )}
        </div>
        <GoalSettings settings={settings} heading={settingsHeading} headingId={`${id}-settings`} onSave={onSave} busy={busy} />
      </div>
    </div>
  );
}

export function goalLabel(settings, progress) {
  if (!progress || progress.coverage === 'unavailable' || progress.solvedCount == null) return '해결 수 미확인';
  const partial = progress.coverage === 'partial' ? '일부 확인 ' : '';
  return `${partial}${numberFormat.format(progress.solvedCount)} / ${settings.weeklyTarget}문제`;
}

export function GoalWidget({ settings, progress, onOpen }) {
  if (!settings?.enabled || !settings.showWidget) return null;
  return (
    <button className={styles.widget} type="button" onClick={onOpen} aria-label={`이번 주 학습 목표 ${goalLabel(settings, progress)}`}>
      <PiFlag aria-hidden="true" />
      <span className={styles.widgetLabel}>이번 주</span>
      <span className={styles.widgetCount}>{goalLabel(settings, progress)}</span>
    </button>
  );
}
