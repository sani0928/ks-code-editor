import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareExample } from '../lib/exampleComparison.js';
import { getBojProblem } from '../lib/solvedAc.js';
import { createInitialFiles, getProblemPreviewFilename, getSortedFileList } from '../lib/fileManager.js';
import {
  captureWorkspace, firstWorkspaceFile, normalizeWorkspace, parseWorkspaceBackup, workspaceBackup, workspaceMaxBytes,
} from '../lib/workspaceSnapshot.js';
import { adminTabId, closeEditorTab, openEditorTab, replaceEditorTab } from '../lib/editorTabs.js';

test('legacy hint tabs restore with the new name only once', () => {
  const tabs = ['a.py', '옜다정답.ai', '옜다힌트.ai'];
  for (const groups of [[], [{ tabs, activeTab: tabs[1] }]]) {
    const state = normalizeWorkspace({ files: { 'a.py': 'print(1)' }, groups, openTabs: tabs, currentFile: tabs[1] });
    assert.equal(state.currentFile, '옜다힌트.ai');
    assert.equal(state.groups[0].activeTab, '옜다힌트.ai');
    assert.deepEqual(state.groups[0].tabs, ['a.py', '옜다힌트.ai']);
  }
});

test('workspace captures edited problem source and restores tabs without persisting profile HTML', () => {
  const files = {
    'main.py': 'print(1)', 'input.txt': '1', 'style.css': ':root {}',
    'Test.html': '', 'fixture.html': '<h1>Account profile</h1>',
  };
  const snapshot = captureWorkspace({
    files, problem: { problemId: 1741, title: 'Test', filename: 'Test.html', previewHtml: '<p>Original</p>' },
    currentFile: 'fixture.html', openTabs: ['main.py', 'fixture.html'],
    groups: [{ id: 42, tabs: ['Test.html', 'fixture.html'], activeTab: 'fixture.html', width: '100%' }], activeGroupId: 42,
  });
  assert.deepEqual(Object.keys(snapshot.files), ['input.txt', 'main.py', 'style.css']);
  assert.equal(snapshot.problem.previewHtml, '');
  assert.equal(snapshot.groups[0].activeTab, 'Test.html');
  assert.equal(snapshot.currentFile, 'Test.html');
  assert.deepEqual(normalizeWorkspace(snapshot), snapshot);
  assert.deepEqual(parseWorkspaceBackup(`\uFEFF${JSON.stringify(snapshot, null, 2)}`, '42'), { snapshot });
  assert.equal(normalizeWorkspace({ ...snapshot, files: { '../main.py': 'print(2)' } }), null);
});

test('workspace backup import rejects invalid files and oversized UTF-8 snapshots', () => {
  assert.ok(parseWorkspaceBackup('{broken', '42').error);
  assert.ok(parseWorkspaceBackup(JSON.stringify({ files: { '../main.py': 'print(2)' } }), '42').error);
  const oversized = { files: { 'input.txt': '가'.repeat(Math.ceil(workspaceMaxBytes / 3)) } };
  assert.match(parseWorkspaceBackup(JSON.stringify(oversized), '42').error, /저장 용량/);
});

