'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function useDailyUsage(memberId) {
  const [state, setState] = useState({ usage: null, error: false });
  const request = useRef(null);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    if (!memberId || !mounted.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
      const response = await fetch('/api/usage', { signal });
      if (!response.ok) throw new Error();
      const usage = await response.json();
      if (usage.memberId !== memberId) throw new Error();
      if (!controller.signal.aborted) setState({ usage, error: false });
    } catch {
      if (!controller.signal.aborted) setState(current => (
        current.usage?.remaining === 0 && Date.parse(current.usage.resetsAt) > Date.now()
          ? current : { usage: null, error: true }
      ));
    }
  }, [memberId]);

  const markExhausted = useCallback(({ limit, resetsAt }) => {
    request.current?.abort();
    setState({ usage: { memberId, limit, remaining: 0, resetsAt }, error: false });
  }, [memberId]);

  useEffect(() => {
    if (!memberId) return;
    mounted.current = true;
    const initialRefresh = setTimeout(refresh, 0);
    const check = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      mounted.current = false;
      clearTimeout(initialRefresh);
      request.current?.abort();
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [memberId, refresh]);

  const resetsAt = state.usage?.resetsAt;
  useEffect(() => {
    if (!resetsAt) return;
    const delay = Date.parse(resetsAt) - Date.now();
    const timer = setTimeout(refresh, Math.max(1000, delay + 1000));
    return () => clearTimeout(timer);
  }, [refresh, resetsAt]);

  return { ...state, refresh, markExhausted };
}
