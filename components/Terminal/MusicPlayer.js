'use client';

import { useEffect, useRef, useState } from 'react';
import { PiSkipBack, PiSkipForward, PiPlay, PiPause } from 'react-icons/pi';
import { saveMusicState, loadMusicState } from '../../lib/storage';

const trackCount = 17;

export default function MusicPlayer() {
  const audio = useRef(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const saved = loadMusicState()?.trackIndex;
    if (Number.isInteger(saved) && saved >= 0 && saved < trackCount) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the saved track after hydration
      setIndex(saved);
    }
    const player = audio.current;
    return () => player.pause();
  }, []);

  function play(next) {
    const player = audio.current;
    if (!player.getAttribute('src') || next !== index) {
      player.src = '/musics/Track_' + (next + 1) + '.mp3';
      setIndex(next);
      saveMusicState(next);
    }
    setError(false);
    player.play().catch(reason => {
      if (reason.name !== 'AbortError') {
        setPlaying(false);
        setError(true);
      }
    });
  }

  const advance = () => play((index + 1) % trackCount);
  return (
    <div className="execution-music" role="group" aria-label="뮤직 플레이어">
      <audio ref={audio} preload="none" onEnded={advance}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <span>Track {index + 1}</span>
      <button type="button" aria-label="이전 곡" onClick={() => play((index + trackCount - 1) % trackCount)}><PiSkipBack /></button>
      <button type="button" aria-label={playing ? '일시정지' : '재생'}
        onClick={() => playing ? audio.current.pause() : play(index)}>
        {playing ? <PiPause /> : <PiPlay />}
      </button>
      <button type="button" aria-label="다음 곡" onClick={advance}><PiSkipForward /></button>
      {error && <small role="alert">재생 실패</small>}
    </div>
  );
}
