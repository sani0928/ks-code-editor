import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { GET, PUT, DELETE } from '../app/api/member-sync/route.js';

test('member sync is private, revision checked and scoped by account and kind', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of ['001_accounts', '004_solved_ac_solves_grants', '013_member_sync', '013_member_sync']) {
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
  assert.equal((await get('exams')).value, null);
  assert.equal((await get('preferences')).revision, 0);
  assert.equal((await get('presets')).value, null);
});
