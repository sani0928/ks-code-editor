export const codePresetLanguages = Object.freeze({
  python: 'Python',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  go: 'Go',
  rust: 'Rust',
  php: 'PHP',
  ruby: 'Ruby',
  shell: 'Shell',
  html: 'HTML',
  css: 'CSS',
  markdown: 'Markdown',
  json: 'JSON',
  xml: 'XML',
  sql: 'SQL',
  yaml: 'YAML',
  plaintext: '텍스트',
});

const namespace = 'ks-code-editor:code-presets:v1:';
const empty = Object.freeze({ templates: Object.freeze([]), snippets: Object.freeze([]) });
const kinds = ['templates', 'snippets'];
const prefixPattern = /^[\p{ID_Start}_]\p{ID_Continue}*$/u;
const snapshots = new Map();
const listeners = new Map();

function keyFor(scope) {
  return typeof scope === 'string' && scope ? namespace + scope : null;
}

function comparable(text) {
  return text.normalize('NFC').toLowerCase();
}

function validate(kind, entry) {
  if (!entry.name.trim()) return '이름을 입력해 주세요.';
  if (!Object.hasOwn(codePresetLanguages, entry.language)) return '언어를 선택해 주세요.';
  if (kind === 'snippets' && !prefixPattern.test(entry.prefix)) {
    return '입력 키워드는 글자 또는 밑줄로 시작하고 공백 없이 입력해 주세요.';
  }
  if (!entry.body.trim()) return '코드를 입력해 주세요.';
  return '';
}

function readEntry(kind, value) {
  if (typeof value?.id !== 'string' || !value.id || typeof value.name !== 'string' ||
      typeof value.language !== 'string' || typeof value.body !== 'string' ||
      (kind === 'snippets' && typeof value.prefix !== 'string')) return null;
  const { id, name, language, body } = value;
  const entry = kind === 'snippets' ? { id, name, language, prefix: value.prefix, body } : { id, name, language, body };
  return validate(kind, entry) ? null : Object.freeze(entry);
}

export function getEmptyCodePresets() {
  return empty;
}

export function getUserCodePresets(scope) {
  const key = keyFor(scope);
  if (!key || typeof window === 'undefined') return empty;
  let raw;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return empty;
  }
  if (raw === null) return empty;
  const cached = snapshots.get(key);
  if (cached?.raw === raw) return cached.value;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const value = Object.fromEntries(kinds.map(kind => [
    kind, Object.freeze(Array.isArray(parsed?.[kind]) ? parsed[kind].map(entry => readEntry(kind, entry)).filter(Boolean) : []),
  ]));
  Object.freeze(value);
  snapshots.set(key, { raw, value });
  return value;
}

export function subscribeUserCodePresets(scope, listener) {
  const key = keyFor(scope);
  if (!key || typeof window === 'undefined') return () => {};
  const scopedListeners = listeners.get(key) ?? new Set();
  scopedListeners.add(listener);
  listeners.set(key, scopedListeners);
  function onStorage(event) {
    if (event.key === key || event.key === null) listener();
  }
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
    scopedListeners.delete(listener);
    if (!scopedListeners.size) listeners.delete(key);
  };
}

function persist(scope, value) {
  const key = keyFor(scope);
  if (!key || typeof window === 'undefined') throw new Error('프리셋을 저장할 계정을 확인해 주세요.');
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('브라우저에 저장할 수 없습니다. 저장 공간과 브라우저 설정을 확인해 주세요.');
  }
  for (const listener of listeners.get(key) ?? []) listener();
}

function assertUnchanged(current, original) {
  if (!current || Object.keys(current).some(field => current[field] !== original[field])) {
    throw new Error('다른 탭에서 이 항목이 변경되었습니다. 취소한 뒤 다시 열어 주세요.');
  }
}

export function saveUserCodePreset(scope, kind, draft, original = null) {
  const id = original?.id ?? (crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'));
  const entry = { id, name: draft.name.trim(), language: draft.language, body: draft.body };
  if (kind === 'snippets') entry.prefix = draft.prefix.trim();
  const error = validate(kind, entry);
  if (error) throw new Error(error);

  const current = getUserCodePresets(scope);
  const index = current[kind].findIndex(item => item.id === entry.id);
  if (original) assertUnchanged(current[kind][index], original);
  for (const item of current[kind]) {
    if (item.id === entry.id || item.language !== entry.language) continue;
    if (comparable(item.name) === comparable(entry.name)) {
      throw new Error('이 언어에 같은 이름이 있습니다.');
    }
    if (kind === 'snippets' && comparable(item.prefix) === comparable(entry.prefix)) {
      throw new Error('이 언어에 같은 입력 키워드가 있습니다.');
    }
  }
  const entries = current[kind].slice();
  if (original) entries[index] = entry;
  else entries.push(entry);
  persist(scope, { ...current, [kind]: entries });
}

export function deleteUserCodePreset(scope, kind, original) {
  const current = getUserCodePresets(scope);
  assertUnchanged(current[kind].find(item => item.id === original.id), original);
  persist(scope, { ...current, [kind]: current[kind].filter(item => item.id !== original.id) });
}
