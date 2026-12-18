import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { skeletonCodes } from '../constants/skeletonCode.js';
import { useExecutionTarget } from '../hooks/useCodeExecution.js';
import { useProblem } from '../hooks/useProblem.js';
import { changeWorkspaceFile, fileNameError, fileTemplates, reconcileSolutionTabs, restoreSolutionFiles } from '../lib/workspaceFiles.js';
import { captureWorkspace, normalizeWorkspace, parseWorkspaceBackup, switchSolution } from '../lib/workspaceSnapshot.js';
import { prepareRestore, restoreFiles } from '../lib/workspaceRecovery.js';
import { getUserCodePresets, saveUserCodePreset } from '../lib/userCodePresets.js';

const files = { ...skeletonCodes, '풀이.py': 'print("한글")', 'Graph.java': 'class Graph {}' };
const layout = {
  activeGroupId: 9,
  groups: [
    { id: 4, tabs: ['input.txt'], activeTab: 'input.txt', width: '40%' },
    { id: 9, tabs: ['풀이.py'], activeTab: '풀이.py', width: '60%' },
  ],
};
const state = { files, layout };

test('the new file menu reads only the active account and matching language', t => {
  const data = new Map();
  globalThis.window = { localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } };
  t.after(() => { delete globalThis.window; });
  for (const scope of ['42', '73', 'guest']) {
    saveUserCodePreset(scope, 'templates', { name: '내 풀이', language: 'python', body: 'print(' + scope + ')' });
  }
  const own = getUserCodePresets('42').templates;
  assert.deepEqual(fileTemplates('a.py', own).filter(item => item.id).map(item => item.body), ['print(42)']);
  assert.ok(!fileTemplates('a.js', own).some(item => item.id));
});

test('code filenames reject ambiguous, reserved, non-persistent and colliding names', () => {
  for (const name of [' ', '.py', 'foo', 'a.py ', '../main.py', 'a\\b.py', 'A:foo.py', 'a\n.py',
    'NUL.py', 'con.foo.py', 'lpt1.c', 'com2.js', 'admin.html', '문제.html', '옜다추천.ai', 'INPUT.txt',
    'README.md', 'STYLE.css', '씨.c', 'GRAPH.Java', '풀이.py'.normalize('NFD'), 'a'.repeat(254) + '.py']) {
    assert.ok(fileNameError(files, name), name);
  }
  assert.equal(fileNameError(files, '새 풀이 2.py'), '');
  assert.equal(fileNameError(files, 'graph.java', 'Graph.java'), '');
  for (const source of ['input.txt', 'style.css', 'problem.html', 'README.md', '누락.py']) {
    assert.ok(changeWorkspaceFile(state, { action: 'delete', source }).error);
  }
});

test('creating a file applies a language-specific template once and activates it in the current pane', () => {
  const templates = [
    { id: '1', name: '입력', language: 'python', body: 'a = input()' },
    { id: '2', name: '정렬', language: 'cpp', body: 'sort();' },
  ];
  const options = fileTemplates('a.PY', templates);
  assert.deepEqual(options.map(item => item.name), ['빈 파일', '기본 예제', '입력']);
  assert.equal(fileTemplates('b.cpp', templates).at(-1).body, 'sort();');
  const created = changeWorkspaceFile(state, { action: 'create', name: 'a.PY', body: options[2].body });
  assert.equal(created.files['a.PY'], 'a = input()');
  assert.deepEqual(created.layout.groups[1].tabs, ['풀이.py', 'a.PY']);
  assert.equal(created.layout.groups[1].activeTab, 'a.PY');
  assert.ok(changeWorkspaceFile(created, { action: 'create', name: 'a.py' }).error);
  assert.ok(!Object.hasOwn(files, 'a.PY'));
});

test('renaming, saving, reloading and deleting an open file preserve the other pane and original content', () => {
  const renamed = changeWorkspaceFile(state, { action: 'rename', source: '풀이.py', name: '최종.py' });
  const saved = captureWorkspace({ ...renamed.layout, files: renamed.files, currentFile: '최종.py',
    openTabs: renamed.layout.groups.flatMap(group => group.tabs), lastCodeFile: '최종.py' });
  const loaded = prepareRestore(parseWorkspaceBackup(JSON.stringify(saved), '42').snapshot, '42');
  assert.equal(loaded.lastCodeFile, '최종.py');
  assert.deepEqual(loaded.openTabs, ['input.txt', '최종.py']);
  assert.deepEqual(loaded.groups.map(group => group.width), ['40%', '60%']);
  assert.equal(loaded.files['최종.py'], files['풀이.py']);
  assert.ok(!Object.hasOwn(loaded.files, '풀이.py'));
  const deleted = changeWorkspaceFile({ files: loaded.files, layout: loaded }, { action: 'delete', source: '최종.py' });
  assert.deepEqual(deleted.layout.groups, [{ id: 0, tabs: ['input.txt'], activeTab: 'input.txt', width: '100%' }]);
  assert.ok(!Object.hasOwn(restoreFiles(deleted.files), '최종.py'));
});

