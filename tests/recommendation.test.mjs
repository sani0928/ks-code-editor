import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import pg from 'pg';
import { GET as startOAuth } from '../app/api/auth/solved-ac/route.js';
import { GET as completeOAuth } from '../app/api/auth/solved-ac/callback/route.js';
import { POST as recommend } from '../app/api/recommendation/route.js';
import { recommendationPlan } from '../lib/problemRecommendations.js';

const origin = 'https://editor.example';
const sessionCookie = `__Host-ksc-session=${'a'.repeat(43)}`;
const member = { solved_ac_id: '5', handle: 'member', tier: 15 };

function configure(t) {
  const variables = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture-id',
    SOLVED_AC_CLIENT_SECRET: 'fixture-secret', SOLVED_AC_REDIRECT_URI: `${origin}/api/auth/solved-ac/callback`,
    OPENAI_API_KEY: 'fixture-key', OPENAI_CHAT_MODEL: 'gpt-6-luna',
  };
  for (const [key, value] of Object.entries(variables)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
}

test('tier defaults stay within an explicitly requested upper or lower bound', () => {
  const stats = [{ key: 'dp', solved: 4, rating: 80 }, { key: 'graphs', solved: 20, rating: 90 }];
  const catalog = new Map([['dp', '다이나믹 프로그래밍'], ['graphs', '그래프 이론']]);
  const easy = recommendationPlan({ action: 'search', focus: 'practice', maxLevel: 6 }, stats, catalog, 15);
  assert.deepEqual([easy.min, easy.max, easy.practice.key], [4, 6, 'dp']);
  const hard = recommendationPlan({ action: 'search', minLevel: 22 }, stats, catalog, 6);
  assert.deepEqual([hard.min, hard.max], [22, 24]);
  assert.equal(recommendationPlan({ action: 'search', tags: ['#injected'] }, stats, catalog, 6).action, 'clarify');
});

test('solves authorization keeps the login and prevents another solved.ac account from attaching a grant', async t => {
  configure(t);
  let saved;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('FROM member_sessions')) return { rows: [member] };
    assert.match(sql, /INSERT INTO solved_ac_solves_grants/);
    saved = values;
  });
  let profileId = 6;
  let scope = 'profile solves offline.access';
  t.mock.method(globalThis, 'fetch', async url => (
    url.endsWith('/oauth/token') ? Response.json({
      access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope,
    }) : Response.json({ id: profileId, handle: 'member' })
  ));

  const start = await startOAuth(new Request(`${origin}/api/auth/solved-ac?purpose=solves`, { headers: { cookie: sessionCookie } }));
  const authorization = new URL(start.headers.get('location'));
  assert.equal(authorization.searchParams.get('scope'), scope);
  const flowCookie = start.headers.get('set-cookie').split(';')[0];
  const callback = () => completeOAuth(new Request(`${process.env.SOLVED_AC_REDIRECT_URI}?code=fixture&state=${authorization.searchParams.get('state')}`,
    { headers: { cookie: `${flowCookie}; ${sessionCookie}` } }));

  const status = response => new URL(response.headers.get('location')).searchParams.get('recommendation');
  assert.equal(status(await callback()), 'wrong-account');
  assert.equal(saved, undefined);
  profileId = 5;
  scope = 'profile';
  assert.equal(status(await callback()), 'missing-scope');
  assert.equal(saved, undefined);
  scope = 'profile solves offline.access';
  const complete = await callback();
  assert.equal(status(complete), 'connected');
  assert.equal(complete.headers.getSetCookie().length, 1);
  assert.equal(saved[0], '5');
  assert.equal(saved[2], 3600);
  assert.doesNotMatch(JSON.stringify(saved), /fixture-access|fixture-refresh/);
});

test('recommendation login requests both permissions and keeps the session when the grant is unavailable', async t => {
  configure(t);
  let signedIn = false;
  let saved;
  let saveFails = false;
  let scope = 'profile solves offline.access';
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO members')) {
      assert.deepEqual(values.slice(0, 2), [5, 'member']);
      signedIn = true;
      return;
    }
    assert.match(sql, /INSERT INTO solved_ac_solves_grants/);
    assert.equal(signedIn, true);
    if (saveFails) throw new Error('fixture storage unavailable');
    saved = values;
  });
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/oauth/token') ? Response.json({
    access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope,
  }) : Response.json({ id: 5, handle: 'member' }));

  async function complete() {
    signedIn = false;
    const start = await startOAuth(new Request(`${origin}/api/auth/solved-ac?purpose=recommendation`));
    const authorization = new URL(start.headers.get('location'));
    assert.equal(authorization.searchParams.get('scope'), 'profile solves offline.access');
    const flowCookie = start.headers.get('set-cookie').split(';')[0];
    const callback = await completeOAuth(new Request(
      `${process.env.SOLVED_AC_REDIRECT_URI}?code=fixture&state=${authorization.searchParams.get('state')}`,
      { headers: { cookie: flowCookie } },
    ));
    assert.equal(signedIn, true);
    assert.match(callback.headers.getSetCookie()[1], /^__Host-ksc-session=/);
    return new URL(callback.headers.get('location')).searchParams.get('recommendation');
  }

  assert.equal(await complete(), 'connected');
  assert.equal(saved[0], '5');
  assert.doesNotMatch(JSON.stringify(saved), /fixture-access|fixture-refresh/);
  saved = undefined;
  scope = 'profile';
  assert.equal(await complete(), 'missing-scope');
  assert.equal(saved, undefined);
  scope = 'profile solves offline.access';
  saveFails = true;
  assert.equal(await complete(), 'connection-failed');
});

