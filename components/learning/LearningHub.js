'use client';

import Skeleton from '../UI/Skeleton.js';
import { dismissDialog } from '../../lib/dialogMotion.js';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PiGraduationCap, PiX } from 'react-icons/pi';
import RetryEditor from './RetryEditor';
import GoalPanel, { GoalSummary } from './GoalPanel';
import { unavailableCoverage } from '../../lib/learning.js';
import styles from './LearningHub.module.css';

const Profile = lazy(() => import('./LearningProfile'));
const pages = [
  ['dashboard', '대시보드', lazy(() => import('./LearningDashboard'))],
  ['goals', '학습 목표', GoalPanel],
  ['reviews', '오답노트', lazy(() => import('./ReviewNotebook'))],
  ['plan', '커리큘럼', lazy(() => import('./Curriculum'))],
  ['profile', '프로필'],
];

export default function LearningHub({ learning, member, onOpenProblem, onGoalAction, onDownload, problemError, dailyUsage, profile, onRecommend }) {
  const { tab, setTab, data, error, external, pending, saving, loading, screenProps } = learning;
  const [retry, setRetry] = useState(null);
  const [visited, setVisited] = useState([]);
  const dialog = useRef(null);
  const body = useRef(null);
  const showing = Boolean(tab);
  if (tab && !visited.includes(tab)) setVisited([...visited, tab]);

  useEffect(() => {
    const element = dialog.current;
    if (showing) element.showModal();
    else element.close();
    return () => element.close();
  }, [showing]);

  useEffect(() => {
    body.current.scrollTop = 0;
    if (retry) body.current.querySelector('textarea')?.focus({ preventScroll: true });
  }, [tab, retry]);

  function navigate(id) {
    setRetry(null);
    const needsProgress = ['dashboard', 'goals'].includes(id) && !['dashboard', 'goals'].includes(tab);
    if (id && (tab === 'profile' || needsProgress)) learning.open(id);
    else setTab(id);
  }

  function dismiss(event) { dismissDialog(event, () => navigate(null)); }

  function goalAction(kind) {
    if (kind === 'review') {
      navigate('reviews');
      return;
    }
    navigate(null);
    onGoalAction(kind);
  }

  async function openProblem(id) {
    if (await onOpenProblem(id)) navigate(null);
  }

  const props = {
    member, activities: data?.activities ?? [], reviews: data?.reviews ?? [], plan: data?.plan ?? null,
    coverage: external?.coverage ?? unavailableCoverage(), solves: external?.solves ?? [],
    ...screenProps, onOpenProblem: openProblem,
    onRetry: (review, attempt) => { setRetry({ review, attempt }); setTab('reviews'); },
  };

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby="learning-title"
      onCancel={dismiss}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 's') { event.preventDefault(); event.stopPropagation(); }
      }}>
      <header data-window-head="" className={styles.header}>
        <h2 id="learning-title"><PiGraduationCap aria-hidden="true" />내 학습</h2>
        <span>@{member.handle}</span>
        {(tab === 'dashboard' || tab === 'goals') &&
          <button type="button" className={styles.refresh} onClick={() => learning.refreshSolves(true)}
            disabled={learning.syncing}>{learning.syncing ? <Skeleton variant="inline" label="조회 중" /> : '기록 새로고침'}</button>}
        <button type="button" data-window-close="" aria-label="학습 닫기" onClick={dismiss}><PiX aria-hidden="true" /></button>
      </header>
      <nav data-window-nav="" className={styles.nav} aria-label="학습 메뉴">
        {pages.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={id === tab} onClick={() => navigate(id)}>{label}</button>
        ))}
      </nav>
      <div className={styles.body} ref={body}>
        {learning.failed && <div className={styles.notice} role="alert">
          학습 활동을 아직 저장하지 못했습니다.
          <button type="button" onClick={learning.flush}>다시 전송</button>
        </div>}
        {problemError && <p role="alert">{problemError}</p>}
        {tab === 'profile' && <Suspense fallback={<Skeleton variant="profile" label="프로필을 여는 중" />}>
          <Profile {...profile} onOpenProblem={openProblem} onRecommend={text => { navigate(null); onRecommend(text); }} />
        </Suspense>}
        {tab !== 'profile' && error && <div className={styles.notice} role="alert">{error}
          {(!pending || !data) && <button type="button" onClick={learning.refresh}>다시 불러오기</button>}
        </div>}
        {saving && <p role="status">저장 중…</p>}
        {pending && !saving && <div className={styles.notice}>
          {pending.kind === 'plan' ? '커리큘럼' : pending.value.problemId + '번 오답'} 저장 대기 중
          {learning.volatile && <strong>이 탭을 닫기 전에 내려받아 주세요.</strong>}
          <button type="button" disabled={!data || loading} onClick={() => learning.retrySave().catch(() => {})}>다시 저장</button>
          <button type="button" onClick={() => onDownload('학습-변경.json', JSON.stringify(pending))}>내 변경 내려받기</button>
          <button type="button" disabled={loading} onClick={() => {
            if (window.confirm('저장 대기 중인 변경을 버리고 최신 기록을 불러올까요?')) {
              setRetry(null);
              setVisited([tab]);
              learning.discard();
            }
          }}>변경 버리기</button>
        </div>}
        {tab !== 'profile' && loading && !data && <Skeleton variant={tab} label="학습 기록을 불러오는 중" />}
        {data && <>
          {retry && <RetryEditor key={retry.attempt.id} memberId={member.id} {...retry}
            review={data.reviews.find(item => item.id === retry.review.id) ?? retry.review}
            onBack={() => setRetry(null)} onSave={props.onSaveReview} onComplete={learning.record} busy={saving} />}
          {pages.map(([id, , Screen]) => Screen && visited.includes(id) && (!['dashboard', 'goals'].includes(id) || tab === id) && (
            <div key={id} hidden={id !== tab || Boolean(retry)}>
              <Suspense fallback={<Skeleton variant={id} label="학습 화면을 여는 중" />}>
                {id === 'goals' ? <Screen goals={learning.goals} onAction={goalAction} />
                  : <Screen {...props} dailyUsage={dailyUsage} active={tab === id && !retry}
                    goals={id === 'dashboard' && <GoalSummary goals={learning.goals} onOpen={() => navigate('goals')} />} />}
              </Suspense>
            </div>
          ))}
        </>}
      </div>
    </dialog>
  );
}
