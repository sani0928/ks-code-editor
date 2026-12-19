import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { defaults, petRank, petStars, petSettings, reaction } from '../lib/editorPet.js';
import { syncStudy, syncWeekly, getGrowth, pat } from '../lib/petRewards.js';
import { GET, PUT, POST } from '../app/api/editor-pet/route.js';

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
  await migrate('009_learning');
  await migrate('010_learning_goals');
  await migrate('016_pet_growth');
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
  const act = async action => (await POST(request({ memberId, action }))).json();
  assert.equal((await act('sync')).promotion, null);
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
  assert.deepEqual((await get()).settings, { ...defaults, name: '', names: { dragon: '', cat: '' }, accessory: 'none' });
  assert.equal((await put(1)).status, 403);
  memberId = '1';
  await db.exec('UPDATE members SET tier=31 WHERE solved_ac_id=1');
  assert.equal((await get()).peak, 7);
  assert.equal((await get()).settings.fixed, 6);
  assert.equal((await put(0, 1)).status, 200);
  const promotions = await Promise.all([act('sync'), act('sync')]);
  assert.deepEqual(promotions.map(item => item.promotion).filter(Boolean), [7]);
  await db.exec('UPDATE members SET tier=2 WHERE solved_ac_id=1; UPDATE members SET tier=31 WHERE solved_ac_id=1');
  assert.equal((await act('sync')).promotion, null);
  const customize = accessory => PUT(request({ memberId, revision: 2, settings: { ...defaults, name: '별이', accessory } }));
  assert.equal((await customize('star')).status, 400);
  await Promise.all([act('pat'), act('pat')]);
  assert.equal((await get()).growth.bond, 1);
  assert.equal((await customize('sprout')).status, 200);
  assert.equal((await get()).settings.name, '별이');
  const changeSkin = (revision, settings) => PUT(request({ memberId, revision, settings: { ...defaults, ...settings } }));
  assert.equal((await changeSkin(3, { skin: 'cat', name: '나비' })).status, 200);
  assert.deepEqual((await get()).settings.names, { dragon: '별이', cat: '나비' });
  assert.equal((await changeSkin(4, { name: '별이', names: { cat: 'a'.repeat(13) } })).status, 400);
  assert.equal((await changeSkin(4, { name: '', names: { cat: '나비' } })).status, 200);
  assert.deepEqual((await get()).settings.names, { dragon: '', cat: '나비' });
  assert.equal((await changeSkin(4, { name: '충돌' })).status, 409);
  memberId = '2';
  assert.equal((await get()).growth.bond, 0);
  assert.equal((await get()).settings.name, '');
});

test('016 replays delayed days, Monday boundaries, historical targets and duplicate syncs', { skip: !process.env.PGLITE_MODULE }, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
  const db = new PGlite();
  t.after(() => db.close());
  for (const name of ['001_accounts','009_learning','010_learning_goals','015_editor_pet','016_pet_growth','016_pet_growth']) {
    await db.exec(await readFile(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
  }
  await db.exec("INSERT INTO members(solved_ac_id,handle,tier) VALUES(1,'one',6)");
  await db.exec("UPDATE members SET pet_started='2026-12-28' WHERE solved_ac_id=1");
  const now = Date.parse('2027-01-04T00:10:00+09:00');
  const activity = (id, at) => db.query('INSERT INTO learning_activities VALUES(1,$1,$2)',
    [id, { at, kind: 'test', outcome: 'passed' }]);
  await activity('a','2027-01-02T12:00:00Z');
  await activity('b','2027-01-03T15:00:00Z');
  await activity('c','2027-01-03T15:01:00Z');
  await activity('future','2027-01-05T11:00:00Z');
  await syncStudy(db, 1, now);
  assert.equal((await getGrowth(db, 1)).xp, 20);
  await activity('late','2027-01-03T14:59:59Z');
  await Promise.all([syncStudy(db, 1, now), syncStudy(db, 1, now)]);
  await pat(db, 1, now);
  await pat(db, 1, now - 11 * 60000);
  const study = await getGrowth(db, 1);
  assert.equal(study.xp, 35);
  assert.equal(study.bond, 10);
  assert.equal(study.recent.some(row => row.kind === 'weekly'), false);
  await db.exec("INSERT INTO pet_goal_history VALUES(1,'2026-12-28',2),(1,'2027-01-04',1)");
  const external = { coverage: { status: 'partial', from: '2026-12-28', to: '2027-01-04' },
    solves: [{ problemId: 1, at: '2027-01-03T14:59:59Z' }, { problemId: 2, at: '2027-01-03T15:00:00Z' }] };
  external.solves.push(external.solves[0]);
  await syncWeekly(db, 1, external, now);
  assert.equal((await getGrowth(db, 1)).xp, 65);
  external.solves.push({ problemId: 3, at: '2027-01-02T10:00:00Z' });
  await syncWeekly(db, 1, external, now);
  await syncWeekly(db, 1, external, now);
  const total = await getGrowth(db, 1);
  assert.equal(total.xp, 95);
  assert.equal(total.level, 2);
  assert.equal(total.bond, 20);
  assert.deepEqual(total.owned, ['none','sprout','heart']);
});
