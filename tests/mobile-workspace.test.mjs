import test from 'node:test';
import assert from 'node:assert/strict';
import { fitMobileViewport, watchMobileEditor } from '../hooks/useMobileWorkspace.js';
import { handleChatInputKeyDown } from '../lib/chatInput.js';

test('mobile viewport follows keyboard resize and pan and clears compact mode on close', () => {
  const state = {};
  const root = {
    style: { setProperty: (key, value) => { state[key] = value; } },
    toggleAttribute(key, value) { state[key] = value; },
  };
  fitMobileViewport(root, { height: 202.1, offsetTop: 47 }, 390);
  assert.deepEqual(state, {
    '--mobile-height': '202px', '--mobile-top': '47px', 'data-compact': true, 'data-short': true, 'data-keyboard': true,
  });
  fitMobileViewport(root, { height: 405, offsetTop: -2 }, 844);
  assert.deepEqual(state, {
    '--mobile-height': '405px', '--mobile-top': '0px', 'data-compact': true, 'data-short': false, 'data-keyboard': true,
  });
  fitMobileViewport(root, null, 844);
  assert.deepEqual(state, {
    '--mobile-height': '844px', '--mobile-top': '0px', 'data-compact': false, 'data-short': false, 'data-keyboard': false,
  });
  fitMobileViewport(root, { height: 520, offsetTop: 0 }, 560);
  assert.equal(state['data-compact'], true);
  assert.equal(state['data-keyboard'], false);
});

test('mobile Monaco restores each editor scroll and waits for Korean composition before revealing a cursor', t => {
  let resize;
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(fn) { resize = fn; }
    observe() {}
    disconnect() { resize = null; }
  };
  t.after(() => {
    if (original) globalThis.ResizeObserver = original;
    else delete globalThis.ResizeObserver;
  });
  const events = new Map();
  const listen = name => fn => {
    events.set(name, fn);
    return { dispose: () => events.delete(name) };
  };
  const node = { isConnected: true, clientHeight: 175 };
  const position = { lineNumber: 110, column: 6 };
  const calls = [];
  const editor = {
    getDomNode: () => node, layout() {}, hasTextFocus: () => true,
    getPosition: () => position,
    revealPositionInCenterIfOutsideViewport: pos => calls.push(pos),
    setScrollPosition: value => calls.push(value),
    onDidChangeCursorPosition: listen('cursor'),
    onDidScrollChange: listen('scroll'),
    onDidCompositionStart: listen('start'),
    onDidCompositionEnd: listen('end'),
    onDidFocusEditorText: listen('focus'),
  };
  const positions = new WeakMap();
  const status = [];
  const update = value => status.push(value);
  const stop = watchMobileEditor(editor, positions, update);
  events.get('cursor')();
  assert.deepEqual(status, ['Ln 110, Col 6', 'Ln 110, Col 6']);
  events.get('start')();
  resize();
  events.get('focus')();
  assert.deepEqual(calls, []);
  events.get('end')();
  assert.deepEqual(calls, [position]);
  const offset = { scrollTop: 1912, scrollLeft: 5 };
  events.get('scroll')(offset);
  node.clientHeight = 0;
  events.get('scroll')({ scrollTop: 0, scrollLeft: 0 });
  stop();
  assert.equal(resize, null);
  assert.equal(events.size, 0);
  node.clientHeight = 175;
  watchMobileEditor({ ...editor }, positions, update)();
  assert.deepEqual(calls, [position]);
  watchMobileEditor(editor, positions, update)();
  assert.deepEqual(calls, [position, offset]);
});

test('Korean IME Enter commits the character before the next Enter can submit chat', () => {
  let submits = 0;
  let prevented = 0;
  const enter = nativeEvent => handleChatInputKeyDown({
    key: 'Enter', nativeEvent, preventDefault() { prevented++; },
    currentTarget: { form: { requestSubmit() { submits++; } } },
  });
  enter({ isComposing: true });
  enter({ keyCode: 229 });
  assert.deepEqual([submits, prevented], [0, 0]);
  enter({});
  assert.deepEqual([submits, prevented], [1, 1]);
});
