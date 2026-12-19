import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { GET, PUT } from '../app/api/workspace/route.js';
import {
  createDraft, describeChanges, listVersions, readGuest, readWorkspaceDraft,
  pendingWorkspace, prepareRestore, preserveConflict, readEmergencyBackup, rememberConfirmed, rememberVersion,
  resumeWorkspace, saveCloud, saveEmergencyBackup, saveGuest,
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
  const saved = await saveGuest(0, first);
  assert.equal(saved.revision, 1);
  assert.ok(Number.isSafeInteger(saved.time));
  const conflict = await saveGuest(0, second);
  assert.deepEqual(conflict, { revision: 1, snapshot: first, conflict: true, time: saved.time });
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

function workspaceApi(t, query, identity = { id: '42' }) {
  const auth = { DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
    SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback' };
  for (const [key, value] of Object.entries(auth)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  t.mock.method(pg.Pool.prototype, 'query', async (sql, args) => {
    if (sql.includes('member_sessions')) return { rows: [{ solved_ac_id: identity.id }] };
    return query(sql, args);
  });
  const request = options => new Request('http://localhost/api/workspace', {
    ...options, headers: { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43) },
  });
  t.mock.method(globalThis, 'fetch', async (_, options) => PUT(request(options)));
  return {
    get: async () => (await GET(request())).json(),
    put: (snapshot, revision = 7, restoreProof) => PUT(request({
      method: 'PUT', body: JSON.stringify({ memberId: identity.id, revision, snapshot, restoreProof }),
    })),
  };
}

test('cloud and guest reads drop obsolete previews and preserve edited problem, code and input', async t => {
  browser(t);
  const snapshot = work('keep', '42');
  snapshot.files['owner.html'] = 'obsolete';
  snapshot.files['1000.html'] = 'edited preview';
  snapshot.groups = [{ tabs: ['profile.html', 'main.py', 'owner.html', '1000.html'], activeTab: 'owner.html' }];
  snapshot.currentFile = 'owner.html';
  const stored = { revision: 7, snapshot };
  const { get } = workspaceApi(t, () => ({ rows: [stored] }));
  localStorage.setItem('kscode_workspace:guest:saved', JSON.stringify(stored));
  for (const version of [await get(), readGuest()]) {
    assert.deepEqual(version.snapshot.groups[0].tabs, ['main.py', '1000.html']);
    assert.equal(version.snapshot.currentFile, 'main.py');
    assert.equal(version.snapshot.problem.previewHtml, 'edited preview');
    assert.equal(version.snapshot.files['input.txt'], '42');
    assert.equal(version.snapshot.files['main.py'], 'keep');
    assert.doesNotMatch(JSON.stringify(version), /owner\.html|obsolete|profile\.html/);
  }
});

test('a legacy PUT cannot erase solutions at the current revision, an explicit empty archive can', async t => {
  const archived = { 1000: { title: 'A', files: { 'main.py': 'original' } } };
  const guards = [];
  const { put } = workspaceApi(t, (sql, args) => {
    if (sql.includes('SELECT snapshot')) return { rows: [{ revision: 7, snapshot: { files: {}, solutions: archived } }] };
    guards.push([sql, args[3]]);
    return { rows: args[3] ? [{ revision: 8 }] : [] };
  });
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

test('a pre-batch writer with the latest revision cannot erase tests, but an explicit clear can', async t => {
  browser(t);
  const testCases = { 1000: [{ id: 'keep', source: 'user', input: '1 2', expected: '3', verified: true }] };
  const server = { revision: 7, snapshot: { ...work('server'), testCases } };
  const { put } = workspaceApi(t, (sql, args) => {
    if (sql.includes('SELECT snapshot')) return { rows: [server] };
    if (sql.includes("snapshot->'testCases'") && !args[4]) return { rows: [] };
    return { rows: [{ revision: 8 }] };
  });
  const legacy = { files: { 'main.py': 'old tab edit' }, solutions: {} };
  const response = await put(legacy);
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).snapshot.testCases, testCases);
  createDraft('42').write(7, legacy, true);
  assert.deepEqual(resumeWorkspace('42', server).conflict, server);
  assert.equal(resumeWorkspace('42').revision, 0);
  const cleared = normalizeWorkspace({ ...legacy, testCases: {} });
  assert.deepEqual(cleared.testCases, {});
  assert.equal((await put(cleared)).status, 200);
});

test('reopening a refused legacy draft, including offline, protects the archive until a choice', async t => {
  browser(t);
  const server = { revision: 7, snapshot: normalizeWorkspace({
    files: { 'main.py': 'server' }, solutions: { 1000: { title: 'A', files: { 'main.py': 'KEEP' } } },
  }) };
  const { get, put } = workspaceApi(t, (sql, args) => {
    if (sql.includes('SELECT snapshot')) return { rows: [server] };
    if (args[3] && args[2] === server.revision) {
      server.snapshot = JSON.parse(args[1]);
      return { rows: [{ revision: ++server.revision }] };
    }
    return { rows: [] };
  });
  const legacy = { files: { 'main.py': 'legacy edit' } };
  assert.equal((await put(legacy)).status, 409);
  localStorage.setItem('kscode_workspace_draft:42', JSON.stringify({ memberId: '42', snapshot: legacy, revision: 7 }));
  assert.deepEqual(resumeWorkspace('42', await get()).conflict.snapshot, server.snapshot);

  // A failed GET opens only the cached draft. Repeat this before reconnecting.
  for (let reload = 0; reload < 2; reload++) {
    const cached = readWorkspaceDraft('42');
    assert.equal(cached.missingSolutions, true);
    const payload = pendingWorkspace(cached.revision, prepareRestore(cached.snapshot, '42'), cached.missingSolutions);
    assert.ok(!Object.hasOwn(payload.snapshot, 'solutions'));
    createDraft('42', cached.source).write(payload.revision, payload.snapshot, true);
  }
  const latest = readWorkspaceDraft('42');
  const pending = pendingWorkspace(latest.revision, latest.snapshot, latest.missingSolutions);
  const result = await saveCloud('42', pending.revision, pending.snapshot, new AbortController().signal);
  assert.equal(result.conflict, true);
  assert.equal(server.revision, 7);
  assert.equal(server.snapshot.solutions[1000].files['main.py'], 'KEEP');
  const reopened = resumeWorkspace('42', await get());
  assert.deepEqual(reopened.conflict.snapshot, server.snapshot);
  assert.equal(reopened.snapshot.files['main.py'], 'legacy edit');
  preserveConflict('42', createDraft('42', reopened.source), 7, reopened.snapshot, reopened.conflict, true);
  assert.equal((await put(reopened.snapshot)).status, 200);
  assert.deepEqual(server.snapshot.solutions, {});
  const versions = listVersions('42');
  assert.ok(versions.some(v => v.snapshot.solutions[1000]?.files['main.py'] === 'KEEP'));
  assert.ok(versions.some(v => v.snapshot.files['main.py'] === 'legacy edit'));
});

test('offline archive edits survive a legacy recovery without authorizing a replacement', t => {
  browser(t);
  const snapshot = { ...work('changed'), solutions: { 1001: { title: 'new', files: { 'a.py': 'local' } } } };
  const pending = pendingWorkspace(7, snapshot, true);
  assert.equal(pending.revision, 0);
  createDraft('42').write(pending.revision, pending.snapshot);
  const restored = resumeWorkspace('42', { revision: 7, snapshot: work('server') });
  assert.equal(restored.snapshot.solutions[1001].files['a.py'], 'local');
  assert.equal(restored.conflict.revision, 7);
  assert.deepEqual(pendingWorkspace(7, work('clear'), false).snapshot.solutions, {});
});

test('existing 200-file rows remain editable, new or expanded oversized workspaces are rejected', async t => {
  const files = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + '.py', String(i)]));
  const server = { revision: 7, snapshot: { files } };
  const { get, put } = workspaceApi(t, (sql, args) => {
    if (sql.includes('SELECT snapshot')) return { rows: [server] };
    server.snapshot = JSON.parse(args[1]);
    return { rows: [{ revision: ++server.revision }] };
  });
  assert.equal((await put({ files }, 0)).status, 400);
  assert.equal((await put({ files }, 6)).status, 409);
  const loaded = normalizeWorkspace((await get()).snapshot);
  assert.equal(loaded.groups[0].activeTab, '0.py');
  const withArchive = { ...loaded, solutions: { 1000: { title: 'A', files: { 'new.py': 'original' } } } };
  assert.throws(() => switchSolution(withArchive, '1000'), /200개/);
  assert.equal(withArchive.solutions[1000].files['new.py'], 'original');
  const opened = prepareRestore(loaded, '42', loaded);
  assert.deepEqual(opened.files, files);
  opened.files['1.py'] = 'edited';
  assert.equal((await put(opened)).status, 200);
  assert.deepEqual((await get()).snapshot.files, { ...files, '1.py': 'edited' });
  const replacement = { ...files, 'new.py': 'new' };
  delete replacement['1.py'];
  assert.equal((await put({ files: replacement }, 8)).status, 400);
  assert.equal((await put({ files, solutions: { 1000: { title: 'A', files: { 'new.py': 'new' } } } }, 8)).status, 400);
  assert.equal(server.revision, 8);
  const defaults = prepareRestore({ files: {} }, '42').files;
  const full = { ...defaults, ...Object.fromEntries(Object.entries(files).slice(Object.keys(defaults).length)) };
  assert.equal((await put({ files: full }, 8)).status, 200);
});

