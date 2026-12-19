import { createInitialFiles } from './fileManager.js';
import { addMissingLoginButtonColors } from './theme.js';
import { fitsCloudWorkspace, fitsWorkspaceFiles, isWorkspaceFile, normalizeWorkspace, workspaceMaxFiles } from './workspaceSnapshot.js';

export function restoreFiles(files = {}, theme = files?.['style.css'], solutions) {
  const initial = createInitialFiles();
  if (files && !fitsWorkspaceFiles({ files, solutions })) {
    for (const name of Object.keys(initial)) {
      if (isWorkspaceFile(name)) delete initial[name];
    }
  }
  const restored = { ...initial, ...files };
  if (theme) restored['style.css'] = addMissingLoginButtonColors(theme);
  return restored;
}

function withDefaultFiles(snapshot) {
  const files = Object.fromEntries(Object.entries(restoreFiles(snapshot.files, undefined, snapshot.solutions))
    .filter(([name]) => isWorkspaceFile(name)));
  return { ...snapshot, files };
}

// Validate what will actually be captured after mounting the editor. Keep the
// original tab layout and exclude the UI-only files from the persisted result.
export function prepareRestore(snapshot, memberId, existing = null) {
  if (!fitsWorkspaceFiles(snapshot, existing)) {
    throw new Error(`기본 파일과 보관한 풀이를 합쳐 작업공간에 파일을 최대 ${workspaceMaxFiles}개까지 열 수 있어요.`);
  }
  const restored = normalizeWorkspace(withDefaultFiles(snapshot));
  if (!restored) throw new Error('작업공간의 파일과 형식을 확인해 주세요.');
  if (!fitsCloudWorkspace(restored, memberId)) {
    throw new Error('기본 파일을 포함한 작업공간이 클라우드 저장 용량을 초과해요.');
  }
  return restored;
}

const owner = id => id == null ? 'guest' : 'member:' + encodeURIComponent(id);
const prefix = id => 'kscode_workspace:' + owner(id) + ':';
const historyPrefix = id => prefix(id) + 'version:';
const draftPrefix = id => prefix(id) + 'draft:';
const guestKey = prefix(null) + 'saved';
const historyLimit = 20;
const uniqueKey = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
export const storageError = '브라우저 저장 공간이나 권한을 확인해 주세요. 현재 작업을 JSON으로 내려받을 수 있어요.';

// An invalid capture must never replace a valid draft or go to the server.
// Keep one export-only copy for this account and tab across a reload.
export function readEmergencyBackup(id) {
  try { return JSON.parse(sessionStorage.getItem(prefix(id) + 'emergency')); }
  catch { return null; }
}

export function saveEmergencyBackup(id, backup) {
  try { sessionStorage.setItem(prefix(id) + 'emergency', JSON.stringify(backup)); }
  catch { /* The live editor still offers a direct download. */ }
}

function keys(start) {
  const names = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(start)) names.push(key);
  }
  return names.sort().reverse();
}

function decode(body, id) {
  try {
    const entry = JSON.parse(body);
    if (entry.memberId != null && entry.memberId !== id) return null;
    const snapshot = normalizeWorkspace(entry.snapshot);
    if (!snapshot || !Number.isSafeInteger(entry.revision) || entry.revision < 0) return null;
    // Normalize for the editor without treating an older writer's omission
    // as authorization to clear a newer cloud archive.
    const missingSolutions = id != null && !Object.hasOwn(entry.snapshot, 'solutions');
    const missingTestCases = id != null && !Object.hasOwn(entry.snapshot, 'testCases');
    return { ...entry, snapshot, ...(missingSolutions && { missingSolutions: true }),
      ...(missingTestCases && { missingTestCases: true }) };
  } catch {
    return null;
  }
}

export function readGuest() {
  try {
    return decode(localStorage.getItem(guestKey), null) ?? { revision: 0 };
  } catch {
    return { revision: 0 };
  }
}

// Keep room for live drafts before optional, older checkpoints. Never evict
// another account's data, pending work, or the two latest recovery points.
function writeLocal(id, key, body) {
  try {
    localStorage.setItem(key, body);
  } catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
    for (const old of keys(historyPrefix(id)).slice(2).reverse()) {
      localStorage.removeItem(old);
      try { return localStorage.setItem(key, body); }
      catch (retryError) { if (retryError.name !== 'QuotaExceededError') throw retryError; }
    }
    throw error;
  }
}

export async function saveGuest(revision, snapshot) {
  const save = () => {
    const current = readGuest();
    if (current.snapshot && current.revision !== revision) return { ...current, conflict: true };
    const next = { revision: current.revision + 1, snapshot, time: Date.now() };
    writeLocal(null, guestKey, JSON.stringify(next));
    return next;
  };
  return globalThis.navigator?.locks ? navigator.locks.request(guestKey, save) : save();
}

