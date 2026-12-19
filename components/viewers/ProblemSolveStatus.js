'use client';

import { useEffect, useSyncExternalStore } from 'react';

const labels = { solved: '해결', partial: '부분 해결', tried: '시도함' };
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const stores = new Map();
function storeFor(memberId) {
  if (!stores.has(memberId)) stores.set(memberId, {
    memberId, values: new Map(), pending: new Set(), active: new Set(), version: new Map(),
  });
  return stores.get(memberId);
}

export function clearSolveStatus(memberId) {
  stores.delete(memberId);
  listeners.forEach(listener => listener());
}

async function request(store, ids, mode) {
  const query = new URLSearchParams({ ids: ids.join(','), mode });
  const response = await fetch('/api/recommendation/connection?' + query, {
    cache: 'no-store', signal: AbortSignal.timeout(12000),
  });
  if (response.status === 401) return { connected: false };
  if (!response.ok) throw new Error('Status unavailable');
  return response.json();
}

async function sync(store, ids, force = false) {
  const { memberId, values, version } = store;
  const generation = new Map(ids.map(id => [id, (version.get(id) ?? 0) + 1]));
  generation.forEach((v, id) => version.set(id, v));
  const current = id => stores.get(memberId) === store && generation.get(id) === version.get(id);
  let batch = ids;
  try {
    for (const mode of force ? ['force'] : ['cache', 'auto']) {
      if (!batch.length) break;
      const result = await request(store, batch, mode);
      if (stores.get(memberId) !== store) return;
      if (!result.connected || result.memberId !== memberId) {
        clearSolveStatus(memberId);
        return;
      }
      for (const id of batch) {
        if (current(id) && result.statuses?.[id] && !result.failed?.includes(id)) {
          values.set(id, result.statuses[id]);
        }
      }
      listeners.forEach(listener => listener());
      batch = (result.stale ?? []).filter(current);
      if (force && current(ids[0]) && !result.failed?.length) return result.statuses?.[ids[0]];
    }
  } catch {
    // Retain the last confirmed status on network failure.
  }
}

function enqueue(memberId, id) {
  const store = storeFor(memberId);
  if (store.active.has(id)) return;
  store.pending.add(id);
  if (store.timer) return;
  store.timer = setTimeout(async () => {
    while (store.pending.size && stores.get(memberId) === store) {
      const ids = [...store.pending].slice(0, 24);
      ids.forEach(key => { store.pending.delete(key); store.active.add(key); });
      await sync(store, ids);
      ids.forEach(key => store.active.delete(key));
    }
    store.timer = null;
  }, 32);
}

export function useProblemSolveStatus(problemId, memberId, visible) {
  const id = String(problemId);
  const status = useSyncExternalStore(subscribe, () => stores.get(memberId)?.values.get(id), () => null);
  useEffect(() => {
    if (!problemId || !memberId || !visible) return;
    function refresh() {
      if (!document.hidden) enqueue(memberId, id);
    }
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('ks-solves-updated', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('ks-solves-updated', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [problemId, id, memberId, visible]);
  return labels[status] ?? null;
}

// A BOJ submit link is only an intent. Wait for a confirmed result after returning.
export function trackSubmission(memberId, problemId) {
  if (!memberId || !problemId) return;
  const store = storeFor(memberId);
  store.submission = { id: String(problemId), expires: Date.now() + 30 * 60000 };
}

export function checkSubmission(memberId, onSolved) {
  const store = stores.get(memberId);
  const intent = store?.submission;
  if (!intent || intent.started || document.hidden || Date.now() > intent.expires) return;
  intent.started = true;
  async function check(attempt) {
    if (store !== stores.get(memberId) || intent !== store.submission) return;
    if (document.hidden) { intent.started = false; return; }
    const status = await sync(store, [intent.id], true);
    if (store !== stores.get(memberId) || intent !== store.submission) return;
    if (status === 'solved') onSolved();
    else if (attempt < 2) {
      setTimeout(() => check(attempt + 1), attempt === 0 ? 8000 : 25000);
      return;
    }
    store.submission = null;
  }
  void check(0);
}
