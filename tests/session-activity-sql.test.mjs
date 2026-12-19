import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { createMemberSession, getAuthConfig, getSessionUser } from '../lib/memberAuth.js';
import { GET, POST, DELETE } from '../app/api/auth/session/route.js';
import { GET as members } from '../app/api/admin/members/route.js';
import { getDailyUsage, reserveAiUsage, recordAiTokens } from '../lib/usage.js';
import { recordEvent } from '../lib/monitoringEvents.js';
import { readMonitoring, monitoringPeriod, readPricing } from '../lib/monitoring.js';

test('012 upgrades legacy sessions on real visits and sorts exact and date-only activity across pages',
  { skip: !process.env.PGLITE_MODULE }, async t => {
    const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE));
    const db = new PGlite();
    const origin = 'https://editor.example';
    const previous = process.env;
    process.env = { ...previous, DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test',
      SOLVED_AC_CLIENT_SECRET: 'fixture', SOLVED_AC_REDIRECT_URI: origin + '/api/auth/solved-ac/callback' };
    t.after(async () => { process.env = previous; await db.close(); });
    t.mock.method(pg.Pool.prototype, 'query', (sql, args) => db.query(sql, args));
    const migrations = new URL('../db/', import.meta.url);
    const migrate = async file => db.exec(await readFile(new URL(file, migrations), 'utf8'));
    for (const file of (await readdir(migrations)).sort()) {
      if (/^0(0\d|1[01])_.*\.sql$/.test(file)) await migrate(file);
    }
    const one = async (sql, args) => (await db.query(sql, args)).rows[0];
    const token = 'a'.repeat(43);
    const old = '__Host-ksc-session=' + token;
    const hash = createHash('sha256').update(token).digest('hex');
    const req = (cookie, id = '1', method = 'POST', from = origin) => new Request(origin + '/api/auth/session', {
      method, headers: { cookie, origin: from, 'X-Member-Id': id },
    });
    const tokens = { scope: "profile solves", access_token: "fixture", expires_in: 3600 };
    const login = async (id, cookie = '') => (await createMemberSession(req(cookie), getAuthConfig(),
      { id, handle: 'user' + id }, tokens))[0].split(';')[0];
    await db.exec(`
      INSERT INTO members(solved_ac_id, handle, last_login_at)
        SELECT n, 'user' || n, '2025-01-01' FROM generate_series(1,30) n;
      UPDATE members SET is_admin = true WHERE solved_ac_id = 30;
      INSERT INTO monitoring_visits VALUES ('2025-01-02',2), ('2025-02-02',2), ('2025-01-04',3);`);
    await db.query("INSERT INTO member_sessions VALUES ($1,1,now()+interval '7 days')", [hash]);
    const state = () => one('SELECT * FROM member_sessions JOIN members USING (solved_ac_id) WHERE token_hash=$1', [hash]);
    const before = await state();
    const migration = '012_session_activity.sql';
    await migrate(migration);
    await migrate(migration);
    const read = async cookie => (await GET(req(cookie, '1', 'GET'))).json();
    const resultFor = async (id, expected) => {
      const cookies = await createMemberSession(req(''), getAuthConfig(), { id, handle: 'user' + id }, tokens, true);
      const session = cookies[0].split(';')[0];
      const receipt = cookies[1].split(';')[0];
      const readResult = async value => {
        const request = req(session + '; ' + value, '1', 'GET');
        request.headers.set('X-Editor-Boot', '1');
        const response = await GET(request);
        assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
        return (await response.json()).authEvent;
      };
      assert.equal(await readResult(receipt), expected);
      assert.equal(await readResult(receipt.replace(/sign_up|login/, 'forged')), undefined);
      assert.equal((await read(session)).authEvent, undefined);
      return session;
    };
    const fresh = await resultFor(31, 'sign_up');
    const first = await one('SELECT * FROM members JOIN member_sessions USING (solved_ac_id) WHERE solved_ac_id=31');
    assert.deepEqual(first.last_login_at, first.last_seen_at);
    assert.equal(first.expires_at - first.last_seen_at, 30 * 86400000);
    assert.equal((await read(fresh)).user.id, '31');
    await resultFor(31, 'login');
    await resultFor(30, undefined);
    await db.exec('DELETE FROM members WHERE solved_ac_id=31');
    assert.equal((await read(old)).user, null);
    const denied = await POST(req(old));
    assert.equal((await denied.json()).user, null);
    assert.equal(denied.headers.get("set-cookie"), null);
    await db.exec("INSERT INTO solved_ac_solves_grants(solved_ac_id,access_token,access_expires_at) VALUES(1,'fixture',now()+interval '1 hour')");
    assert.equal((await read(old)).user.expiresAt, before.expires_at.toISOString());
    await getSessionUser(req(old));
    assert.equal((await POST(req(old, '1', 'POST', 'https://other.example'))).status, 403);
    assert.equal((await POST(req(old, ''))).status, 403);
    assert.equal((await (await POST(req(old, '2'))).json()).user, null);
    assert.equal((await state()).last_seen_at, null);
    assert.equal(await one('SELECT * FROM monitoring_visits WHERE solved_ac_id=1'), undefined);

    const visit = await POST(req(old));
    assert.equal(visit.status, 200);
    assert.equal(visit.headers.get('cache-control'), 'no-store');
    assert.equal(visit.headers.get('set-cookie'), old + '; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax; Secure');
    const after = await state();
    assert.equal(after.expires_at - after.last_activity_at, 30 * 86400000);
    assert.deepEqual(after.last_seen_at, after.last_activity_at);
    assert.deepEqual(after.last_login_at, before.last_login_at);
    const second = await login(1);
    const firstLogin = await one('SELECT * FROM members WHERE solved_ac_id=1');
    assert.ok(firstLogin.last_login_at > before.last_login_at);
    assert.deepEqual(firstLogin.last_seen_at, firstLogin.last_login_at);
    assert.equal(Date.parse((await read(second)).user.expiresAt) - firstLogin.last_login_at, 30 * 86400000);
    await Promise.all([POST(req(old)), POST(req(old))]);
    assert.deepEqual((await state()).expires_at, after.expires_at);
    assert.equal((await one('SELECT count(*)::int AS n FROM monitoring_visits WHERE solved_ac_id=1')).n, 1);
    await db.query("UPDATE member_sessions SET last_activity_at=now()-interval '6 minutes' WHERE token_hash=$1", [hash]);
    const renewed = await POST(req(old));
    assert.ok((await state()).expires_at > after.expires_at);
    assert.deepEqual((await state()).last_seen_at, firstLogin.last_seen_at);
    assert.equal((await read(second)).user.expiresAt, new Date(+firstLogin.last_login_at + 30 * 86400000).toISOString());
    assert.equal((await DELETE(req(old, '2', 'DELETE'))).headers.get('set-cookie'), null);
    assert.equal((await DELETE(req(old, '1', 'DELETE'))).status, 204);
    assert.equal((await POST(req(old))).headers.get('set-cookie'), null);
    assert.equal((await read(renewed.headers.get('set-cookie').split(';')[0])).user, null);
    assert.equal(await state(), undefined);
    await db.exec("UPDATE member_sessions SET expires_at=now()-interval '1 second'");
    assert.equal((await POST(req(second))).headers.get('set-cookie'), null);
    assert.equal((await read(second)).user, null);

    const previousLogin = await login(1);
    const admin = await login(30, previousLogin);
    assert.equal((await read(previousLogin)).user, null);
    assert.equal((await read(admin + '; ' + previousLogin)).user.id, '30');
    assert.equal((await POST(req(admin, '1'))).headers.get('set-cookie'), null);
    assert.equal((await POST(req(admin, '30'))).status, 200);
    assert.equal(await one('SELECT * FROM monitoring_visits WHERE solved_ac_id=30'), undefined);
    await db.exec(`
      UPDATE members SET last_seen_at='2025-02-01 16:00+00' WHERE solved_ac_id BETWEEN 4 AND 27;
      UPDATE members SET last_seen_at='2025-02-01 17:00+00' WHERE solved_ac_id=4;`);
    await migrate(migration);
    await db.exec('UPDATE members SET daily_limit=2 WHERE solved_ac_id=4');
    await db.exec("INSERT INTO member_daily_usage(solved_ac_id, usage_date, evaluation_count) VALUES (4,(now() AT TIME ZONE 'Asia/Seoul')::date,1)");
    await migrate('018_counterexample_usage.sql');
    await migrate('018_counterexample_usage.sql');
    const reserved = await reserveAiUsage('4', 'counterexample');
    assert.equal(reserved.allowed, true);
    assert.equal((await reserveAiUsage('4', 'evaluation')).allowed, false);
    assert.equal((await getDailyUsage('4')).remaining, 0);
    await recordAiTokens('4', 'counterexample', reserved.usageDate, 'gpt-6-luna', { input_tokens: 100, output_tokens: 10 });
    await recordEvent({ feature: 'counterexample', model: 'gpt-6-luna', outcome: 'failed', elapsedMs: 55,
      tokens: { input: 100, cached: 0, output: 10 } });
    const report = await readMonitoring(db, monitoringPeriod(1), readPricing('2026-12-19', ''));
    const row = report.ai.find(r => r.feature === 'counterexample');
    assert.equal(row.errors, 1);
    assert.equal(row.avgMs, 55);
    assert.equal(row.estimatedUsd, 15 / 1e6);
    const page = async (direction, n) => {
      const response = await members(new Request(origin + '/api/admin/members?sort=lastSeen&role=member&direction='
        + direction + '&page=' + n, { headers: { cookie: admin } }));
      assert.equal(response.status, 200);
      return (await response.json()).members;
    };
    for (const direction of ['asc', 'desc']) {
      const all = [...await page(direction, 1), ...await page(direction, 2)];
      const ties = Array.from({ length: 23 }, (_, i) => 27 - i);
      assert.deepEqual(all.map(row => +row.id), direction === 'asc'
        ? [3, ...ties, 4, 2, 1, 29, 28] : [1, 4, ...ties, 2, 3, 29, 28]);
      const find = id => all.find(row => +row.id === id);
      assert.equal(find(4).aiRequests.counterexample, '1');
      assert.equal(find(4).aiRequests.evaluation, '1');
      assert.equal(find(4).requestTotal, '2');
      assert.equal(find(4).tokenTotal, '110');
      assert.equal(find(2).lastSeenDate, '2025-02-02');
      assert.equal(find(2).lastSeenAt, null);
      assert.equal(find(4).lastSeenDate, '2025-02-02');
      assert.equal(find(28).lastSeenDate, null);
    }
  });