// A duplicated tab inherits sessionStorage. Allocate a new writer for each mount
// and only retire the exact draft that was recovered, never a subsequent edit.
export function createDraft(id, source) {
  const key = draftPrefix(id) + uniqueKey();
  const pointer = prefix(id) + 'current';
  const fallback = prefix(id) + 'fallback';
  let previous = source;
  let lastWrite;
  let draftTime;
  function retire() {
    if (previous && localStorage.getItem(previous.key) === previous.body) localStorage.removeItem(previous.key);
    previous = null;
  }
  function clear() {
    try {
      localStorage.removeItem(key);
      retire();
    } catch { /* Storage may have been disabled since the last save. */ }
    lastWrite = null;
    try { sessionStorage.removeItem(fallback); } catch { /* Optional fallback. */ }
  }
  function write(revision, snapshot, unconfirmed = false) {
    const entry = { memberId: id, revision, snapshot, time: Date.now(), unconfirmed, writeId: uniqueKey() };
    draftTime = entry.time;
    try {
      writeLocal(id, key, JSON.stringify(entry));
      lastWrite = { key, writeId: entry.writeId };
      retire();
      try { sessionStorage.setItem(pointer, key); } catch { /* Recover by time instead. */ }
      try { sessionStorage.removeItem(fallback); } catch { /* Optional fallback. */ }
      return true;
    } catch {
      // Keep pointing to the last persistent write across repeated reloads.
      // A duplicated tab can still change that key, so match the write, not just its name.
      const replaces = lastWrite ?? (previous?.writeId ? { key: previous.key, writeId: previous.writeId } : previous);
      try {
        sessionStorage.setItem(fallback, JSON.stringify({ ...entry, replaces: replaces ?? null }));
      } catch {
        // A pre-upgrade draft has no write ID. Prefer keeping the latest
        // edit if the session cannot also fit its predecessor's full body.
        if (replaces?.body) {
          try { sessionStorage.setItem(fallback, JSON.stringify({ ...entry, replaces: null })); } catch { /* Editor stays open. */ }
        }
      }
      return false;
    }
  }
  return { write, clear, time: () => draftTime };
}

export function readWorkspaceDraft(id) {
  let fallback, current;
  try {
    fallback = decode(sessionStorage.getItem(prefix(id) + 'fallback'), id);
    current = sessionStorage.getItem(prefix(id) + 'current');
  } catch { /* Try persistent storage. */ }
  try {
    const names = keys(draftPrefix(id));
    if (id != null) names.push('kscode_workspace_draft:' + id);
    const drafts = names.map(key => {
      const body = localStorage.getItem(key);
      const value = decode(body, id);
      return value && { ...value, source: { key, body, writeId: value.writeId } };
    }).filter(Boolean).sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
    const own = drafts.find(item => item.source.key === current);
    if (fallback && Object.hasOwn(fallback, 'replaces')) {
      const { key, writeId, body } = fallback.replaces ?? {};
      const prior = drafts.find(item => item.source.key === key &&
        (writeId ? item.writeId === writeId : item.source.body === body));
      return { ...fallback, source: prior?.source };
    }
    if (fallback && (!own || fallback.time >= own.time)) return { ...fallback, source: own?.source };
    return own ?? drafts[0] ?? null;
  } catch {
    return fallback ?? null;
  }
}

export function resumeWorkspace(id, saved) {
  const draft = readWorkspaceDraft(id);
  if (!draft) return saved;
  // Without a GET, an old draft cannot authorize replacing tests it never saw.
  if (!saved) return { ...draft, pending: true, revision: draft.missingTestCases ? 0 : draft.revision };
  if ((draft.missingSolutions && Object.keys(saved.snapshot?.solutions ?? {}).length)
    || (draft.missingTestCases && Object.keys(saved.snapshot?.testCases ?? {}).length)) {
    return { ...draft, pending: true, conflict: saved };
  }
  // A GET at the original revision can race a PUT whose response was lost.
  // Re-submit the draft at that revision so only one of the two writes can win.
  if (draft.unconfirmed && draft.revision === saved.revision) return { ...draft, pending: true };
  if (JSON.stringify(draft.snapshot) === JSON.stringify(saved.snapshot)) {
    createDraft(id, draft.source).clear();
    return saved;
  }
  return { ...draft, pending: true, conflict: saved.snapshot && draft.revision !== saved.revision ? saved : null };
}

// Keep the same representation in pending storage and on the wire. If a
// problem switch created new solutions offline, retain them and force a
// comparison with any existing workspace via an insert-only request.
export function pendingWorkspace(revision, snapshot, missingSolutions) {
  if (!missingSolutions) return { revision, snapshot };
  if (Object.keys(snapshot.solutions ?? {}).length) return { revision: 0, snapshot };
  const legacy = { ...snapshot };
  delete legacy.solutions;
  return { revision, snapshot: legacy };
}

