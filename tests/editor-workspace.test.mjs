import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useCodeExecution } from '../hooks/useCodeExecution.js';
import { useProblem } from '../hooks/useProblem.js';
import { useEditorTabs } from '../hooks/useEditorTabs.js';
import { moveEditorTab, openEditorTab, reorderEditorTab, splitEditorGroup } from '../lib/editorTabs.js';
import { captureWorkspace, normalizeWorkspace, parseWorkspaceBackup } from '../lib/workspaceSnapshot.js';

// Capture the initial event handlers only. These tests observe callbacks, signals and refs,
// without relying on React effects or state updates during server rendering.
function handlers(useHook) {
  let result;
  function Probe() {
    result = useHook();
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result;
}

const files = { 'main.py': 'print(1)', 'input.txt': '1 2' };

test('split, reorder, move and reopen preserve tab ownership in the legacy JSON fields', () => {
  const old = normalizeWorkspace({
    files, groups: [{ tabs: ['main.py', 'input.txt', 'README.md'], activeTab: 'main.py' }],
  });
  const split = splitEditorGroup(old, { type: 'tab', filename: 'main.py' });
  assert.deepEqual(split.groups.map(group => group.width), ['50%', '50%']);
  assert.equal(splitEditorGroup(split, { type: 'file', filename: 'style.css' }), split);
  assert.equal(moveEditorTab(split, 'main.py', 99, 0), split);
  const reopened = openEditorTab(split, 'main.py', 0);
  assert.equal(reopened.activeGroupId, 1);
  const moved = moveEditorTab(reopened, 'input.txt', 1, 0);
  const layout = reorderEditorTab(moved, 'input.txt', 1, 2);
  assert.deepEqual(layout.groups.map(group => group.tabs), [['README.md'], ['main.py', 'input.txt']]);
  const { activeFile, openTabs } = handlers(() => useEditorTabs({ layout }, files));
  assert.equal(activeFile, 'input.txt');
  assert.deepEqual(openTabs, ['README.md', 'main.py', 'input.txt']);
  const snapshot = captureWorkspace({ files, ...layout, currentFile: activeFile, openTabs });
  assert.deepEqual(parseWorkspaceBackup(JSON.stringify(snapshot), 'member').snapshot, snapshot);
  const merged = moveEditorTab(snapshot, 'README.md', 1, 1);
  assert.equal(merged.groups.length, 1);
  assert.equal(merged.groups[0].width, '100%');
  assert.deepEqual(merged.groups[0].tabs, ['main.py', 'README.md', 'input.txt']);
});

test('only the latest problem can install a preview and restore a solution even when fetch ignores abort', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', (_, { signal, body }) => {
    const { problemId } = JSON.parse(body);
    const { promise, resolve } = Promise.withResolvers();
    requests.push({ signal, finish: () => resolve(Response.json({
      success: true, problemInfo: { problemId, title: '문제' + problemId }, problemHtml: '<p>' + problemId + '</p>',
    })) });
    return promise;
  });
  const previews = [];
  const views = [];
  const latestSnapshot = { current: normalizeWorkspace({ files }) };
  let restored = files;
  const { loadProblem } = handlers(() => useProblem({
    files, latestSnapshot, setFiles: update => { restored = update(restored); },
    installPreview: preview => previews.push(preview.filename),
    onShowPreview: view => views.push(view), onProblemSelected() {},
  }));
  const first = loadProblem('1000', true);
  const second = loadProblem('1001', true);
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, false);
  latestSnapshot.current = normalizeWorkspace({
    files, solutions: {
      1000: { title: '이전', files: { 'main.py': 'print(0)' } },
      1001: { title: '선택', files: { 'main.py': 'print(2)' } },
    },
  });
  requests[1].finish();
  await second;
  requests[0].finish();
  await first;
  assert.deepEqual(previews, ['문제1001.html']);
  assert.deepEqual(views, ['problem']);
  assert.deepEqual(restored, { ...files, 'main.py': 'print(2)' });
});

test('a stopped job finishing late cannot release the replacement run', async () => {
  const target = { problemId: '1000', filename: 'main.py', language: 'python', code: 'print(1)', revision: 1 };
  const runner = handlers(() => useCodeExecution(target, null, ''));
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  let prior;
  let replacement;
  const oldRun = runner.start('single', job => { prior = job; return first.promise; });
  runner.stop();
  assert.ok(prior.signal.aborted);
  const newRun = runner.start('single', job => { replacement = job; return second.promise; });
  first.resolve();
  await oldRun;
  assert.equal(prior.ownsRun(), false);
  assert.equal(replacement.ownsRun(), true);
  assert.equal(replacement.signal.aborted, false);
  second.resolve();
  await newRun;
  assert.equal(replacement.ownsRun(), false);
});
