import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { GET } from '../app/api/usage/route.js';
import { POST as recordExecution } from '../app/api/usage/execution/route.js';

const origin = 'http://localhost:3000';
const session = { cookie: `ksc-session=${'a'.repeat(43)}` };

function configure(t) {
  const environment = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'test-id',
    SOLVED_AC_CLIENT_SECRET: 'test-secret', SOLVED_AC_REDIRECT_URI: `${origin}/api/auth/solved-ac/callback`,
  };
  for (const [name, value] of Object.entries(environment)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test('daily usage belongs to the signed-in member and reflects a lowered limit', async (t) => {
  configure(t);
  const resetsAt = new Date('2026-11-22T15:00:00.000Z');
  let row = { limit: 50, used: 0, resetsAt };
  t.mock.method(pg.Pool.prototype, 'query', async (sql, args) => {
    if (sql.includes('member_sessions')) return { rows: [{ solved_ac_id: '42' }] };
    assert.match(sql, /Asia\/Seoul/);
    assert.match(sql, /LEFT JOIN member_daily_usage/);
    assert.match(sql, /COALESCE\(u\.chatbot_count \+ u\.recommendation_count \+ u\.evaluation_count \+ u\.counterexample_count, 0\) AS used/);
    assert.doesNotMatch(sql, /remote_count|python_count/);
    assert.deepEqual(args, ['42']);
    return { rows: [row] };
  });

  const url = `${origin}/api/usage?memberId=99`;
  assert.equal((await GET(new Request(url))).status, 401);
  const check = () => GET(new Request(url, { headers: session }));
  const initial = await check();
  assert.equal(initial.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await initial.json(), {
    memberId: '42', limit: 50, used: 0, remaining: 50,
    resetsAt: resetsAt.toISOString(),
  });

  row = { limit: 4, used: 5, resetsAt };
  const lowered = await (await check()).json();
  assert.equal(lowered.limit, 4);
  assert.equal(lowered.used, 5);
  assert.equal(lowered.remaining, 0);
});

test('Python execution uses the session for member counts and aggregates guest counts by day', async t => {
  configure(t);
  const writes = [];
  let storageUnavailable = false;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, args) => {
    if (sql.includes('member_sessions')) return { rows: [{ solved_ac_id: '42' }] };
    if (storageUnavailable) throw new Error('test database unavailable');
    assert.match(sql, /Asia\/Seoul/);
    assert.match(sql, /SET python_count = usage\.python_count \+ 1/);
    assert.doesNotMatch(sql, /remote_count|daily_limit|chatbot_count/);
    writes.push({ sql, args });
    return { rows: [] };
  });
  const request = headers => new Request(`${origin}/api/usage/execution?memberId=99`, { method: 'POST', headers });
  assert.equal((await recordExecution(request({ ...session, origin: 'https://other.example' }))).status, 403);
  assert.equal(writes.length, 0);
  const member = await recordExecution(request({ ...session, origin }));
  assert.equal(member.status, 204);
  assert.equal(member.headers.get('cache-control'), 'no-store');
  assert.match(writes[0].sql, /INSERT INTO member_daily_usage/);
  assert.deepEqual(writes[0].args, ['42']);
  assert.equal((await recordExecution(request({ origin }))).status, 204);
  assert.match(writes[1].sql, /INSERT INTO guest_daily_code_usage/);
  assert.equal(writes[1].args, undefined);
  storageUnavailable = true;
  assert.equal((await recordExecution(request({ origin }))).status, 503);
  assert.equal(writes.length, 2);
});
