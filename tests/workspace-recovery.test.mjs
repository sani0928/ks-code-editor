import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { PUT } from '../app/api/workspace/route.js';
import {
  createDraft, describeChanges, listVersions, readGuest, readWorkspaceDraft,
  prepareRestore, preserveConflict, rememberVersion, resumeWorkspace, saveCloud, saveGuest,
} from '../lib/workspaceRecovery.js';
import { normalizeWorkspace, parseWorkspaceBackup, readWorkspaceBackup, switchSolution, workspaceMaxBytes } from '../lib/workspaceSnapshot.js';

class Store extends Map {
  get length() { return this.size; }
  key(index) { return [...this.keys()][index]; }
  getItem(name) { return this.get(name) ?? null; }
  removeItem(name) { this.delete(name); }
  setItem(name, value) {
    const used = [...this.values()].reduce((sum, item) => sum + item.length, 0);
    if (this.full || used - (this.get(name)?.length ?? 0) + value.length > this.quota) {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    }
    this.set(name, value);
  }
}

function browser(t) {
  for (const name of ['localStorage', 'sessionStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value: new Store() });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
}

const work = (code, input = '', id = '1000') => normalizeWorkspace({
  files: { 'main.py': code, 'input.txt': input, 'style.css': 'theme' },
  problem: { problemId: id, title: '문제', filename: id + '.html', previewHtml: '문제 내용' },
  groups: [{ tabs: ['main.py', 'input.txt'], activeTab: 'input.txt' }],
  currentFile: 'input.txt', openTabs: ['main.py', 'input.txt'],
});

test('guest revisions reject stale tabs and preserve both versions for a reversible restore', async t => {
  browser(t);
  const first = work('A', '1');
  const second = work('B', '2');
  assert.equal((await saveGuest(0, first)).revision, 1);
  const conflict = await saveGuest(0, second);
  assert.deepEqual(conflict, { revision: 1, snapshot: first, conflict: true });
  assert.deepEqual(readGuest().snapshot, first);
  rememberVersion(null, first, '충돌 상대본');
  rememberVersion(null, second, '복원 직전');
  assert.equal((await saveGuest(1, second)).revision, 2);
  assert.deepEqual(readGuest().snapshot, second);
  assert.deepEqual(listVersions(null).find(item => item.reason === '충돌 상대본').snapshot, first);
  assert.deepEqual(listVersions(null).find(item => item.reason === '복원 직전').snapshot, second);
  assert.match(describeChanges(first, second), /main.py/);
  assert.match(describeChanges(first, second), /input.txt/);
});

test('draft recovery is scoped to a verified account, prefers this tab and survives an older completion', t => {
  browser(t);
  const first = createDraft('42');
  const second = createDraft('42');
  first.write(2, work('one'));
  const pointer = new Map(sessionStorage);
  const recovered = readWorkspaceDraft('42');
  second.write(2, work('two'));
  assert.equal(readWorkspaceDraft('42').snapshot.files['main.py'], 'two');
  for (const [key, value] of pointer) sessionStorage.setItem(key, value);
  assert.equal(readWorkspaceDraft('42').snapshot.files['main.py'], 'one');
  first.write(2, work('three'));
  createDraft('42', recovered.source).clear();
  second.clear();
  const current = resumeWorkspace('42', { revision: 3, snapshot: work('remote') });
  assert.deepEqual(current.snapshot, work('three'));
  assert.deepEqual(current.conflict.snapshot, work('remote'));
  assert.equal(current.pending, true);
  assert.deepEqual(resumeWorkspace('42', { revision: 2, snapshot: work('remote') }).conflict, null);
  assert.equal(readWorkspaceDraft('420'), null);
  assert.equal(readWorkspaceDraft(null), null);
  rememberVersion('42', work('private'), '복원 직전');
  assert.deepEqual(listVersions('420'), []);
  assert.deepEqual(listVersions(null), []);
  assert.deepEqual(resumeWorkspace('42', { revision: 3, snapshot: work('three') }), { revision: 3, snapshot: work('three') });
  assert.equal(readWorkspaceDraft('42'), null);
});

test('legacy draft and JSON restore preserve tabs and reject a mismatched owner', t => {
  browser(t);
  const snapshot = work('old', '한글');
  const body = JSON.stringify({ memberId: '42', snapshot, revision: 1 });
  localStorage.setItem('kscode_workspace_draft:42', body);
  localStorage.setItem('kscode_workspace_draft:43', body);
  assert.deepEqual(readWorkspaceDraft('42').snapshot, snapshot);
  assert.equal(readWorkspaceDraft('43'), null);
  assert.deepEqual(parseWorkspaceBackup(JSON.stringify(snapshot), '42'), { snapshot });
});

test('reverting input during a lost PUT keeps the draft until its revision is confirmed', async t => {
  browser(t);
  const draft = createDraft('42');
  const original = work('code', '1');
  const sent = work('code', '2');
  const server = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => server.promise);
  draft.write(1, sent, true);
  const request = saveCloud('42', 1, sent, new AbortController().signal);
  draft.write(1, original, true);
  server.reject(new TypeError('lost response'));
  await assert.rejects(request, /lost response/);
  assert.equal(resumeWorkspace('42', { revision: 1, snapshot: original }).pending, true);
  const reopened = resumeWorkspace('42', { revision: 2, snapshot: sent });
  assert.equal(reopened.snapshot.files['input.txt'], '1');
  assert.equal(reopened.conflict.snapshot.files['input.txt'], '2');
  const confirmed = { revision: 3, snapshot: original };
  assert.deepEqual(resumeWorkspace('42', confirmed), confirmed);
  assert.equal(readWorkspaceDraft('42'), null);
});

test('two 1.8M-character conflict versions fit without a third copy and remain restorable', t => {
  browser(t);
  localStorage.quota = 5 * 1024 * 1024;
  const draft = createDraft('42');
  const current = work('a'.repeat(1_800_000));
  const other = { revision: 2, snapshot: work('b'.repeat(1_800_000)) };
  assert.equal(draft.write(1, current), true);
  preserveConflict('42', draft, 1, current, other);
  for (const snapshot of [current, other.snapshot]) {
    rememberVersion('42', snapshot, '복원 직전');
    rememberVersion('42', prepareRestore(snapshot, '42'), '복원 직전');
  }
  assert.deepEqual(listVersions('42').map(v => v.snapshot.files['main.py'][0]).sort(), ['a', 'b']);
  assert.equal(readWorkspaceDraft('42'), null);
  draft.write(2, current);
  assert.deepEqual(readWorkspaceDraft('42').snapshot, current);
  draft.clear();
  assert.equal(listVersions('42').length, 2);
});

test('a failed peer checkpoint restores the pending draft and leaves the editor recoverable', t => {
  browser(t);
  const draft = createDraft('42');
  const current = work('last');
  draft.write(1, current);
  localStorage.quota = 5000;
  assert.throws(() => preserveConflict('42', draft, 1, current, { snapshot: work('b'.repeat(6000)), revision: 2 }), /저장 공간/);
  assert.deepEqual(readWorkspaceDraft('42').snapshot, current);
});

test('restore validates the hydrated file count and cloud size before replacing the editor', () => {
  const files = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + '.py', '']));
  const backup = normalizeWorkspace({ files });
  assert.throws(() => prepareRestore(backup, null), /200개/);
  const defaults = prepareRestore({ files: {} }, null).files;
  const merged = { ...defaults, ...Object.fromEntries(Object.entries(files).slice(Object.keys(defaults).length)) };
  assert.equal(Object.keys(prepareRestore({ files: merged }, null).files).length, 200);
  const nearLimit = { files: { 'input.txt': 'x'.repeat(workspaceMaxBytes - 500) } };
  assert.ok(parseWorkspaceBackup(JSON.stringify(nearLimit), '42').snapshot);
  assert.throws(() => prepareRestore(nearLimit, '42'), /저장 용량/);
});

