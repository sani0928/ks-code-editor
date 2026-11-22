'use client';

import { useEffect, useState } from 'react';

const labels = { solved: '해결', partial: '부분 해결', tried: '시도함' };

export default function ProblemSolveStatus({ problemId, memberId, visible }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!problemId || !memberId || !visible) return;
    const controller = new AbortController();
    fetch(`/api/recommendation/connection?problemId=${encodeURIComponent(problemId)}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted) setResult({ problemId, memberId, label: labels[data.status] });
    }).catch(() => {});
    return () => controller.abort();
  }, [problemId, memberId, visible]);

  return result?.problemId === problemId && result?.memberId === memberId && result?.label
    ? <span>내 풀이 · {result.label}</span> : null;
}
