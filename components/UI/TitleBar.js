'use client';

import { useEffect, useState } from 'react';

export default function TitleBar({
  problemNumber, onProblemNumberChange, onLoadProblem, isLoadingProblem,
  currentProblemNumber, userId, onUserIdChange, onLoadProfile, isLoadingProfile,
  onCopyCode, codeAvailable,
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
          {isLoadingProblem ? '불러오는 중…' : '문제 가져오기'}
        </button>
      </form>
      <form className="workspace-profile" onSubmit={event => { event.preventDefault(); onLoadProfile(); }}>
        <input aria-label="solved.ac 아이디" type="text" placeholder="유저 아이디"
          value={userId} onChange={event => onUserIdChange(event.target.value)} maxLength={64} />
        <button type="submit" disabled={isLoadingProfile || !userId.trim()}>
          {isLoadingProfile ? '갱신 중…' : '프로필 갱신'}
        </button>
      </form>
      <div className="workspace-submit">
        <button type="button" onClick={onCopyCode} disabled={!codeAvailable}>코드 복사</button>
        {currentProblemNumber && <a href={`https://www.acmicpc.net/submit/${encodeURIComponent(currentProblemNumber)}`}
          target="_blank" rel="noopener noreferrer">백준 제출</a>}
      </div>
    </header>
  );
}
