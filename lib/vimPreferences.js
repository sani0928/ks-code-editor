const preferences = new Map();
const defaults = { enabled: false };

export function vimPreferences(memberId) {
  const owner = memberId == null ? 'guest' : 'member:' + encodeURIComponent(memberId);
  const key = 'ks-code-editor:vim:v1:' + owner;
  if (preferences.has(key)) return preferences.get(key);
  const listeners = new Set();
  let current;

  function read() {
    if (!current) {
      try {
        current = { enabled: window.localStorage.getItem(key) === 'on' };
      } catch {
        current = defaults;
      }
    }
    return current;
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  function refresh(event) {
    if (event.key !== key && event.key !== null) return;
    current = undefined;
    notify();
  }

  const store = {
    read,
    server: () => defaults,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) window.addEventListener('storage', refresh);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          window.removeEventListener('storage', refresh);
          if (!current?.temporary) current = undefined;
        }
      };
    },
    save(enabled) {
      try {
        window.localStorage.setItem(key, enabled ? 'on' : 'off');
        current = { enabled };
      } catch {
        current = { enabled, temporary: true };
      }
      notify();
    },
  };
  preferences.set(key, store);
  return store;
}