test('only an account’s exact verified legacy history can restore 200 files after a smaller replacement', async t => {
  browser(t);
  const identity = { id: '42' };
  const files = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + '.py', String(i)]));
  const server = { revision: 5, snapshot: { files } };
  const { get, put } = workspaceApi(t, (sql, args) => {
    if (sql.includes('SELECT snapshot')) return { rows: [server] };
    if (args[2] !== server.revision) return { rows: [] };
    server.snapshot = JSON.parse(args[1]);
    return { rows: [{ revision: ++server.revision }] };
  }, identity);
  const old = await get();
  old.snapshot = normalizeWorkspace(old.snapshot);
  assert.ok(old.restoreProof);
  assert.throws(() => rememberConfirmed('42', { snapshot: old.snapshot }, '복원 직전'), /교체를 중단/);
  rememberVersion('42', old.snapshot, '자동 저장');
  rememberConfirmed('42', old, '복원 직전');
  const small = prepareRestore({ files: { 'new.py': 'small' } }, '42');
  const signal = new AbortController().signal;
  const conflict = await saveCloud('42', 0, small, signal);
  assert.equal(conflict.restoreProof, old.restoreProof);
  preserveConflict('42', createDraft('42'), 0, small, conflict);
  await saveCloud('42', 5, small, signal);
  const versions = listVersions('42');
  assert.equal(versions.length, 2);
  const { snapshot, restoreProof } = versions.find(v => v.reason === '복원 직전');
  assert.deepEqual(snapshot.files, files);
  assert.equal(restoreProof, old.restoreProof);
  assert.ok(!JSON.stringify(snapshot).includes(restoreProof));
  assert.equal((await put(snapshot, 0, restoreProof)).status, 400);
  assert.equal((await put(snapshot, 6)).status, 400);
  assert.equal((await put(snapshot, 6, 'x'.repeat(43))).status, 400);
  assert.equal((await put({ ...snapshot, files: { ...files, '0.py': 'changed' } }, 6, restoreProof)).status, 400);
  assert.equal((await put(snapshot, 5, restoreProof)).status, 409);
  identity.id = '43';
  assert.equal((await put(snapshot, 6, restoreProof)).status, 400);
  identity.id = '42';
  assert.deepEqual(server.snapshot, small);
  const result = await saveCloud('42', 6, snapshot, signal, restoreProof);
  assert.equal(result.revision, 7);
  assert.equal(result.restoreProof, restoreProof);
  assert.deepEqual((await get()).snapshot.files, files);
  const edited = { ...snapshot, files: { ...files, '1.py': 'saved again' } };
  const final = await saveCloud('42', 7, edited, signal);
  assert.equal(final.revision, 8);
  assert.notEqual(final.restoreProof, restoreProof);
  assert.deepEqual((await get()).snapshot.files, edited.files);
});

