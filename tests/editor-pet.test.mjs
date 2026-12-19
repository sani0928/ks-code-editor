import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { defaults, petRank, petStars, petSettings, reaction } from '../lib/editorPet.js';
import { GET, PUT } from '../app/api/editor-pet/route.js';

test('seven tier bands, subdivisions and eligibility', () => {
  for (let i = 1; i <= 30; i++) {
    assert.equal(petRank(i), Math.floor((i - 1) / 5) + 1);
    assert.equal(petStars(i).length, 1 + (i - 1) % 5);
  }
  assert.equal(petRank(0), 0);
  assert.equal(petRank(null), null);
  assert.equal(petRank(32), null);
  assert.equal(petRank(31), 7);
  assert.equal(petStars(31), '');
});

test('skin, unlocked appearance and device switches are independent', () => {
  assert.equal(defaults.mobile, false);
  for (const skin of ['cat', 'dragon']) {
    for (let fixed = 0; fixed <= 7; fixed++) {
      const settings = { ...defaults, fixed, skin };
      assert.deepEqual(petSettings(settings, 7), settings);
      if (fixed) assert.equal(petSettings(settings, fixed - 1), null);
    }
  }
  for (const bad of [{ skin: 'unknown' }, { fixed: -1 }, { fixed: 2.5 }, { motion: 1 }]) {
    assert.equal(petSettings({ ...defaults, ...bad }, 7), null);
  }
});

test('only current verified successes celebrate', () => {
  assert.equal(reaction([]), 'idle');
  assert.equal(reaction([{ status: 'unverified' }]), 'idle');
  assert.equal(reaction([{ status: 'passed' }, { status: 'failed', stale: true }]), 'happy');
  assert.equal(reaction([{ status: 'passed' }, { status: 'error' }]), 'miss');
});

test('015 backfill, promotion, demotion, conflict and account isolation', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  const migrate = async name => db.exec(await readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
  await migrate('001_accounts');
  await db.exec("INSERT INTO members(solved_ac_id,handle,tier) VALUES(1,'first',26)");
  await migrate('015_editor_pet');
  await db.exec("INSERT INTO members(solved_ac_id,handle,tier) VALUES(2,'second',1)");
  await migrate('015_editor_pet');
  Object.assign(process.env, {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
    SOLVED_AC_CLIENT_SECRET: 'test', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback',
  });
  let memberId = '1';
  t.mock.method(pg.Pool.prototype, 'query', (sql, args) => sql.includes('member_sessions')
    ? { rows: [{ solved_ac_id: memberId }] } : db.query(sql, args));
  const request = body => new Request('http://localhost/api/editor-pet', {
    headers: { origin: 'http://localhost', cookie: 'ksc-session=' + 'a'.repeat(43) },
    ...(body && { method: 'PUT', body: JSON.stringify(body) }),
  });
  const put = (fixed, revision = 0) => PUT(request({ memberId: '1', settings: { ...defaults, skin: 'cat', fixed }, revision }));
  const get = async () => (await GET(request())).json();
  assert.equal((await GET(new Request('http://localhost/'))).status, 401);
  assert.equal((await get()).peak, 6);
  assert.equal((await put(7)).status, 400);
  await db.exec('UPDATE members SET tier=7 WHERE solved_ac_id=1');
  assert.equal((await put(6)).status, 200);
  assert.equal((await put(0)).status, 409);
  await db.exec('UPDATE members SET tier=0 WHERE solved_ac_id=1');
  assert.equal((await put(0, 1)).status, 403);
  assert.equal((await get()).peak, 6);
  memberId = '2';
  assert.equal((await get()).peak, 1);
  assert.deepEqual((await get()).settings, defaults);
  assert.equal((await put(1)).status, 403);
  memberId = '1';
  await db.exec('UPDATE members SET tier=31 WHERE solved_ac_id=1');
  assert.equal((await get()).peak, 7);
  assert.equal((await get()).settings.fixed, 6);
  assert.equal((await put(0, 1)).status, 200);
});
