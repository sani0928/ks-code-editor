// monaco-vim shares registers, searches and macros across all attached editors.
// Workspace remounts on account changes. Clear these when its last editor leaves.
let attached = 0;

export function skipVimKey(event, composing) {
  const key = event.browserEvent;
  return composing || key.isComposing || key.keyCode === 229 || key.key === 'Process'
    || key.ctrlKey || key.metaKey || key.altKey;
}

export function attachVim(editor, status, { initVimMode, VimMode }) {
  let composing = false;
  let disposed = false;
  // Filter only the adapter's listener. Monaco and application shortcuts still
  // see their original events. Closing an inactive bar must not steal focus.
  const target = new Proxy(editor, {
    get(instance, name) {
      if (name === 'onKeyDown') return listener => instance.onKeyDown(event => {
        if (!skipVimKey(event, composing)) listener(event);
      });
      if (name === 'focus') return () => { if (!disposed) instance.focus(); };
      const value = instance[name];
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
  const adapter = initVimMode(target, status);
  attached++;
  const start = editor.onDidCompositionStart(() => { composing = true; });
  const end = editor.onDidCompositionEnd(() => { composing = false; });
  const dispose = editor.onDidDispose(detach);
  function detach() {
    if (disposed) return;
    disposed = true;
    start.dispose();
    end.dispose();
    dispose.dispose();
    try {
      adapter.dispose();
    } finally {
      // monaco-vim 0.4.4 also exposes the last repeat-command target.
      if (globalThis.cm === adapter) delete globalThis.cm;
      if (--attached === 0) VimMode.Vim.resetVimGlobalState_();
    }
  }
  return detach;
}