test('recommendations use solved.ac candidates, omit solved problems with consent, and count one question', async t => {
  configure(t);
  let grant;
  let reserved = 0;
  const usageEntries = [];
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('FROM member_sessions')) return { rows: [member] };
    if (sql.includes('INSERT INTO solved_ac_solves_grants')) {
      grant = { access_token: values[1], access_valid: true };
      return {};
    }
    if (sql.includes('FROM solved_ac_solves_grants')) return { rows: grant ? [grant] : [] };
    if (sql.includes('INSERT INTO member_daily_recommendation_token_usage')) {
      usageEntries.push(values);
      return {};
    }
    assert.match(sql, /INSERT INTO member_daily_usage/);
    assert.match(sql, /SET recommendation_count = usage\.recommendation_count \+ 1/);
    assert.match(sql, /WHERE usage\.chatbot_count \+ usage\.recommendation_count \+ usage\.evaluation_count < /);
    reserved++;
    return { rows: [{ allowed: true, usageDate: '2026-11-23' }] };
  });
  function item(id, judge = 'boj', level = 9) {
    return { level, judgeIds: [{ ojId: judge, problemId: id, subId: '' }],
      titles: [{ language: 'ko', title: `문제 ${id}` }], tags: [{ key: 'dp', isMeta: false }] };
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    switch (endpoint.pathname) {
      case '/api/v4/oauth/token':
        return Response.json({ access_token: 'access', expires_in: 3600, scope: 'profile solves' });
      case '/api/v4/me':
        return Response.json({ id: 5, handle: 'member' });
      case '/api/v4/users/member':
        return Response.json({ id: 5, tier: 15, tagRatings: [{ key: 'dp', rating: 70, solvedCount: 4 }] });
      case '/api/v4/tags':
        return Response.json({ tags: [{ key: 'dp', names: { ko: '다이나믹 프로그래밍' }, isMeta: false }] });
      case '/api/v4/me/tag-progress':
        assert.equal(options.headers.Authorization, 'Bearer access');
        return Response.json({ items: [{ key: 'dp', solved: 4, tried: 3 }] });
      case '/api/v4/problems':
        assert.equal(endpoint.searchParams.get('q'), '*s2..g5 #dp');
        assert.equal(options.headers.Authorization, undefined);
        return Response.json({ problems: [item('1000'), item('1001'), item('9999', 'other'), item('1002', 'boj', 23)] });
      case '/api/v4/problems/1000':
      case '/api/v4/problems/1001': {
        assert.equal(options.headers.Authorization, 'Bearer access');
        const id = endpoint.pathname.split('/').at(-1);
        return Response.json({ ...item(id), userStatus: id === '1000' ? 'solved' : 'tried' });
      }
      default: throw new Error(`Unexpected endpoint ${endpoint.pathname}`);
    }
  });
  const start = await startOAuth(new Request(`${origin}/api/auth/solved-ac?purpose=solves`, { headers: { cookie: sessionCookie } }));
  const authorization = new URL(start.headers.get('location'));
  const flowCookie = start.headers.get('set-cookie').split(';')[0];
  const callback = await completeOAuth(new Request(`${process.env.SOLVED_AC_REDIRECT_URI}?code=fixture&state=${authorization.searchParams.get('state')}`,
    { headers: { cookie: `${flowCookie}; ${sessionCookie}` } }));
  assert.equal(new URL(callback.headers.get('location')).searchParams.get('recommendation'), 'connected');

  const languageModel = t.mock.method(ChatOpenAI.prototype, 'invoke', async (_, options) => ({
    content: options.response_format
      ? JSON.stringify({ action: 'search', tags: ['dp'], maxLevel: 11, count: 2 })
      : '이전에 시도했던 다이나믹 프로그래밍 문제를 다시 풀어보세요.',
    usage_metadata: { input_tokens: 12, output_tokens: 3, input_token_details: { cache_read: 2 } },
  }));
  const request = new Request(`${origin}/api/recommendation`, {
    method: 'POST', headers: { origin, cookie: sessionCookie },
    body: JSON.stringify({ question: '골드 V 이하 DP 문제 추천해줘' }),
  });
  const response = await recommend(request);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.problems.map(({ id, status }) => [id, status]), [['1001', 'tried']]);
  assert.equal(data.connected, true);
  assert.equal(reserved, 1);
  assert.equal(languageModel.mock.callCount(), 2);
  assert.deepEqual(usageEntries, [['5', '2026-11-23', 'gpt-6-luna', 24, 4, 6]]);
});
