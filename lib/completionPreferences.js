const key = 'ks-code-editor:completion:v1';
const defaults = { enabled: true, snippetsEnabled: true };
const listeners = new Set();
let current;

export function getDefaultCompletionPreferences() {
  return defaults;
}

function normalize(value) {
  return {
    enabled: value?.enabled !== false,
    snippetsEnabled: value?.snippetsEnabled !== false,
  };
}

export function getCompletionPreferences() {
  if (typeof window === 'undefined') return defaults;
  if (!current) {
    try {
      current = normalize(JSON.parse(window.localStorage.getItem(key)));
    } catch {
      current = defaults;
    }
  }
  return current;
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event) {
  if (event.key === key || event.key === null) {
    current = undefined;
    notify();
  }
}

export function subscribeCompletionPreferences(listener) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

export function saveCompletionPreferences(value) {
  current = normalize(value);
  try {
    window.localStorage.setItem(key, JSON.stringify(current));
  } catch {
    current.temporary = true;
  }
  notify();
}

const stores = new Map();
const memberDefaults = Object.freeze({ ...defaults, vim: false, language: '' });
const guestStore = {
  read: getCompletionPreferences, server: getDefaultCompletionPreferences,
  subscribe: subscribeCompletionPreferences, save: saveCompletionPreferences,
};

export function editorPreferences(memberId) {
  if (memberId == null || memberId === 'guest') return guestStore;
  const owner = encodeURIComponent(memberId);
  if (stores.has(owner)) return stores.get(owner);
  const storageKey = 'ks-code-editor:preferences:v1:member:' + owner;
  const vimKey = 'ks-code-editor:vim:v1:member:' + owner;
  const views = new Set();
  const edits = new Set();
  let lastRaw;
  let snapshot = memberDefaults;

  function local() {
    if (typeof window === 'undefined') return null;
    if (snapshot.temporary) throw new Error('이 탭의 설정을 먼저 저장해 주세요.');
    const raw = window.localStorage.getItem(storageKey) ?? window.localStorage.getItem(vimKey);
    if (raw == null) return null;
    if (raw !== lastRaw) {
      const data = raw === 'on' || raw === 'off' ? { vim: raw === 'on' } : JSON.parse(raw);
      const { enabled, snippetsEnabled, vim, language } = { ...memberDefaults, ...data };
      snapshot = { enabled, snippetsEnabled, vim, language };
      lastRaw = raw;
    }
    return snapshot;
  }

  function read() {
    if (snapshot.temporary) return snapshot;
    try {
      return local() ?? memberDefaults;
    } catch {
      return memberDefaults;
    }
  }

  function refresh(event) {
    if (event && ![null, storageKey, vimKey].includes(event.key)) return;
    for (const listener of views) listener();
  }

  function write(value) {
    const { enabled, snippetsEnabled, vim, language } = value;
    const raw = JSON.stringify({ enabled, snippetsEnabled, vim, language });
    window.localStorage.setItem(storageKey, raw);
    lastRaw = raw;
    snapshot = JSON.parse(raw);
    refresh();
  }

  const store = {
    read, local, apply: write, server: () => memberDefaults,
    save(patch) {
      const next = { ...read(), ...patch };
      try {
        write(next);
      } catch {
        snapshot = { ...next, temporary: true };
        lastRaw = undefined;
        refresh();
        return;
      }
      for (const listener of edits) listener();
    },
    subscribe(listener) {
      views.add(listener);
      if (views.size === 1) window.addEventListener('storage', refresh);
      return () => {
        views.delete(listener);
        if (!views.size) window.removeEventListener('storage', refresh);
      };
    },
    subscribeEdits(listener) {
      edits.add(listener);
      return () => edits.delete(listener);
    },
  };
  stores.set(owner, store);
  return store;
}

export function sharedPreferences() {
  const patch = {};
  try {
    const completion = JSON.parse(window.localStorage.getItem(key));
    if (typeof completion?.enabled === 'boolean' && typeof completion.snippetsEnabled === 'boolean') {
      Object.assign(patch, normalize(completion));
    }
  } catch { /* 손상된 공용 항목은 제외한다. */ }
  try {
    const language = JSON.parse(window.localStorage.getItem('kscode_chatbot'))?.language;
    if (['', 'Python', 'JavaScript', 'C', 'C++', 'Java'].includes(language)) patch.language = language;
  } catch { /* 손상된 공용 항목은 제외한다. */ }
  return patch;
}
