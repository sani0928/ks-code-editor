import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { GET } from '../app/api/admin/members/route.js';

test('admin usage queries the selected period and sorts matching members before pagination', async t => {
  const origin = 'http://localhost:3000';
  const env = {
    DATABASE_URL: 'postgres://localhost/fixture',
    OPENAI_CHAT_MODEL: ' fixture-chat ',
    SOLVED_AC_CLIENT_ID: 'fixture', SOLVED_AC_CLIENT_SECRET: 'fixture',
    SOLVED_AC_REDIRECT_URI: `${origin}/api/auth/solved-ac/callback`,
  };
  for (const [name, value] of Object.entries(env)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  let isAdmin = false;
  const queries = [];
  const report = {
    startDate: '2026-11-17', endDate: '2026-11-23', memberCount: 90, matches: 28,
    aiRequests: { chatbot: '9', recommendation: '5', evaluation: '3' }, aiTokens: { chatbot: '100' },
    members: [{ id: '12', requestTotal: '3', tokenTotal: '90', executionTotal: '9' }],
    models: [], remoteTotal: '7', executionTotal: '12',
  };
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('FROM member_sessions')) return { rows: [{ is_admin: isAdmin }] };
    queries.push({ sql, values });
    return { rows: [report] };
  });
  const request = (query, authenticated = true) => new Request(`${origin}/api/admin/members?${query}`, {
    headers: authenticated ? { cookie: 'ksc-session=' + 'a'.repeat(43) } : {},
  });
  assert.equal((await GET(request('', false))).status, 401);
  assert.equal((await GET(request(''))).status, 403);
  isAdmin = true;
  for (const query of ['period=year', 'sort=token_total', 'direction=sideways', 'role=owner', 'activity=yes', 'page=0']) {
    assert.equal((await GET(request(query))).status, 400);
  }
  assert.equal(queries.length, 0);

  const response = await GET(request('period=week&sort=tokens&direction=asc&role=member&activity=active&search= abc &page=2'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...report, period: 'week', page: 2, pageSize: 25, chatModel: 'fixture-chat' });
  assert.deepEqual(queries[0].values, [7, 'abc', 'member', 'active', 25, 25]);
  assert.match(queries[0].sql, /Asia\/Seoul/);
  assert.match(queries[0].sql, /is_admin = \(\$3 = 'admin'\)/);
  assert.match(queries[0].sql, /\(request_total > 0 OR token_total > 0 OR execution_total > 0\) = \(\$4 = 'active'\)/);
  assert.match(queries[0].sql, /SUM\(remote_count::bigint \+ python_count\) AS execution/);
  assert.match(queries[0].sql, /SUM\(python_count\) FROM guest_daily_code_usage WHERE usage_date BETWEEN/);
  assert.match(queries[0].sql, /FROM matches ORDER BY token_total asc NULLS LAST, solved_ac_id DESC LIMIT \$5 OFFSET \$6/);

  for (const [period, days] of [['today', 1], ['month', 30], ['all', null]]) {
    assert.equal((await GET(request(`period=${period}`))).status, 200);
    assert.equal(queries.at(-1).values[0], days);
    assert.match(queries.at(-1).sql, /ORDER BY seen_date desc NULLS LAST, last_seen_at desc NULLS LAST/);
    assert.match(queries.at(-1).sql, /FROM member_daily_counterexample_token_usage/);
  }
  assert.equal((await GET(request('sort=execution'))).status, 200);
  assert.match(queries.at(-1).sql, /FROM matches ORDER BY execution_total desc NULLS LAST/);
});
