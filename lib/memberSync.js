// Persist only comparison metadata here. The actual offline copy belongs to each editor tool.
function canonical(value) {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v);
}

async function fingerprint(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

export async function syncRequest(memberId, kind, revision, value, signal) {
  const query = new URLSearchParams({ memberId, kind, revision });
  const options = { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) };
  if (value !== undefined) Object.assign(options, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, value }),
  });
  const response = await fetch('/api/member-sync?' + query, options);
  const data = await response.json();
  if (!response.ok || data.memberId !== memberId || !Number.isInteger(data.revision)) {
    throw Object.assign(new Error(data.error || '계정과 연결 상태를 확인해 주세요.'), { status: response.status });
  }
  return data;
}

export function watchCollection(memberId, adapter, report, request = syncRequest) {
  const { kind, read, apply, subscribe } = adapter;
  const key = 'ks:sync:v1:' + memberId + ':' + kind;
  const controller = new AbortController();
  const { signal } = controller;
  let timer, busy = false, queued = false, choice = null;
  function status(state, detail, extra) {
    if (!signal.aborted) report({ kind, status: state, detail, ...extra });
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => run(), 650);
  }
  async function run(side) {
    if (signal.aborted) return;
    if (busy) { queued = true; return; }
    busy = true;
    clearTimeout(timer);
    const selected = choice;
    choice = null;
    try {
      const baseline = JSON.parse(localStorage.getItem(key) || 'null');
      status('checking');
      const remote = await request(memberId, kind, side ? -1 : baseline?.revision ?? -1, undefined, signal);
      if (signal.aborted) return;
      if (remote.disabled) {
        adapter.onDisabled?.();
        return status('off', '풀이 기록 연결이 필요해요.');
      }
      const local = read();
      const localHash = await fingerprint(local);
      if (signal.aborted) return;
      if (localStorage.getItem(key) !== (baseline ? JSON.stringify(baseline) : null)
        || canonical(read()) !== canonical(local)) { queued = true; return; }
      const remember = (revision, hash) => {
        localStorage.setItem(key, JSON.stringify({ revision, hash }));
        status(revision ? 'synced' : 'empty');
      };
      if (remote.unchanged && baseline?.hash === localHash) return remember(remote.revision, localHash);
      if (!remote.unchanged && canonical(remote.value) === canonical(local)) return remember(remote.revision, localHash);
      const confirmed = side && selected?.revision === remote.revision && selected?.localHash === localHash;
      if (!remote.unchanged && remote.value === null && remote.revision && !confirmed && local !== null) {
        choice = { revision: remote.revision, localHash };
        return status('conflict', '서버 기록을 삭제했어요. 이 기기의 기록을 다시 올릴지 선택하세요.',
          { localSummary: adapter.summary?.(local), remoteSummary: '삭제됨 · 선택하면 이 기기의 대화도 비웁니다.' });
      }
      const clean = baseline ? baseline.hash === localHash : local === null;
      if (confirmed ? side === 'remote' : clean && !remote.unchanged && remote.revision) {
        apply(remote.value ?? []);
        const hash = await fingerprint(read());
        if (!signal.aborted) remember(remote.revision, hash);
        return;
      }
      if (!confirmed && remote.revision && !remote.unchanged) {
        choice = { revision: remote.revision, localHash };
        const describe = v => v == null ? '기록 없음' : adapter.summary?.(v) || '기록 있음';
        status('conflict', '두 기록이 달라요.', { localSummary: describe(local), remoteSummary: describe(remote.value) });
        return;
      }
      if (local === null && !remote.revision) return status('empty');
      status('saving');
      const saved = await request(memberId, kind, remote.revision, local, signal);
      if (signal.aborted) return;
      if (saved.disabled) {
        adapter.onDisabled?.();
        return status('off', '풀이 기록 연결이 필요해요.');
      }
      remember(saved.revision, localHash);
      if (canonical(read()) !== canonical(local)) queued = true;
    } catch (error) {
      if (error.status === 409) queued = true;
      else status('error', error.status ? error.message : '이 기기의 저장 공간과 연결 상태를 확인해 주세요.');
    } finally {
      busy = false;
      if (queued && !signal.aborted) { queued = false; schedule(); }
    }
  }
  const unsubscribe = subscribe(schedule);
  void run();
  return {
    run,
    stop() { clearTimeout(timer); controller.abort(); unsubscribe(); },
  };
}
