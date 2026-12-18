'use client';

import { useEffect, useState } from 'react';
import SolvedAcLogin from './SolvedAcLogin';
import AiDailyUsage from './AiDailyUsage';
import MusicPlayer from '../Terminal/MusicPlayer';
import MockExam from '../Exam/MockExam';
import { getTierColor } from '../../lib/utils';

export default function TitleBar({
  problemNumber, onProblemNumberChange, onLoadProblem, isLoadingProblem,
  currentProblemNumber, account, dailyUsage, profileTier, loginAvailable, onLoadProfile, isLoadingProfile, onLogout, isLoggingOut,
  onCopyCode, codeAvailable, onOpenLearning, learningPending, styleCss,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);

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
        <input aria-label="백준 문제 번호" type="text" inputMode="numeric" placeholder="백준 문제 번호"
          value={problemNumber} onChange={event => onProblemNumberChange(event.target.value)} maxLength={9} />
        <button type="submit" disabled={isLoadingProblem || !problemNumber.trim()}>
          {isLoadingProblem ? '불러오는 중…' : <><span className="workspace-problem-prefix">백준 문제 </span>가져오기</>}
        </button>
      </form>
      <details className="workspace-music"><summary>음악</summary><div><MusicPlayer /></div></details>
      <MockExam key={account?.id ?? 'guest'} scope={String(account?.id ?? 'guest')}
        styleCss={styleCss} initialProblem={currentProblemNumber} />
      {account && <button className="workspace-learning" type="button" aria-haspopup="dialog" onClick={onOpenLearning}
        aria-label={learningPending ? '내 학습 · 저장 대기' : '내 학습'}>
        내 학습{learningPending && <span> · 저장 대기</span>}
      </button>}
      <div className="workspace-profile">
        {account ? (
          <>
            <button type="button" onClick={onLoadProfile} disabled={isLoadingProfile || isLoggingOut}
              aria-label={`${account.handle} 프로필 열기`} title={account.handle}>
              {isLoadingProfile ? '프로필 불러오는 중…' : (
                <span style={profileTier ? { color: getTierColor(profileTier) } : undefined}>@{account.handle}</span>
              )}
            </button>
            <button type="button" onClick={onLogout} disabled={isLoggingOut}>
              {isLoggingOut ? '로그아웃 중…' : '로그아웃'}
            </button>
          </>
        ) : (
          <SolvedAcLogin available={loginAvailable} pending={account === undefined} />
        )}
      </div>
      <div className="workspace-submit">
        {account && <AiDailyUsage dailyUsage={dailyUsage} />}
        <button type="button" onClick={onCopyCode} disabled={!codeAvailable}>코드 복사</button>
        {currentProblemNumber && <a href={`https://www.acmicpc.net/submit/${encodeURIComponent(currentProblemNumber)}`}
          target="_blank" rel="noopener noreferrer">백준 제출</a>}
      </div>
    </header>
  );
}