test('default names are re-created immediately and the last tab never points to a missing file', () => {
  const source = '파이쑝.py';
  const current = { files: { ...files, [source]: '수정' }, layout: normalizeWorkspace({ files: {} }) };
  const renamed = changeWorkspaceFile(current, { action: 'rename', source, name: '다른.py' });
  assert.equal(renamed.files['다른.py'], '수정');
  assert.equal(renamed.files[source], skeletonCodes[source]);
  const reset = changeWorkspaceFile(current, { action: 'delete', source });
  assert.equal(reset.files[source], skeletonCodes[source]);
  assert.equal(reset.layout.groups[0].activeTab, source);
  const deleted = changeWorkspaceFile(renamed, { action: 'delete', source: '다른.py' });
  assert.equal(deleted.layout.groups[0].activeTab, source);
});

test('legacy tabs, archived execution target and problem-specific file membership survive JSON', () => {
  const problem = id => ({ problemId: id, title: id, filename: id + '.html', previewHtml: '' });
  const a = normalizeWorkspace({ files: { 'a.py': 'A', 'input.txt': '1' }, problem: problem('1000'),
    openTabs: ['a.py', 'input.txt'], currentFile: 'input.txt', lastCodeFile: 'a.py' });
  assert.deepEqual(a.groups[0].tabs, ['a.py', 'input.txt']);
  assert.equal(a.groups[0].activeTab, 'input.txt');
  const b = normalizeWorkspace({ files: { '풀이.py': 'B', 'input.txt': '2' }, problem: problem('1001'),
    solutions: switchSolution(a, '1001').solutions });
  const back = switchSolution(parseWorkspaceBackup(JSON.stringify(b), null).snapshot, '1000');
  const restored = restoreSolutionFiles(b.files, back.restored);
  assert.deepEqual(restored, a.files);
  assert.deepEqual(back.solutions['1001'].files, b.files);
  assert.equal(b.solutions['1000'].lastCodeFile, 'a.py');
  assert.deepEqual(reconcileSolutionTabs(layout, restored).groups.map(g => g.tabs), [['input.txt']]);
  function probe(initial) {
    let target;
    function Probe() {
      target = useExecutionTarget(initial, restored, 'input.txt', '1000').target;
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    return target;
  }
  assert.equal(probe(a).code, 'A');
  assert.equal(probe({ lastCodeFile: '없음.py' }).filename, 'a.py');
});

test('new files count the union of archived and default names before changing the workspace', () => {
  const archived = Object.fromEntries(Array.from({ length: 192 }, (_, i) => [i + '.py', '']));
  const full = { ...state, solutions: { 1: { files: archived } } };
  assert.match(changeWorkspaceFile(full, { action: 'create', name: 'extra.py' }).error, /200개/);
  assert.ok(changeWorkspaceFile(full, { action: 'delete', source: 'Graph.java' }).files);
});

test('renaming an inactive or closed file never takes focus from the other pane', () => {
  const inactive = { ...state, layout: { ...layout, activeGroupId: 4 } };
  const renamed = changeWorkspaceFile(inactive, { action: 'rename', source: '풀이.py', name: 'solution.js' });
  assert.equal(renamed.layout.activeGroupId, 4);
  assert.equal(renamed.layout.groups[1].activeTab, 'solution.js');
  const closed = changeWorkspaceFile(renamed, { action: 'rename', source: 'Graph.java', name: 'Tree.java' });
  assert.deepEqual(closed.layout, renamed.layout);
  assert.equal(closed.files['Tree.java'], files['Graph.java']);
});

test('a mocked problem load removes stale code tabs and preserves the theme, problem preview and archived input', async t => {
  const snapshot = normalizeWorkspace({
    files: { '풀이.py': 'A', 'input.txt': '1', 'style.css': 'theme' },
    problem: { problemId: '1000', title: 'A', filename: 'A.html', previewHtml: '' },
    solutions: { 1001: { title: 'B', files: { 'B.py': 'B', 'input.txt': '2' }, lastCodeFile: 'B.py' } },
  });
  t.mock.method(globalThis, 'fetch', () => Response.json({
    success: true, problemInfo: { problemId: '1001', title: 'B' }, problemHtml: '<p>B</p>',
  }));
  let current = { ...snapshot.files, 'problem.html': 'problem' };
  let currentLayout = layout;
  let load;
  function Probe() {
    load = useProblem({
      initial: snapshot, files: current, latestSnapshot: { current: snapshot },
      setEditorLayout: fn => { currentLayout = fn(currentLayout); },
      setFiles: fn => { current = fn(current); },
      installPreview() {}, onProblemSelected() {}, onShowPreview() {},
    }).loadProblem;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  assert.equal(await load('1001', true), true);
  assert.deepEqual(current, { 'B.py': 'B', 'input.txt': '2', 'style.css': 'theme', 'problem.html': 'problem' });
  assert.deepEqual(currentLayout.groups.map(group => group.tabs), [['input.txt']]);
});
