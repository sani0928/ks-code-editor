import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { GET, PUT, DELETE } from '../app/api/member-sync/route.js';
import { GET as versions, POST as archive } from '../app/api/workspace/versions/route.js';

test('member sync is private, revision checked and scoped by account and kind', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of ['001_accounts', '002_workspace_usage', '004_solved_ac_solves_grants', '013_member_sync', '013_member_sync',
    '014_workspace_versions', '014_workspace_versions', '017_counterexamples', '017_counterexamples']) {
    await db.exec(await readFile(new URL('../db/' + file + '.sql', import.meta.url), 'utf8'));
  }
  await db.exec("INSERT INTO members(solved_ac_id,handle) VALUES(1,'one'),(2,'two')");
  Object.assign(process.env, { DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
    SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback' });
  let memberId = '1';
  t.mock.method(pg.Pool.prototype, 'query', (sql, args) => sql.includes('member_sessions')
    ? { rows: [{ solved_ac_id: memberId }] } : db.query(sql, args));
  const headers = { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43) };
  const url = kind => 'http://localhost/api/member-sync?memberId=' + memberId + '&kind=' + kind;
  const get = async kind => (await GET(new Request(url(kind), { headers }))).json();
  const put = (kind, value, revision = 0) => PUT(new Request(url(kind), { method: 'PUT', headers,
    body: JSON.stringify({ revision, value }) }));
  assert.equal((await GET(new Request(url('preferences')))).status, 401);
  assert.equal((await GET(new Request(url('preferences').replace('Id=1','Id=2'), { headers }))).status, 403);
  assert.equal((await PUT(new Request(url('preferences'), { method: 'PUT' }))).status, 403);
  const value = { enabled: true, snippetsEnabled: false, vim: false, language: 'C++' };
  assert.equal((await put('preferences', { ...value, language: 'invalid' })).status, 400);
  assert.equal((await put('presets', { snippets: [{}], templates: [] })).status, 400);
  assert.equal((await put('presets', { snippets: [], templates: [] })).status, 200);
  assert.equal((await put('preferences', value)).status, 200);
  assert.deepEqual((await get('preferences')).value, value);
  const both = await Promise.all([true, false].map(vim => put('preferences', { ...value, vim }, 1)));
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  assert.equal((await put('preferences', value)).status, 409);
  const shared = [{ problemId: '1000', id: 'ai:' + crypto.randomUUID(), codeKey: 'b'.repeat(64), at: 100,
    origin: 'search', input: '2 3', reason: '테스트', expected: '5', actual: '4' }];
  assert.equal((await put('counterexamples', shared)).status, 200);
  assert.deepEqual((await get('counterexamples')).value, shared);
  assert.equal((await put('counterexamples', shared)).status, 409);
  assert.equal((await put('counterexamples', [{ ...shared[0], verified: true }], 1)).status, 400);
  const exam = { id: 'mock', started: 10, deadline: 60010, ended: null, index: 0, language: 'python', template: '',
    answers: [{ id: '1000', title: '덧셈', input: '1 2', code: 'print(3)', flagged: true }] };
  assert.equal((await put('exams', [exam, exam])).status, 400);
  assert.equal((await put('exams', [exam])).status, 200);
  assert.deepEqual((await get('exams')).value, [exam]);
  assert.equal((await get('recommendations')).disabled, true);
  await db.exec("INSERT INTO solved_ac_solves_grants(solved_ac_id,access_token,access_expires_at) VALUES (1,'fixture',now()+interval '1 day')");
  assert.equal((await put('recommendations', [])).status, 200);
  await db.exec("DELETE FROM solved_ac_solves_grants WHERE solved_ac_id=1");
  assert.equal((await db.query("SELECT revision FROM member_sync_documents WHERE kind='recommendations'")).rows[0].revision, 2);
  assert.equal((await put('hints', [])).status, 200);
  assert.equal((await DELETE(new Request(url('chats'), { method: 'DELETE', headers }))).status, 200);
  assert.equal((await get('hints')).value, null);
  assert.equal((await put('hints', [], 1)).status, 409);
  memberId = '2';
  assert.equal((await get('counterexamples')).value, null);
  assert.equal((await get('exams')).value, null);
  assert.equal((await get('preferences')).revision, 0);
  assert.equal((await get('presets')).value, null);
  const path = 'http://localhost/api/workspace/versions?memberId=';
  const load = async (user, suffix = '') => versions(new Request(path + user + suffix, { headers }));
  const list = async () => (await (await load(memberId)).json()).versions;
  const work = (n, code = 'pass') => JSON.stringify({ files: { 'main.py': code },
    problem: { problemId: String(n), title: '문제', filename: n + '.html', previewHtml: '예제' } });
  await db.query('INSERT INTO member_workspaces(solved_ac_id, snapshot) VALUES (2,$1)', [work(1000)]);
  const update = snapshot => db.query('UPDATE member_workspaces SET snapshot=$1 WHERE solved_ac_id=2', [snapshot]);
  await update(work(1000, 'print(1)'));
  await update(work(1000, 'print(2)'));
  assert.equal((await list()).length, 1);
  for (let n = 1001; n <= 1021; n++) await update(work(n));
  const records = await list();
  assert.equal(records.length, 20);
  assert.equal(records[0].problem, '1020');
  assert.equal(records[0].snapshot, undefined);
  const suffix = '&id=' + records[0].key;
  const prior = await (await load(2, suffix)).json();
  assert.equal(prior.snapshot.files['main.py'], 'pass');
  const post = () => archive(new Request(path + '2', { method: 'POST', headers,
    body: JSON.stringify({ snapshot: JSON.parse(work(1300)) }) }));
  assert.equal((await post()).status, 200);
  assert.equal((await post()).status, 200);
  assert.equal((await list())[1].problem, '1020');
  memberId = '1';
  assert.equal((await load(2)).status, 403);
  assert.equal((await load(1, suffix)).status, 404);
  assert.equal((await list()).length, 0);
});
