import { createInitialFiles } from './fileManager.js';
import { addMissingLoginButtonColors } from './theme.js';
import { fitsCloudWorkspace, isWorkspaceFile, normalizeWorkspace, workspaceMaxFiles } from './workspaceSnapshot.js';

export function restoreFiles(files, theme = files?.['style.css']) {
  const restored = { ...createInitialFiles(), ...files };
  if (theme) restored['style.css'] = addMissingLoginButtonColors(theme);
  return restored;
}

function withDefaultFiles(snapshot) {
  const files = Object.fromEntries(Object.entries(restoreFiles(snapshot.files))
    .filter(([name]) => isWorkspaceFile(name)));
  return { ...snapshot, files };
}

// Validate what will actually be captured after mounting the editor. Keep the
// original tab layout and exclude the UI-only files from the persisted result.
export function prepareRestore(snapshot, memberId) {
  const merged = withDefaultFiles(snapshot);
  const names = new Set(Object.keys(merged.files));
  for (const solution of Object.values(snapshot.solutions ?? {})) {
    for (const name of Object.keys(solution.files)) names.add(name);
  }
  if (names.size > workspaceMaxFiles) {
    throw new Error(`기본 파일과 보관한 풀이를 합쳐 작업공간에 파일을 최대 ${workspaceMaxFiles}개까지 열 수 있어요.`);
  }
  const restored = normalizeWorkspace(merged);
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
    return { ...entry, snapshot };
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
    const next = { revision: current.revision + 1, snapshot };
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
  function retire() {
    if (previous && localStorage.getItem(previous.key) === previous.body) localStorage.removeItem(previous.key);
    previous = null;
  }
  function clear() {
    try {
      localStorage.removeItem(key);
      retire();
    } catch { /* Storage may have been disabled since the last save. */ }
    try { sessionStorage.removeItem(fallback); } catch { /* Optional fallback. */ }
  }
  function write(revision, snapshot, unconfirmed = false) {
    const body = JSON.stringify({ memberId: id, revision, snapshot, time: Date.now(), unconfirmed });
    try { sessionStorage.setItem(pointer, key); } catch { /* Recover by time instead. */ }
    try {
      writeLocal(id, key, body);
      retire();
      try { sessionStorage.removeItem(fallback); } catch { /* Optional fallback. */ }
      return true;
    } catch {
      try { sessionStorage.setItem(fallback, body); } catch { /* Keep the editor open. */ }
      return false;
    }
  }
  return { write, clear };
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
      return value && { ...value, source: { key, body } };
    }).filter(Boolean).sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
    const own = drafts.find(item => item.source.key === current);
    if (fallback && (!own || fallback.time >= own.time)) return { ...fallback, source: own?.source };
    return own ?? drafts[0] ?? null;
  } catch {
    return fallback ?? null;
  }
}

export function resumeWorkspace(id, saved) {
  const draft = readWorkspaceDraft(id);
  if (!draft) return saved;
  // A GET at the original revision can race a PUT whose response was lost.
  // Re-submit the draft at that revision so only one of the two writes can win.
  if (draft.unconfirmed && draft.revision === saved.revision) return { ...draft, pending: true };
  if (JSON.stringify(draft.snapshot) === JSON.stringify(saved.snapshot)) {
    createDraft(id, draft.source).clear();
    return saved;
  }
  return { ...draft, pending: true, conflict: saved.snapshot && draft.revision !== saved.revision ? saved : null };
}

export function rememberVersion(id, snapshot, reason, revision = 0) {
  const time = Date.now();
  const key = historyPrefix(id) + time + ':' + uniqueKey();
  const entry = { memberId: id, snapshot, revision, reason, time };
  try {
    // A restore or conflict may already have a protected checkpoint. Reuse
    // it instead of consuming the space needed for the other side.
    const recent = keys(historyPrefix(id)).slice(0, 2);
    const json = JSON.stringify(snapshot);
    for (const name of recent) {
      const saved = decode(localStorage.getItem(name), id)?.snapshot;
      if (!saved) continue;
      if (JSON.stringify(saved) === json) return;
      // A legacy peer may omit skeleton files. Reopening that version adds
      // them, so undo must also recognize the exact hydrated editor state.
      if (Object.keys(saved.files).length < Object.keys(snapshot.files).length
        && JSON.stringify(normalizeWorkspace(withDefaultFiles(saved))) === json) return;
    }
    writeLocal(id, key, JSON.stringify(entry));
    for (const old of keys(historyPrefix(id)).slice(historyLimit)) localStorage.removeItem(old);
  } catch {
    throw new Error('버전 보관에 실패했습니다. ' + storageError);
  }
}

export function preserveConflict(id, draft, revision, current, other) {
  rememberVersion(id, current, '충돌 · 이 탭의 초안', revision);
  // Once the current draft is protected, reuse its storage for the peer.
  // Restore the pending pointer if the second write fails.
  draft.clear();
  try {
    rememberVersion(id, other.snapshot, '충돌 상대본', other.revision);
  } catch (error) {
    draft.write(revision, current);
    throw error;
  }
}

export function listVersions(id) {
  try {
    return [...keys(draftPrefix(id)), ...keys(historyPrefix(id))].flatMap(key => {
      const entry = decode(localStorage.getItem(key), id);
      return entry ? [{ ...entry, key, reason: entry.reason || '저장 대기 중인 초안' }] : [];
    }).sort((a, b) => b.time - a.time);
  } catch {
    return [];
  }
}

export function describeChanges(before, after) {
  if (!before) return '첫 저장';
  const names = new Set([...Object.keys(before.files), ...Object.keys(after.files)]);
  const changes = [...names].filter(name => before.files[name] !== after.files[name]);
  if (JSON.stringify(before.problem) !== JSON.stringify(after.problem)) changes.push('문제');
  if (JSON.stringify(before.solutions) !== JSON.stringify(after.solutions)) changes.push('문제 보관함');
  return changes.join(', ') || '탭과 화면 배치';
}

export async function saveCloud(memberId, revision, snapshot, signal) {
  const response = await fetch('/api/workspace', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId, revision, snapshot }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (response.status === 401 || response.status === 403) return { expired: true };
  const result = await response.json();
  if (response.status === 409) {
    const remote = normalizeWorkspace(result.snapshot);
    if (remote && Number.isInteger(result.revision)) return { conflict: true, revision: result.revision, snapshot: remote };
  }
  if (!response.ok || result.revision !== revision + 1) throw new Error(result.error || '클라우드 저장에 실패했습니다.');
  return { revision: result.revision };
}