test('new saves and imports count defaults and archived names at 199, 200 and 201 files', async t => {
  const { put } = workspaceApi(t, () => ({ rows: [{ revision: 1 }] }));
  const defaults = prepareRestore({ files: {} }, '42').files;
  for (const count of [199, 200, 201]) {
    const other = Array.from({ length: count - Object.keys(defaults).length }, (_, i) => [i + '.py', '']);
    const files = { ...defaults, ...Object.fromEntries(other) };
    if (count <= 200) assert.deepEqual(prepareRestore({ files }, '42').files, files);
    else assert.throws(() => prepareRestore({ files }, '42'), /200개/);
    assert.equal((await put({ files }, 0)).status, count <= 200 ? 200 : 400);
    const archived = { files, solutions: { 1000: { title: 'A', files: { 'extra.py': 'A' } } } };
    assert.equal((await put(archived, 0)).status, count < 200 ? 200 : 400);
  }
});

test('an emergency export never supersedes a valid draft or crosses accounts', t => {
  browser(t);
  const current = work('original');
  createDraft('42').write(5, current);
  const backup = { files: { '1.py': 'new edit' }, problem: { problemId: 'bad' } };
  saveEmergencyBackup('42', backup);
  assert.deepEqual(readEmergencyBackup('42'), backup);
  assert.equal(readEmergencyBackup('43'), null);
  assert.equal(readEmergencyBackup(null), null);
  assert.deepEqual(readWorkspaceDraft('42').snapshot, current);
});