test('legacy previews are discarded while a matching problem title and its edited source survive', () => {
  assert.equal(getSortedFileList(createInitialFiles()).includes('profile.html'), false);
  assert.equal(getProblemPreviewFilename({ title: 'fixture_user' }), 'fixture_user.html');
  for (const filename of ['fixture_user.html', 'profile.html']) {
    const old = filename === 'fixture_user.html' ? 'profile.html' : 'fixture_user.html';
    const legacy = {
      files: { 'run.py': 'print(42)', 'input.txt': '42', [old]: 'private', [filename]: '<p>edited</p>' },
      problem: { problemId: '1', title: 'fixture_user', filename, previewHtml: 'old' },
      groups: [{ tabs: [old], activeTab: old }, { tabs: ['run.py', filename], activeTab: filename }],
      activeGroupId: 0, currentFile: old, openTabs: [old, 'run.py', filename, 'fixture_user (프로필).html'],
    };
    const { snapshot } = parseWorkspaceBackup(JSON.stringify(legacy), '1');
    assert.deepEqual(snapshot.files, { 'run.py': 'print(42)', 'input.txt': '42' });
    assert.deepEqual(snapshot.openTabs, ['run.py', filename]);
    assert.equal(snapshot.groups.length, 1);
    assert.equal(snapshot.groups[0].activeTab, filename);
    assert.equal(snapshot.currentFile, filename);
    assert.equal(snapshot.problem.previewHtml, '<p>edited</p>');
    assert.deepEqual(normalizeWorkspace(snapshot), snapshot);
    assert.ok(!JSON.stringify(snapshot).includes('private'));
  }
});

test('the admin tab name is reserved and its internal ID cannot be restored as a workspace tab', () => {
  assert.equal(getProblemPreviewFilename({ problemId: 1741, title: 'Admin' }), '문제 1741.html');
  const snapshot = normalizeWorkspace({
    files: { 'main.py': 'print(1)' },
    groups: [{ tabs: ['main.py', adminTabId], activeTab: adminTabId }],
    currentFile: adminTabId,
    openTabs: ['main.py', adminTabId],
  });
  assert.deepEqual(snapshot.groups[0].tabs, ['main.py']);
  assert.equal(snapshot.groups[0].activeTab, 'main.py');
  assert.equal(snapshot.currentFile, 'main.py');
  assert.deepEqual(snapshot.openTabs, ['main.py']);
});

test('opening a tab or updating a problem preview focuses its existing pane', () => {
  const layout = {
    activeGroupId: 9,
    groups: [
      { id: 7, tabs: ['input.txt', 'problem.html', '옜다추천.ai'], activeTab: 'input.txt' },
      { id: 9, tabs: ['main.py'], activeTab: 'main.py' },
    ],
  };
  const recommendation = openEditorTab(layout, '옜다추천.ai', 9);
  assert.equal(recommendation.activeGroupId, 7);
  assert.equal(recommendation.groups[0].activeTab, '옜다추천.ai');
  assert.deepEqual(recommendation.groups[1].tabs, ['main.py']);

  const problem = replaceEditorTab(layout, '새 문제.html', new Set(['problem.html']), true, 9);
  assert.equal(problem.activeGroupId, 7);
  assert.equal(problem.groups[0].activeTab, '새 문제.html');
  assert.deepEqual(problem.groups[0].tabs, ['input.txt', '새 문제.html', '옜다추천.ai']);
  assert.deepEqual(problem.groups[1].tabs, ['main.py']);

  const background = replaceEditorTab(layout, '새 문제.html', new Set(['problem.html']), false, 9);
  assert.equal(background.activeGroupId, 9);
  assert.equal(background.groups[0].activeTab, 'input.txt');
  assert.equal(openEditorTab(layout, 'README.md', 99).activeGroupId, 9);
});

test('workspaces restored from older saves keep one copy of each tab', () => {
  const workspace = normalizeWorkspace({
    files: {},
    activeGroupId: 1,
    groups: [
      { tabs: ['옜다추천.ai', 'README.md'], activeTab: '옜다추천.ai' },
      { tabs: ['옜다추천.ai'], activeTab: '옜다추천.ai' },
    ],
  });
  assert.deepEqual(workspace.groups.map(group => group.tabs), [['README.md'], ['옜다추천.ai']]);
  assert.equal(workspace.groups[0].activeTab, 'README.md');
  assert.equal(workspace.activeGroupId, 1);
});

