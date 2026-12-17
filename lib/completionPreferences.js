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
