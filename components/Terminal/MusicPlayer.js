'use client';

import { useEffect, useRef, useState } from 'react';
import { PiSkipBack, PiSkipForward, PiPlay, PiPause } from 'react-icons/pi';
import { saveMusicState, loadMusicState } from '../../lib/storage';

const trackCount = 17;
const trackUrl = index => '/musics/Track_' + (index + 1) + '.mp3';

function LocalClock() {
  const [time, setTime] = useState('');
  useEffect(() => {
    const formatter = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
    });
    let timer;
    function tick() {
      clearTimeout(timer);
      if (document.hidden) return;
      const now = new Date();
      setTime(formatter.format(now));
      timer = setTimeout(tick, 1000 - now.getMilliseconds());
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return <span className="execution-clock" role="timer" aria-live="off" aria-label="현재 시각">{time}</span>;
}

export default function MusicPlayer() {
  const audio = useRef(null);
  const pendingStart = useRef(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const saved = loadMusicState();
    const track = saved?.trackIndex;
    const initial = Number.isInteger(track) && track >= 0 && track < trackCount ? track : 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the saved track after hydration
    setIndex(initial);
    const player = audio.current;
    const controller = new AbortController();
    const { signal } = controller;
    pendingStart.current = controller;
    if (saved?.enabled !== false) {
      player.src = trackUrl(initial);
      // 자동 재생이 차단되면 첫 사용자 동작에서 다시 시도한다.
      const retry = event => {
        if (player.parentElement.contains(event.target) || event.isComposing) return;
        start();
      };
      function start() {
        player.play().then(() => controller.abort()).catch(reason => {
          if (signal.aborted || reason.name === 'AbortError') return;
          if (reason.name === 'NotAllowedError') {
            document.addEventListener('click', retry, { signal, capture: true });
            document.addEventListener('keydown', retry, { signal, capture: true });
          } else {
            controller.abort();
            setError(true);
          }
        });
      }
      start();
    }
    return () => {
      controller.abort();
      player.pause();
    };
  }, []);

  function play(next) {
    pendingStart.current.abort();
    const player = audio.current;
    if (!player.getAttribute('src') || next !== index) {
      player.src = trackUrl(next);
      setIndex(next);
    }
    saveMusicState(next, true);
    setError(false);
    player.play().catch(reason => {
      if (reason.name !== 'AbortError') {
        setPlaying(false);
        setError(true);
      }
    });
  }

  function pause() {
    pendingStart.current.abort();
    audio.current.pause();
    saveMusicState(index, false);
  }

  const advance = () => play((index + 1) % trackCount);
  return (
    <>
      <LocalClock />
      <div className="execution-music" role="group" aria-label="뮤직 플레이어">
        <audio ref={audio} preload="none" onEnded={advance}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        <span>Track {index + 1}</span>
        <button type="button" aria-label="이전 곡" onClick={() => play((index + trackCount - 1) % trackCount)}><PiSkipBack /></button>
        <button type="button" aria-label={playing ? '일시정지' : '재생'}
          onClick={() => playing ? pause() : play(index)}>
          {playing ? <PiPause /> : <PiPlay />}
        </button>
        <button type="button" aria-label="다음 곡" onClick={advance}><PiSkipForward /></button>
        {error && <small role="alert">재생 실패</small>}
      </div>
    </>
  );
}