export function rememberVersion(id, snapshot, reason, revision = 0, restoreProof) {
  const time = Date.now();
  const key = historyPrefix(id) + time + ':' + uniqueKey();
  const entry = { memberId: id, snapshot, revision, reason, time, restoreProof };
  try {
    // A restore or conflict may already have a protected checkpoint. Reuse
    // it instead of consuming the space needed for the other side.
    const recent = keys(historyPrefix(id)).slice(0, 2);
    const json = JSON.stringify(snapshot);
    for (const name of recent) {
      const prior = decode(localStorage.getItem(name), id);
      const saved = prior?.snapshot;
      if (!saved) continue;
      if (JSON.stringify(saved) === json) {
        // Upgrade an earlier automatic checkpoint without duplicating its files.
        if (restoreProof && (prior.restoreProof !== restoreProof || reason === '복원 직전')) {
          writeLocal(id, name, JSON.stringify(entry));
        }
        return;
      }
      // A legacy peer may omit skeleton files. Reopening that version adds
      // them, so undo must also recognize the exact hydrated editor state.
      if (!restoreProof && Object.keys(saved.files).length < Object.keys(snapshot.files).length
        && JSON.stringify(normalizeWorkspace(withDefaultFiles(saved))) === json) return;
    }
    writeLocal(id, key, JSON.stringify(entry));
    for (const old of keys(historyPrefix(id)).slice(historyLimit)) localStorage.removeItem(old);
  } catch {
    throw Object.assign(new Error('버전 보관에 실패했습니다. ' + storageError), { code: 'HISTORY_WRITE' });
  }
}

export function rememberConfirmed(id, version, reason) {
  const { snapshot, revision, restoreProof } = version;
  if (id && !fitsWorkspaceFiles(snapshot)) {
    if (!restoreProof || !fitsCloudWorkspace(snapshot, id, restoreProof)) {
      throw new Error('현재 버전을 복원할 수 없어 교체를 중단했어요. JSON을 내려받고 클라우드 저장 상태를 확인해 주세요.');
    }
  }
  rememberVersion(id, snapshot, reason, revision, restoreProof);
}

export function preserveConflict(id, draft, revision, current, other, missingSolutions = false) {
  rememberVersion(id, current, '충돌 · 이 탭의 초안', revision);
  // Once the current draft is protected, reuse its storage for the peer.
  // Restore the pending pointer if the second write fails.
  draft.clear();
  try {
    rememberConfirmed(id, other, '충돌 상대본');
  } catch (error) {
    const pending = pendingWorkspace(revision, current, missingSolutions);
    draft.write(pending.revision, pending.snapshot);
    throw error;
  }
}

export function listVersions(id) {
  try {
    return [...keys(draftPrefix(id)), ...keys(historyPrefix(id))].flatMap(key => {
      const entry = decode(localStorage.getItem(key), id);
      return entry ? [{ ...entry, key, isDraft: key.startsWith(draftPrefix(id)), reason: entry.reason || '저장 대기 중인 초안' }] : [];
    }).sort((a, b) => b.time - a.time);
  } catch {
    return [];
  }
}

export function describeChanges(before, after) {
  if (!before) return '첫 저장';
  const names = new Set([...Object.keys(before.files), ...Object.keys(after.files)]);
  const changes = [...names].filter(name => before.files[name] !== after.files[name]);
  if (before.files['input.txt'] === after.files['input.txt']
    && JSON.stringify(before.inputState) !== JSON.stringify(after.inputState)) changes.push('입력 선택');
  if (JSON.stringify(before.problem) !== JSON.stringify(after.problem)) changes.push('문제');
  if (JSON.stringify(before.solutions) !== JSON.stringify(after.solutions)) changes.push('문제 보관함');
  if (JSON.stringify(before.testCases ?? {}) !== JSON.stringify(after.testCases ?? {})) changes.push('테스트 케이스');
  return changes.join(', ') || '탭과 화면 배치';
}

export async function saveCloud(memberId, revision, snapshot, signal, restoreProof) {
  const response = await fetch('/api/workspace', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId, revision, snapshot, restoreProof }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (response.status === 401 || response.status === 403) return { expired: true };
  const result = await response.json();
  const confirmed = { revision: result.revision, ...(result.restoreProof && { restoreProof: result.restoreProof }) };
  if (response.status === 409) {
    const remote = normalizeWorkspace(result.snapshot);
    if (remote && Number.isInteger(result.revision)) return { ...confirmed, conflict: true, snapshot: remote,
      ...(result.time && { time: result.time }) };
  }
  if (!response.ok || result.revision !== revision + 1) throw new Error(result.error || '클라우드 저장에 실패했습니다.');
  return confirmed;
}

export async function cloudVersion(memberId, id, body) {
  const query = new URLSearchParams({ memberId });
  if (id) query.set('id', id);
  const response = await fetch('/api/workspace/versions?' + query, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(12000), cache: 'no-store',
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || String(data?.memberId) !== String(memberId)) {
    throw new Error(data?.error || '클라우드 이력을 확인하지 못했어요. 연결 상태를 확인해 주세요.');
  }
  return data;
}
