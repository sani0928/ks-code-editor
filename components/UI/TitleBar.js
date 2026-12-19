'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import UpdateHistory from './UpdateHistory';
import SolvedAcLogin from './SolvedAcLogin';
import AiDailyUsage from './AiDailyUsage';
import MockExam from '../Exam/MockExam';
import { trackSubmission } from '../viewers/ProblemSolveStatus.js';
import { getTierColor } from '../../lib/utils';

const farewells = [
  '나 안 볼 거야..?',
  '내일 보자~',
  '오늘도 수고했어!',
  '우리 한 문제만 더 풀까?',
  '다음에도 같이 공부하자 ♥',
];

export default function TitleBar({
  problemNumber, onProblemNumberChange, onLoadProblem, isLoadingProblem, setArchiveSlot,
  currentProblemNumber, account, dailyUsage, profileTier, loginAvailable, onOpenProfile, onLogout, isLoggingOut,
  tools, setTools, mobile, onCopyCode, codeAvailable, onOpenLearning, learningPending, styleCss, logoutMessage, setLogoutMessage,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showUpdates, setShowUpdates] = useState(false);
  const moreButton = useRef(null);
  useEffect(() => {
    if (!logoutMessage) return;
    const timer = setTimeout(() => setLogoutMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [logoutMessage, setLogoutMessage]);

  function confirmLogout(event) {
    if (!logoutMessage) {
      event.stopPropagation();
      setLogoutMessage(farewells[Math.floor(Math.random() * farewells.length)]);
      return;
    }
    setLogoutMessage('');
    onLogout();
  }

  const registerMenu = useCallback(menu => {
    setTools(menu && {
      menu,
      exam: menu.querySelector('[data-slot="exam"]'),
      pet: menu.querySelector('[data-slot="pet"]'),
      data: menu.querySelector('[data-slot="data"]'),
      settings: menu.querySelector('[data-slot="settings"]'),
    });
  }, [setTools]);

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
      <MockExam tools={tools?.exam} key={account?.id ?? 'guest'} scope={String(account?.id ?? 'guest')}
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
        {account && <AiDailyUsage dailyUsage={dailyUsage} />}
      </div>
      <div className="workspace-submit">

        <button className="desktop-copy" type="button" onClick={onCopyCode} disabled={!codeAvailable}>코드 복사</button>
        {currentProblemNumber && <a href={`https://www.acmicpc.net/submit/${encodeURIComponent(currentProblemNumber)}`}
          onClick={() => trackSubmission(account?.id, currentProblemNumber)}
          target="_blank" rel="noopener noreferrer">백준 제출</a>}
      </div>
      <button type="button" ref={moreButton} popoverTarget="workspace-more">더보기</button>
      <div id="workspace-more" popover="auto" className="workspace-more" ref={registerMenu}
        onBeforeToggle={() => setLogoutMessage('')}
        onClick={event => {
          if (event.target.closest('button')) event.currentTarget.hidePopover();
        }}>
        {account &&
          <button type="button" onClick={onOpenLearning}>내 학습{learningPending && ' · 저장 대기'}</button>
        }
        <div data-slot="exam" />
        <div data-slot="pet" />
        <div data-slot="data" />
        <a href="/about" target="_blank" rel="noopener noreferrer">기능 소개 ↗</a>
        <button type="button" aria-haspopup="dialog" onClick={() => setShowUpdates(true)}>업데이트 내역</button>
        <div data-slot="settings" />
        {account && <button type="button" onClick={confirmLogout} disabled={isLoggingOut}
          className={logoutMessage ? 'confirm-logout' : undefined}>
          {isLoggingOut ? '로그아웃 중…' : logoutMessage ? '한 번 더 눌러 로그아웃' : '로그아웃'}
        </button>}
      </div>
      {showUpdates && <UpdateHistory onClose={() => {
        setShowUpdates(false);
        moreButton.current?.focus({ preventScroll: true });
      }} />}
    </header>
  );
}
