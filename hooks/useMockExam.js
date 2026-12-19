'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { examKey, historyLimit, readExams, updateExam } from '../lib/mockExam.js';

function load(scope) {
  try {
    const entries = readExams(window.localStorage, scope);
    return { entries, status: 'saved' };
  } catch {
    return { entries: [], status: 'unreadable' };
  }
}

// Workspace와 마찬가지로 계정이 바뀌면 컴포넌트의 key로 메모리 상태까지 교체합니다.
export function useMockExam(scope) {
  const [state, setState] = useState(() => load(scope));
  const latest = useRef(state);
  const [now, setNow] = useState(Date.now);
  const current = state.entries[0];
  const active = current?.ended === null ? current : null;
  const deadline = active?.deadline;

  function publish(next) {
    latest.current = next;
    setState(next);
  }

  function save(entries) {
    try {
      window.localStorage.setItem(examKey(scope), JSON.stringify(entries));
      window.dispatchEvent(new CustomEvent('ks-exam-saved', { detail: examKey(scope) }));
      publish({ entries, status: 'saved' });
    } catch {
      publish({ entries, status: 'failed' });
    }
  }

  function start(exam) {
    const { entries, status } = latest.current;
    if (status !== 'saved' || entries[0]?.ended === null) return;
    setNow(exam.started);
    save([exam, ...entries.slice(0, historyLimit)]);
  }

  function dispatch(action) {
    const [exam, ...previous] = latest.current.entries;
    if (!exam || exam.id !== active?.id) return;
    const next = updateExam(exam, action, Date.now());
    if (next !== exam) save([next, ...previous.slice(0, next.ended === null ? historyLimit : historyLimit - 1)]);
  }

  const tick = useEffectEvent(() => {
    const time = Date.now();
    setNow(time);
    if (time >= deadline) dispatch({ type: 'tick' });
  });

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(tick, 1000);
    const timeout = window.setTimeout(tick, Math.max(0, deadline - Date.now()));
    window.addEventListener('pageshow', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
      window.removeEventListener('pageshow', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline]);

  useEffect(() => {
    function sync(event) {
      const key = event.type === 'storage' ? event.key : event.detail;
      if (key !== null && key !== examKey(scope)) return;
      setNow(Date.now());
      if (latest.current.status !== 'failed') publish(load(scope));
    }
    window.addEventListener('storage', sync);
    window.addEventListener('ks-exam-restored', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('ks-exam-restored', sync);
    };
  }, [scope]);

  return {
    ...state, now, active, start, dispatch,
    retry: () => state.status === 'unreadable' ? publish(load(scope)) : save(latest.current.entries),
  };
}
