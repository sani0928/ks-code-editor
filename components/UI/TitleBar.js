'use client';

import { useEffect, useRef, useState } from 'react';
import UpdateHistory from './UpdateHistory';
import SolvedAcLogin from './SolvedAcLogin';
import AiDailyUsage from './AiDailyUsage';
import MockExam from '../Exam/MockExam';
import { getTierColor } from '../../lib/utils';

export default function TitleBar({
  problemNumber, onProblemNumberChange, onLoadProblem, isLoadingProblem, setArchiveSlot,
  currentProblemNumber, account, dailyUsage, profileTier, loginAvailable, onOpenProfile, onLogout, isLoggingOut,
  tools, setTools, mobile, onCopyCode, codeAvailable, onOpenLearning, learningPending, styleCss,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showUpdates, setShowUpdates] = useState(false);
  const moreButton = useRef(null);

  useEffect(() => {
    function update() { setIsFullscreen(Boolean(document.fullscreenElement)); }
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
  }

  return (
    <header className="workspace-titlebar">
      <button type="button" className="workspace-title" onClick={toggleFullscreen}
        title={isFullscreen ? '전체화면 종료' : '전체화면'}>KS Code Editor</button>
      <form onSubmit={event => { event.preventDefault(); onLoadProblem(); }}>
        <input aria-label="백준 문제 번호" type="text" inputMode="numeric" placeholder={mobile ? "문제 번호" : "백준 문제 번호"}
          value={problemNumber} onChange={event => onProblemNumberChange(event.target.value)} maxLength={9} />
        <button type="submit" disabled={isLoadingProblem || !problemNumber.trim()}>
          {isLoadingProblem ? '불러오는 중…' : <><span className="workspace-problem-prefix">백준 문제 </span>가져오기</>}
        </button>
        <span ref={setArchiveSlot} className="workspace-archive-slot" />
      </form>
      <MockExam tools={tools} key={account?.id ?? 'guest'} scope={String(account?.id ?? 'guest')}
        styleCss={styleCss} initialProblem={currentProblemNumber} />
      <div className="workspace-profile">
        {account ? (
          <button type="button" onClick={onOpenProfile} disabled={isLoggingOut} aria-haspopup="dialog"
            aria-label={`${account.handle} 프로필 열기`} title={account.handle}>
            <span style={profileTier ? { color: getTierColor(profileTier) } : undefined}>@{account.handle}</span>
          </button>
        ) : (
          <SolvedAcLogin compact={mobile} available={loginAvailable} pending={account === undefined} />
        )}
      </div>
      <div className="workspace-submit">

        <button className="desktop-copy" type="button" onClick={onCopyCode} disabled={!codeAvailable}>코드 복사</button>
        {currentProblemNumber && <a href={`https://www.acmicpc.net/submit/${encodeURIComponent(currentProblemNumber)}`}
          target="_blank" rel="noopener noreferrer">백준 제출</a>}
      </div>
      <button type="button" ref={moreButton} popoverTarget="workspace-more">더보기</button>
      <div id="workspace-more" popover="auto" className="workspace-more" ref={setTools}
        onClick={event => {
          if (event.target.closest('button')) event.currentTarget.hidePopover();
        }}>
        {account && <>
          <button type="button" onClick={onOpenLearning}>내 학습{learningPending && ' · 저장 대기'}</button>
          <AiDailyUsage dailyUsage={dailyUsage} />
        </>}
        <a href="/about" target="_blank" rel="noopener noreferrer">기능 소개 ↗</a>
        <a href="/guide" target="_blank" rel="noopener noreferrer">시작 가이드 ↗</a>
        <button type="button" aria-haspopup="dialog" onClick={() => setShowUpdates(true)}>업데이트 내역</button>
        {account && <button type="button" onClick={onLogout} disabled={isLoggingOut}>
          {isLoggingOut ? '로그아웃 중…' : '로그아웃'}
        </button>}
      </div>
      {showUpdates && <UpdateHistory onClose={() => {
        setShowUpdates(false);
        moreButton.current?.focus({ preventScroll: true });
      }} />}
    </header>
  );
}
