import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { GET as start } from '../app/api/auth/solved-ac/route.js';
import { GET as callback } from '../app/api/auth/solved-ac/callback/route.js';
import { DELETE as logout, GET as session } from '../app/api/auth/session/route.js';
import { GET as profile } from '../app/api/crawl-userprofile/route.js';
import { isSameOrigin } from '../lib/memberAuth.js';

test('each production editor accepts only its own origin and starts OAuth on the callback host', async t => {
  const home = 'https://ks-code-editor.com';
  const www = 'https://www.ks-code-editor.com';
  const path = '/api/auth/solved-ac';
  const previous = process.env;
  process.env = { ...previous, NODE_ENV: 'production', RAILWAY_ENVIRONMENT_NAME: 'production', VERCEL_ENV: '',
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture',
    SOLVED_AC_CLIENT_SECRET: 'fixture', SOLVED_AC_REDIRECT_URI: home + path + '/callback' };
  t.after(() => { process.env = previous; });
  const check = (target, origin) => isSameOrigin(new Request('http://localhost:8080/api/code-evaluation',
    { headers: { host: new URL(target).host, origin } }));
  for (const target of [home, www]) {
    assert.ok(check(target, target));
    assert.ok(!check(target, target === home ? www : home));
    assert.ok(!check(target, 'null'));
    assert.ok(!check(target, 'http://www.ks-code-editor.com'));
  }
  assert.ok(!check('https://preview.ks-code-editor.com', home));
  for (const purpose of ['', 'recommendation', 'profile', 'solves']) {
    const query = purpose ? '?purpose=' + purpose : '';
    const redirect = await start(new Request(www + path + query + (query ? '&' : '?') + 'returnTo=other'));
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('location'), home + path + (purpose === 'profile' ? '' : query));
    assert.equal(redirect.headers.get('set-cookie'), null);
    if (purpose === 'solves') continue;
    const begin = await start(new Request(redirect.headers.get('location')));
    assert.match(begin.headers.get('set-cookie'), /^__Host-ksc-oauth=/);
    const auth = new URL(begin.headers.get('location'));
    assert.equal(auth.origin, 'https://solved.ac');
    assert.equal(auth.searchParams.get('redirect_uri'), home + path + '/callback');
  }
  process.env.RAILWAY_ENVIRONMENT_NAME = 'develop';
  assert.ok(!check(www, www));
});

