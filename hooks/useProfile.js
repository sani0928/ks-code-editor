'use client';

import { useEffect, useState } from 'react';

// Workspace remounts on account changes. Abort old attempts and also check the
// server's session owner in case a different tab signed in during this request.
export function useProfile(account, onExpired) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const id = account?.id;
  const handle = account?.handle;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    async function load() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch('/api/crawl-userprofile', { signal, cache: 'no-store' });
        if (controller.signal.aborted) return;
        if (response.status === 401) return onExpired();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !data.success || !data.profileInfo) {
          setResult({ id, error: data.error || '프로필을 불러오지 못했습니다.' });
          return;
        }
        if (data.memberId !== id || data.profileInfo.handle?.toLowerCase() !== handle.toLowerCase()) return onExpired();
        setResult({ id, info: data.profileInfo });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ id, error: error.name === 'TimeoutError'
          ? 'solved.ac 응답 시간이 초과되었습니다.' : '프로필을 불러오지 못했습니다. 연결을 확인해 주세요.' });
      }
    }
    void load();
    return () => controller.abort();
  }, [id, handle, attempt, onExpired]);

  return {
    ...(id && result?.id === id && result),
    loading: Boolean(id && (result?.id !== id || result.loading)),
    retry() {
      // Keep the verified tier available to an open chat during a refresh.
      setResult(current => ({ ...current, loading: true }));
      setAttempt(value => value + 1);
    },
  };
}
