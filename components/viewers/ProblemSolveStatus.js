'use client';

import { useEffect, useState } from 'react';

const labels = { solved: '해결', partial: '부분 해결', tried: '시도함' };

// The archive may show many problems at once. Drop queued work when a row leaves view.
const pending = [];
let active = 0;
function schedule(check) {
  if (active >= 4) {
    pending.push(check);
    return;
  }
  active++;
  check().finally(() => {
    active--;
    if (pending.length) schedule(pending.shift());
  });
}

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
    function refresh() {
      if (!document.hidden && !request && !pending.includes(check)) schedule(check);
    }
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      const index = pending.indexOf(check);
      if (index !== -1) pending.splice(index, 1);
      request?.abort();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [problemId, memberId, visible]);

  return result && result.problemId === problemId && result.memberId === memberId ? result.label : null;
}