test('a guest can reopen a UTF-8 export above 5 MB while member limits still apply', async () => {
  const input = '가'.repeat(1_800_000);
  const file = new File([JSON.stringify({ files: { 'input.txt': input } })], 'guest.json');
  assert.ok(file.size > 5_000_000);
  assert.ok((await readWorkspaceBackup(file, '42')).error);
  const { snapshot } = await readWorkspaceBackup(file, null);
  assert.equal(prepareRestore(snapshot, null).files['input.txt'], input);
});

test('a legacy PUT cannot erase solutions at the current revision, an explicit empty archive can', async t => {
  const auth = { DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
    SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback' };
  for (const [key, value] of Object.entries(auth)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  const archived = { 1000: { title: 'A', files: { 'main.py': 'original' } } };
  const guards = [];
  t.mock.method(pg.Pool.prototype, 'query', async (sql, args) => {
    if (sql.includes('member_sessions')) return { rows: [{ solved_ac_id: '42' }] };
    if (sql.includes('SELECT snapshot')) return { rows: [{ revision: 7, snapshot: { files: {}, solutions: archived } }] };
    guards.push([sql, args[3]]);
    return { rows: args[3] ? [{ revision: 8 }] : [] };
  });
  const put = snapshot => PUT(new Request('http://localhost/api/workspace', {
    method: 'PUT', headers: { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43) },
    body: JSON.stringify({ memberId: '42', revision: 7, snapshot }),
  }));
  const legacy = { files: { 'main.py': 'edit' } };
  const rejected = await put(legacy);
  assert.equal(rejected.status, 409);
  assert.deepEqual((await rejected.json()).snapshot.solutions, archived);
  const upgraded = normalizeWorkspace(legacy);
  assert.deepEqual(upgraded.solutions, {});
  assert.equal((await put(upgraded)).status, 200);
  assert.deepEqual(guards.map(([, explicit]) => explicit), [false, true]);
  assert.match(guards[0][0], /revision = \$3\s+AND \(\$4::boolean OR COALESCE\(snapshot->'solutions'/);
});

test('local quota failure keeps the newest draft for this tab and prevents destructive restores', async t => {
  browser(t);
  const draft = createDraft('42');
  draft.write(3, work('old'));
  localStorage.full = true;
  assert.equal(draft.write(3, work('last')), false);
  assert.deepEqual(readWorkspaceDraft('42').snapshot, work('last'));
  assert.equal(readWorkspaceDraft('43'), null);
  assert.throws(() => rememberVersion('42', work('old'), '복원 직전'), /저장 공간/);
  await assert.rejects(saveGuest(0, work('last')), /Quota/);
  localStorage.full = false;
  assert.equal(draft.write(3, work('last')), true);
  draft.clear();
  assert.equal(readWorkspaceDraft('42'), null);
});

test('problem A to B to A preserves empty input, code and archive through JSON', () => {
  const a = work('A', '');
  const b = { ...work('B', '가', '1001'), solutions: switchSolution(a, '1001').solutions };
  const parsed = parseWorkspaceBackup(JSON.stringify(b), '42').snapshot;
  const back = switchSolution(parsed, '1000');
  assert.deepEqual(back.restored, { 'main.py': 'A', 'input.txt': '' });
  assert.deepEqual(back.solutions['1001'].files, { 'main.py': 'B', 'input.txt': '가' });
  assert.equal(back.solutions['1000'], undefined);
  for (const solutions of [
    { bad: { title: 'test', files: {} } }, { 1000: { title: 'test', files: { '../a.py': '' } } },
    { 1000: { title: 'test', files: { 'style.css': '' } } }, { 1001: { title: 'test', files: {} } },
  ]) assert.equal(normalizeWorkspace({ ...b, solutions }), null);
});

test('cloud retry, conflict, expired session and changed account never bypass the original revision', async t => {
  const snapshot = work('edit');
  const results = [503, 503, 409, 401, 403, 200];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/workspace');
    assert.deepEqual(JSON.parse(options.body), { memberId: '42', revision: 7, snapshot });
    return Response.json({ revision: 8, snapshot: work('remote'), error: 'retry' }, { status: results.shift() });
  });
  const send = () => saveCloud('42', 7, snapshot, new AbortController().signal);
  await assert.rejects(send(), /retry/);
  await assert.rejects(send(), /retry/);
  assert.deepEqual(await send(), { revision: 8, conflict: true, snapshot: work('remote') });
  assert.deepEqual(await send(), { expired: true });
  assert.deepEqual(await send(), { expired: true });
  assert.deepEqual(await send(), { revision: 8 });
});
