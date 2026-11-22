import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareExample } from '../lib/exampleComparison.js';
import { getBojProblem } from '../lib/solvedAc.js';
import { getProblemPreviewFilename, getProfilePreviewFilename, getSortedFileList } from '../lib/fileManager.js';
import { captureWorkspace, normalizeWorkspace } from '../lib/workspaceSnapshot.js';

test('workspace captures edited problem source and restores tabs without persisting profile HTML', () => {
  const files = {
    'main.py': 'print(1)', 'input.txt': '1', 'style.css': ':root {}',
    'Test.html': '', 'fixture.html': '<h1>Account profile</h1>',
  };
  const snapshot = captureWorkspace({
    files, problem: { problemId: 1741, title: 'Test', filename: 'Test.html', previewHtml: '<p>Original</p>' },
    profileFilename: 'fixture.html', currentFile: 'fixture.html', openTabs: ['main.py', 'fixture.html'],
    groups: [{ id: 42, tabs: ['Test.html', 'fixture.html'], activeTab: 'fixture.html', width: '100%' }], activeGroupId: 42,
  });
  assert.deepEqual(Object.keys(snapshot.files), ['input.txt', 'main.py', 'style.css']);
  assert.equal(snapshot.problem.previewHtml, '');
  assert.equal(snapshot.groups[0].activeTab, 'profile.html');
  assert.equal(snapshot.currentFile, 'profile.html');
  assert.deepEqual(normalizeWorkspace(snapshot), snapshot);
  assert.equal(normalizeWorkspace({ ...snapshot, files: { '../main.py': 'print(2)' } }), null);
});

test('profile and problem previews use distinct filenames regardless of load order', () => {
  const problem = { problemId: 1741, title: 'fixture_user' };
  const problemFirst = getProblemPreviewFilename(problem, 'profile.html');
  const profileFirst = getProfilePreviewFilename('fixture_user', 'problem.html');
  assert.equal(problemFirst, 'fixture_user.html');
  assert.equal(profileFirst, 'fixture_user.html');
  assert.equal(getProfilePreviewFilename('fixture_user', problemFirst), 'fixture_user (프로필).html');
  assert.equal(getProblemPreviewFilename(problem, profileFirst), '문제 1741.html');
  assert.equal(getProfilePreviewFilename('problem', 'problem.html'), 'problem (프로필).html');
  assert.equal(getProblemPreviewFilename({ ...problem, filename: 'profile.html' }), '문제 1741.html');
  assert.deepEqual(getSortedFileList({ 'a.html': '', [profileFirst]: '' }, profileFirst), [profileFirst, 'a.html']);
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
