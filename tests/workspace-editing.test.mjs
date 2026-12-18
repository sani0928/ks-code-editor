import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileChange, workspaceDiff } from '../lib/workspaceDiff.js';
import { vimPreferences } from '../lib/vimPreferences.js';
import { attachVim, skipVimKey } from '../lib/editorVim.js';

test('line diff preserves Korean, indentation, empty lines and both original texts', () => {
  const before = '합계 = 0\nfor 값 in 숫자:\n    합계 += 값\nprint(합계)';
  const after = '합계 = sum(숫자)\nprint(합계)\n';
  const { rows, added, removed } = workspaceDiff(before, after);
  assert.equal(added, 2);
  assert.equal(removed, 3);
  assert.equal(rows.filter(r => r.oldLine).map(r => r.text).join('\n'), before);
  assert.equal(rows.filter(r => r.newLine).map(r => r.text).join('\n'), after);
  assert.deepEqual(rows.find(r => r.kind === 'context'),
    { kind: 'context', oldLine: 4, newLine: 2, text: 'print(합계)' });
  assert.match(workspaceDiff('가\r\n나', '가\n나').message, /줄바꿈/);
  assert.equal(workspaceDiff('\t나', ' 나').removed, 1);
});

test('added, removed, empty and unchanged files remain distinct', () => {
  assert.equal(fileChange(undefined, ''), '추가');
  assert.equal(fileChange('', undefined), '삭제');
  assert.equal(fileChange('가', '나'), '변경');
  assert.equal(fileChange('가', '가'), '동일');
  assert.equal(workspaceDiff(undefined, '가\n나').added, 2);
  assert.equal(workspaceDiff('가\n나', undefined).removed, 2);
  assert.match(workspaceDiff(undefined, '').message, /빈 파일/);
  assert.match(workspaceDiff('가', '가').message, /같습니다/);
});

test('long unchanged sections collapse with correct line numbers and large inputs fall back', () => {
  const shared = '한글\n'.repeat(500);
  const { rows } = workspaceDiff(shared + 'a', shared + 'b');
  assert.equal(rows[0].skipped, 498);
  assert.equal(rows.at(-1).newLine, 501);
  assert.match(workspaceDiff('x'.repeat(500001), 'y').message, /생략/);
  assert.match(workspaceDiff('\n'.repeat(50000), '').message, /생략/);
});

test('Vim preferences persist per owner, follow other tabs, and tolerate blocked writes', t => {
  const data = new Map();
  globalThis.window = new EventTarget();
  t.after(() => { delete globalThis.window; });
  window.localStorage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const guest = vimPreferences(null);
  const first = vimPreferences('a');
  const second = vimPreferences('b');
  let notifications = 0;
  const stop = first.subscribe(() => notifications++);
  first.save(true);
  assert.equal(guest.read().enabled, false);
  assert.equal(second.read().enabled, false);
  assert.equal(notifications, 1);
  stop();
  assert.equal(first.read().enabled, true);
  const unsubscribe = first.subscribe(() => notifications++);
  const [key] = data.keys();
  data.set(key, 'off');
  window.dispatchEvent(Object.assign(new Event('storage'), { key }));
  assert.equal(first.read().enabled, false);
  assert.equal(notifications, 2);
  window.localStorage.setItem = () => { throw new Error('quota'); };
  first.save(true);
  assert.deepEqual(first.read(), { enabled: true, temporary: true });
  unsubscribe();
  assert.equal(guest.read().enabled, false);
});

test('IME and application shortcuts bypass Vim, including Esc during composition', () => {
  for (const browserEvent of [{ isComposing: true }, { keyCode: 229 }, { key: 'Process' },
    { ctrlKey: true, key: 's' }, { altKey: true }, { metaKey: true }]) {
    assert.ok(skipVimKey({ browserEvent }, false));
  }
  assert.ok(skipVimKey({ browserEvent: { key: 'Escape' } }, true));
  assert.ok(!skipVimKey({ browserEvent: { key: 'Escape' } }, false));
});

test('split editors remount without duplicate bindings or focus changes and clear registers on exit', () => {
  let resets = 0, presses = 0;
  const plugin = {
    VimMode: { Vim: { resetVimGlobalState_: () => resets++ } },
    initVimMode(editor) {
      const listener = editor.onKeyDown(() => presses++);
      return { dispose() { listener.dispose(); editor.focus(); } };
    },
  };
  function mockEditor() {
    const editor = { focus: () => assert.fail('detaching stole focus') };
    for (const key of ['onKeyDown', 'onDidCompositionStart', 'onDidCompositionEnd', 'onDidDispose']) {
      editor[key] = fn => {
        assert.equal(editor[key + 'Listener'], undefined);
        editor[key + 'Listener'] = fn;
        return { dispose: () => { delete editor[key + 'Listener']; } };
      };
    }
    return editor;
  }
  const a = mockEditor(), b = mockEditor();
  const left = attachVim(a, null, plugin);
  const right = attachVim(b, null, plugin);
  a.onDidCompositionStartListener();
  a.onKeyDownListener({ browserEvent: { key: 'i' } });
  b.onKeyDownListener({ browserEvent: { key: 'i' } });
  assert.equal(presses, 1);
  a.onDidDisposeListener();
  left();
  assert.equal(resets, 0);
  const again = attachVim(a, null, plugin);
  right();
  again();
  assert.equal(resets, 1);
  assert.equal(a.onKeyDownListener, undefined);
});