test('session fallback retires only its persistent predecessor after repeated quota-bound reloads', t => {
  browser(t);
  const first = createDraft('42');
  first.write(5, work('code', '1'));
  localStorage.full = true;
  first.write(5, work('code', '2'));
  for (const [before, after] of [['2', '3'], ['3', '4']]) {
    const recovered = readWorkspaceDraft('42');
    assert.equal(recovered.snapshot.files['input.txt'], before);
    assert.ok(recovered.source);
    createDraft('42', recovered.source).write(5, work('code', after), true);
  }
  const saved = { revision: 6, snapshot: work('code', '4') };
  assert.deepEqual(resumeWorkspace('42', saved), saved);
  localStorage.full = false;
  assert.equal(readWorkspaceDraft('42'), null);
  assert.deepEqual(resumeWorkspace('42', saved), saved);
});

test('a duplicated tab editing the fallback predecessor keeps its own newer work', t => {
  browser(t);
  const original = createDraft('42');
  original.write(5, work('shared'));
  const originalSession = new Map(sessionStorage);
  localStorage.full = true;
  const copy = createDraft('42', readWorkspaceDraft('42').source);
  copy.write(5, work('copy'));
  const copySession = new Map(sessionStorage);
  localStorage.full = false;
  sessionStorage.clear();
  for (const [key, value] of originalSession) sessionStorage.setItem(key, value);
  original.write(5, work('new original'));
  for (const [key, value] of copySession) sessionStorage.setItem(key, value);
  const recovered = readWorkspaceDraft('42');
  assert.deepEqual(recovered.snapshot, work('copy'));
  assert.equal(recovered.source, undefined);
  localStorage.full = true;
  createDraft('42', recovered.source).write(5, work('copy updated'));
  const retry = readWorkspaceDraft('42');
  assert.deepEqual(retry.snapshot, work('copy updated'));
  assert.equal(retry.source, undefined);
  createDraft('42', retry.source).clear();
  assert.deepEqual(readWorkspaceDraft('42').snapshot, work('new original'));
});

test('quota fallback before upgrading a legacy writer retains its exact source until confirmed', t => {
  browser(t);
  const key = 'kscode_workspace_draft:42';
  localStorage.setItem(key, JSON.stringify({ revision: 1, snapshot: { files: { 'main.py': 'original' } } }));
  localStorage.full = true;
  for (const code of ['next', 'last']) {
    const old = readWorkspaceDraft('42');
    assert.equal(old.source.key, key);
    const current = pendingWorkspace(1, work(code), old.missingSolutions);
    createDraft('42', old.source).write(1, current.snapshot);
  }
  const fallback = readWorkspaceDraft('42');
  assert.equal(fallback.missingSolutions, true);
  assert.deepEqual(fallback.snapshot, work('last'));
  assert.equal(fallback.source.key, key);
  createDraft('42', fallback.source).clear();
  assert.equal(readWorkspaceDraft('42'), null);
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
