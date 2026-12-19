'use client';

import { useEffect, useState } from 'react';

const labels = { solved: '해결', partial: '부분 해결', tried: '시도함' };

export function useProblemSolveStatus(problemId, memberId, visible) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!problemId || !memberId || !visible) return;
    let request;
    async function check() {
      if (document.hidden || request) return;
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch(`/api/recommendation/connection?problemId=${encodeURIComponent(problemId)}`, {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        const data = response.ok && await response.json();
        if (!controller.signal.aborted) setResult(data.memberId === memberId && Object.hasOwn(labels, data.status)
          ? { problemId, memberId, label: labels[data.status] } : null);
      } catch {
        if (!controller.signal.aborted) setResult(null);
      } finally { request = null; }
    }
    void check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      request?.abort();
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [problemId, memberId, visible]);

  return result && result.problemId === problemId && result.memberId === memberId ? result.label : null;
}