test('closing the last tab at 199 or 200 files uses the same real file as initial hydration', () => {
  for (const count of [199, 200]) {
    const files = Object.fromEntries(Array.from({ length: count }, (_, i) => [i + '.py', String(i)]));
    const initial = normalizeWorkspace({ files });
    const first = firstWorkspaceFile(initial.files);
    assert.equal(first, '0.py');
    const closed = closeEditorTab(initial, first, 0, first);
    assert.deepEqual(closed.groups[0].tabs, [first]);
    assert.equal(closed.groups[0].activeTab, first);
    const edited = { ...files, [first]: 'print(777)', '1.py': 'print(123)' };
    const layout = openEditorTab(closed, '1.py');
    const saved = captureWorkspace({ ...initial, ...layout, files: edited, currentFile: '1.py', openTabs: layout.groups[0].tabs });
    assert.deepEqual(normalizeWorkspace(JSON.parse(JSON.stringify(saved))).files, edited);
    assert.equal(Object.keys(saved.files).length, count);
    assert.ok(!Object.hasOwn(saved.files, '파이쑝.py'));
  }
  assert.equal(firstWorkspaceFile({ '0.py': '', '파이쑝.py': '' }), '파이쑝.py');
  assert.equal(firstWorkspaceFile({ 'input.txt': '', '1.py': '' }), '1.py');
  assert.equal(firstWorkspaceFile({ 'input.txt': '' }), 'input.txt');
});

test('an invalid 201-file capture retains all user files for export without profile HTML', () => {
  const files = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [i + '.py', 'edited ' + i]));
  const workspace = { files: { ...files, 'owner.html': 'profile' },
    currentFile: '200.py', groups: [{ id: 0, tabs: ['200.py'] }], openTabs: ['200.py'], activeGroupId: 0 };
  assert.equal(captureWorkspace(workspace), null);
  const backup = JSON.parse(JSON.stringify(workspaceBackup(workspace)));
  assert.deepEqual(backup.files, files);
  assert.ok(parseWorkspaceBackup(JSON.stringify(backup), '42').error);
});

test('example comparison preserves significant whitespace and checks matched input only', () => {
  const problem = { problemId: 1000, sampleInputs: ['1 2', 'A\n\nB'], sampleOutputs: ['3', 'ok'] };
  assert.equal(compareExample(problem, '1 2\r\n', '3\n').matches, true);
  assert.equal(compareExample(problem, '1 2', '3 \n').matches, false);
  assert.equal(compareExample(problem, 'A\r\n\r\nB', 'ok').number, 2);
  assert.equal(compareExample(problem, 'A\r\nB', 'ok'), null);
});

test('solved.ac v4 uses app credentials and trusts only a matching BOJ reference', async (t) => {
  const snapshot = { ...process.env };
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    for (const name of ['SOLVED_AC_CLIENT_ID', 'SOLVED_AC_CLIENT_SECRET']) {
      if (snapshot[name] === undefined) delete process.env[name];
      else process.env[name] = snapshot[name];
    }
  });

  const { signal } = new AbortController();
  delete process.env.SOLVED_AC_CLIENT_ID;
  delete process.env.SOLVED_AC_CLIENT_SECRET;
  globalThis.fetch = () => assert.fail('missing credentials should skip the optional lookup');
  assert.equal(await getBojProblem('1000', signal), null);
  process.env.SOLVED_AC_CLIENT_ID = 'fixture-client';
  process.env.SOLVED_AC_CLIENT_SECRET = 'fixture-secret';
  let judgeIds = [{ ojId: 'boj', problemId: '1000' }];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://solved.ac/api/v4/problems/1000');
    assert.equal(options.headers['x-client-id'], 'fixture-client');
    assert.equal(options.headers['x-client-secret'], 'fixture-secret');
    return Response.json({ level: 3, judgeIds });
  };
  assert.equal((await getBojProblem('1000', signal)).level, 3);
  judgeIds = [{ ojId: 'different-judge', problemId: '1000' }];
  assert.equal(await getBojProblem('1000', signal), null);
});