test('solved.ac login validates PKCE, binds the profile to the member, and revokes the editor session on logout', async (t) => {
  const origin = 'https://editor.example';
  const redirectUri = `${origin}/api/auth/solved-ac/callback`;
  const environment = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture-id',
    SOLVED_AC_CLIENT_SECRET: 'fixture-secret', SOLVED_AC_REDIRECT_URI: redirectUri,
  };
  for (const [name, value] of Object.entries(environment)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  const redirect = await start();
  assert.equal(redirect.status, 302);
  const authorize = new URL(redirect.headers.get('location'));
  assert.equal(authorize.origin + authorize.pathname, 'https://solved.ac/oauth/authorize');
  assert.equal(authorize.searchParams.get('client_id'), 'fixture-id');
  assert.equal(authorize.searchParams.get('redirect_uri'), redirectUri);
  assert.equal(authorize.searchParams.get('scope'), 'profile solves offline.access');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorize.searchParams.get('client_secret'), null);
  assert.match(redirect.headers.get('set-cookie'), /^__Host-ksc-oauth=.*Path=\/; HttpOnly; SameSite=Lax; Secure$/);
  const flowCookie = redirect.headers.get('set-cookie').split(';')[0];
  const state = authorize.searchParams.get('state');
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url);
    assert.equal(options.headers['x-client-id'], 'fixture-id');
    assert.equal(options.headers['x-client-secret'], 'fixture-secret');
    if (url === 'https://solved.ac/api/v4/oauth/token') {
      assert.equal(options.method, 'POST');
      assert.equal(options.body.get('code'), 'fixture-code');
      assert.equal(options.body.get('redirect_uri'), redirectUri);
      assert.equal(options.body.get('grant_type'), 'authorization_code');
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), authorize.searchParams.get('code_challenge'));
      return Response.json({ access_token: 'fixture-access-token', scope: 'profile solves', expires_in: 3600 });
    }
    if (url === 'https://solved.ac/api/v4/me') {
      assert.equal(options.headers.Authorization, 'Bearer fixture-access-token');
      return Response.json({ id: 5, handle: 'fixture_user' });
    }
    if (url.includes('/activity/days?')) return new Response(null, { status: 403 });
    if (url.includes('/activity/feed?')) return Response.json({ events: [] });
    assert.equal(url, 'https://solved.ac/api/v4/users/fixture_user?lang=ko');
    return Response.json({ id: 5, handle: 'fixture_user', tier: null });
  });

  const complete = (query, cookie = flowCookie) => callback(new Request(`${redirectUri}?${query}`, { headers: { cookie } }));
  const location = result => new URL(result.headers.get('location'));
  const query = `state=${state}&code=fixture-code`;
  assert.equal(location(await complete('state=wrong&code=fixture-code')).searchParams.get('auth'), 'invalid');
  assert.equal(location(await complete(query, '')).searchParams.get('auth'), 'invalid');
  const alteredCookie = flowCookie.slice(0, -1) + (flowCookie.endsWith('a') ? 'b' : 'a');
  assert.equal(location(await complete(query, alteredCookie)).searchParams.get('auth'), 'invalid');
  assert.equal(location(await complete(`state=${state}&error=access_denied`)).searchParams.get('auth'), 'cancelled');
  assert.equal(requests.length, 0);

  const member = { solved_ac_id: '5', handle: 'fixture_user', tier: null, expires_at: '2099-01-01T00:00:00.000Z' };
  let hash;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO members')) {
      assert.match(sql, /ON CONFLICT \(solved_ac_id\) DO NOTHING/);
      assert.match(sql, /UPDATE members SET handle/);
      assert.deepEqual(values.slice(0, 2), [5, 'fixture_user']);
      assert.equal(values[3], 30 * 24 * 60 * 60);
      hash = values[2];
      return { rows: [{ registered: true }] };
    } else if (sql.includes('SELECT m.solved_ac_id')) {
      return { rows: values[0] === hash ? [member] : [] };
    } else if (sql.includes('UPDATE members SET tier')) {
      assert.deepEqual(values, ['5', 'fixture_user', 0]);
      member.tier = 0;
    } else {
      assert.match(sql, /^DELETE FROM member_sessions WHERE token_hash/);
      assert.equal(values[0], hash);
      hash = undefined;
      return { rowCount: 1 };
    }
  });

  const login = await complete(query);
  assert.equal(location(login).searchParams.get('auth'), 'success');
  assert.equal(location(login).searchParams.get('solves'), null);
  assert.equal(location(login).searchParams.has('recommendation'), false);
  const [clearedFlow, sessionCookie] = login.headers.getSetCookie();
  assert.match(clearedFlow, /^__Host-ksc-oauth=; Max-Age=0;/);
  assert.match(sessionCookie, /^__Host-ksc-session-\d{13}-[a-f0-9]{16}=.*; Max-Age=2592000; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
  const cookie = sessionCookie.split(';')[0];
  assert.equal(hash, createHash('sha256').update(cookie.split('=')[1]).digest('hex'));
  const authenticated = path => new Request(`${origin}${path}`, { headers: { cookie } });
  assert.deepEqual(await (await session(authenticated('/api/auth/session'))).json(), {
    user: { id: '5', handle: 'fixture_user', isAdmin: false, expiresAt: member.expires_at }, loginAvailable: true,
  });
  assert.equal((await profile(new Request(`${origin}/api/crawl-userprofile`))).status, 401);
  const result = await profile(authenticated('/api/crawl-userprofile?handle=someone_else'));
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.memberId, '5');
  assert.equal(data.profileInfo.activity, null);
  assert.deepEqual(data.profileInfo.recent, []);
  assert.ok(!Object.hasOwn(data, 'profileHtml'));
  assert.equal(data.profileInfo.handle, 'fixture_user');
  assert.equal(data.profileInfo.tierNumber, 0);
  assert.equal(member.tier, 0);
  assert.doesNotMatch(JSON.stringify(data), /fixture-access-token|chatProfile/);

  const end = logoutOrigin => logout(new Request(`${origin}/api/auth/session`, {
    method: 'DELETE', headers: { cookie, origin: logoutOrigin, 'X-Member-Id': '5' },
  }));
  assert.equal((await end('https://example.net')).status, 403);
  const loggedOut = await end(origin);
  assert.equal(loggedOut.status, 204);
  assert.ok(loggedOut.headers.get('set-cookie').startsWith(cookie.split('=')[0] + '=; Max-Age=0;'));
  assert.equal((await (await session(authenticated('/api/auth/session'))).json()).user, null);
});
