'use client';

import Skeleton from './Skeleton.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Dropdown, Input } from './Controls';
import Image from 'next/image';
import logo from '../../app/icon.png';
import { PiDotsThreeBold, PiCopy } from 'react-icons/pi';
import UpdateHistory from './UpdateHistory';
import SolvedAcLogin from './SolvedAcLogin';
import CopyButton from './CopyButton';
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
  problemNumber, onProblemNumberChange, onLoadProblem, isLoadingProblem, setArchiveSlot, setStatusSlot,
  currentProblemNumber, account, dailyUsage, profileTier, loginAvailable, onOpenProfile, onLogout, isLoggingOut,
  tools, setTools, mobile, goalWidget, onOpenAdmin, onCopyCode, copyCount, codeAvailable, onOpenLearning, learningPending, styleCss, logoutMessage, setLogoutMessage,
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

  const profile = (
    <div className="workspace-profile">
      {account ? (
        <button type="button" onClick={onOpenProfile} disabled={isLoggingOut} aria-haspopup="dialog"
          aria-label={`${account.handle} 프로필 열기`} title={account.handle}>
          <span style={!mobile && profileTier ? { color: getTierColor(profileTier) } : undefined}>@{account.handle}</span>
          {mobile && ' 프로필'}
        </button>
      ) : (
        <SolvedAcLogin available={loginAvailable} pending={account === undefined} />
      )}
      {account && (mobile
        ? <div className="workspace-quota"><AiDailyUsage dailyUsage={dailyUsage} /></div>
        : <AiDailyUsage dailyUsage={dailyUsage} />)}
    </div>
  );
  const submit = currentProblemNumber && (
    <a href={`https://www.acmicpc.net/submit/${encodeURIComponent(currentProblemNumber)}`}
      onClick={() => trackSubmission(account?.id, currentProblemNumber)}
      target="_blank" rel="noopener noreferrer">백준 제출{mobile && ` · ${currentProblemNumber}번 ↗`}</a>
  );

  return (
    <header className="workspace-titlebar">
      <button type="button" className="workspace-title" onClick={toggleFullscreen}
        title={isFullscreen ? '전체화면 종료' : '전체화면'}>
        <Image src={logo} alt="" width={24} height={24} /> KS Code Editor
      </button>
      <form onSubmit={event => { event.preventDefault(); onLoadProblem(); }}>
        <Input aria-label="백준 문제 번호" type="text" inputMode="numeric" placeholder={mobile ? "문제 번호" : "백준 문제 번호"}
          value={problemNumber} onChange={event => onProblemNumberChange(event.target.value)} maxLength={9} />
        <Button type="submit" busy={isLoadingProblem} disabled={!problemNumber.trim()}>
          {isLoadingProblem ? <Skeleton variant="inline" label="백준 문제 불러오는 중" /> : mobile ? '열기' : '백준 문제 가져오기'}
        </Button>
        <span ref={setArchiveSlot} className="workspace-archive-slot" />
      </form>
      <MockExam tools={tools?.exam} key={account?.id ?? 'guest'} scope={String(account?.id ?? 'guest')}
        styleCss={styleCss} initialProblem={currentProblemNumber} />
      {!mobile && profile}
      <span ref={setStatusSlot} className="workspace-save-slot" />
      {!mobile && <div className="workspace-submit">
        <CopyButton className="desktop-copy" copied={copyCount} onClick={onCopyCode} disabled={!codeAvailable}><PiCopy aria-hidden="true" /> 코드 복사</CopyButton>
        {submit}
      </div>}
      <button type="button" ref={moreButton} aria-label="더보기" popoverTarget="workspace-more"><PiDotsThreeBold aria-hidden="true" /><span>더보기</span></button>
      <Dropdown id="workspace-more" className="workspace-more" ref={registerMenu}
        onBeforeToggle={() => setLogoutMessage('')}
        onClick={event => {
          if (event.target.closest(mobile ? 'button, a' : 'button') && !event.target.closest('.workspace-quota')) {
            event.currentTarget.hidePopover();
          }
        }}>
        {mobile && <>
          {profile}
          {submit}
          {goalWidget}
          {account?.isAdmin === true && <button type="button" onClick={onOpenAdmin}>관리자 대시보드</button>}
        </>}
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
      </Dropdown>
      {showUpdates && <UpdateHistory onClose={() => {
        setShowUpdates(false);
        moreButton.current?.focus({ preventScroll: true });
      }} />}
    </header>
  );
}
