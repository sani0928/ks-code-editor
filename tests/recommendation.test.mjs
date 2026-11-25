import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import pg from 'pg';
import { GET as startOAuth } from '../app/api/auth/solved-ac/route.js';
import { GET as completeOAuth } from '../app/api/auth/solved-ac/callback/route.js';
import { POST as recommend } from '../app/api/recommendation/route.js';
import { getAuthConfig } from '../lib/memberAuth.js';
import { findRecommendations, recommendationPlan } from '../lib/problemRecommendations.js';
import { saveSolvesGrant } from '../lib/solvesGrant.js';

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
  assert.deepEqual([easy.min, easy.max, easy.practice.key], [1, 6, 'dp']);
  const hard = recommendationPlan({ action: 'search', minLevel: 22 }, stats, catalog, 6);
  assert.deepEqual([hard.min, hard.max], [22, 30]);
  assert.equal(recommendationPlan({ action: 'search', tags: ['#injected'] }, stats, catalog, 6).action, 'clarify');
  const explicit = recommendationPlan({ action: 'search', minLevel: 9, maxLevel: 14 }, stats, catalog, 15,
    { question: '골드 V 이하에서 추천해줘' });
  assert.deepEqual([explicit.min, explicit.max], [1, 11]);
  const defaults = recommendationPlan({ action: 'search', difficulty: 'explicit', minLevel: 14, maxLevel: 14 }, stats, catalog, 12,
    { question: '덜 푼 알고리즘을 연습하고 싶어' });
  assert.deepEqual([defaults.min, defaults.max], [10, 13]);
  const followup = recommendationPlan({ action: 'search', tags: [], excludePrevious: true }, stats, catalog, 15, {
    question: '같은 조건에서 다른 문제를 줘', previousQuestion: '골드 V 이하 DP 문제 추천해줘', previous: ['1000'],
  });
  assert.deepEqual([followup.min, followup.max, followup.tags, followup.omit], [1, 11, ['dp'], ['1000']]);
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

test('recommendations require a valid solves grant and honor the solved-problem filter', async t => {
  configure(t);
  let grant;
  let revoked = false;
  let detailUnavailable = false;
  let reserved = 0;
  const usageEntries = [];
  const searches = [];
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('FROM member_sessions')) return { rows: [member] };
    if (sql.includes('INSERT INTO solved_ac_solves_grants')) {
      grant = { access_token: values[1], access_valid: true };
      return {};
    }
    if (sql.includes('DELETE FROM solved_ac_solves_grants')) {
      assert.deepEqual(values, ['5', grant.access_token]);
      grant = undefined;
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
  const solvedAc = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    switch (endpoint.pathname) {
      case '/api/v4/oauth/token':
        return Response.json({ access_token: 'access', expires_in: 3600, scope: 'profile solves' });
      case '/api/v4/me':
        return Response.json({ id: 5, handle: 'member' });
      case '/api/v4/users/member':
        return Response.json({ id: 5, tier: 15, tagRatings: [{ key: 'dp', rating: 70, solvedCount: 4 }] });
      case '/api/v4/tags':
        return Response.json({ tags: [
          { key: 'dp', names: { ko: '다이나믹 프로그래밍' }, isMeta: false }, { key: 'bfs' }, { key: 'dfs' },
        ] });
      case '/api/v4/me/tag-progress':
        assert.equal(options.headers.Authorization, 'Bearer access');
        if (revoked) return new Response(null, { status: 401 });
        return Response.json({ items: [{ key: 'dp', solved: 4, tried: 3 }] });
      case '/api/v4/problems':
        searches.push(endpoint.searchParams.get('q'));
        assert.equal(options.headers.Authorization, undefined);
        return Response.json({ problems: [item('1000'), item('1001'), item('9999', 'other'), item('1002', 'boj', 23)] });
      case '/api/v4/problems/1000':
      case '/api/v4/problems/1001': {
        assert.equal(options.headers.Authorization, 'Bearer access');
        if (detailUnavailable) return new Response(null, { status: 503 });
        const id = endpoint.pathname.split('/').at(-1);
        return Response.json({ ...item(id), userStatus: id === '1000' ? 'solved' : 'tried' });
      }
      default: throw new Error(`Unexpected endpoint ${endpoint.pathname}`);
    }
  });
  let status = 'any';
  const languageModel = t.mock.method(ChatOpenAI.prototype, 'invoke', async (_, options) => {
    assert.equal(options.response_format.type, 'json_object');
    return {
      content: JSON.stringify({ action: 'search', tags: ['dp'], maxLevel: 11, count: 2, status }),
      usage_metadata: { input_tokens: 12, output_tokens: 3, input_token_details: { cache_read: 2 } },
    };
  });
  const ask = excludeSolved => recommend(new Request(`${origin}/api/recommendation`, {
    method: 'POST', headers: { origin, cookie: sessionCookie },
    body: JSON.stringify({ question: '골드 V 이하 DP 문제 추천해줘', excludeSolved }),
  }));

  const blocked = await ask(false);
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, 'SOLVES_REQUIRED');
  assert.equal(solvedAc.mock.callCount(), 0);
  assert.equal(languageModel.mock.callCount(), 0);
  assert.equal(reserved, 0);

  const start = await startOAuth(new Request(`${origin}/api/auth/solved-ac?purpose=solves`, { headers: { cookie: sessionCookie } }));
  const authorization = new URL(start.headers.get('location'));
  const flowCookie = start.headers.get('set-cookie').split(';')[0];
  const callback = await completeOAuth(new Request(`${process.env.SOLVED_AC_REDIRECT_URI}?code=fixture&state=${authorization.searchParams.get('state')}`,
    { headers: { cookie: `${flowCookie}; ${sessionCookie}` } }));
  assert.equal(new URL(callback.headers.get('location')).searchParams.get('recommendation'), 'connected');

  const response = await ask();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.problems.map(({ id, status }) => [id, status]), [['1001', 'tried']]);
  assert.equal(data.connected, true);
  assert.equal(reserved, 1);
  assert.equal(languageModel.mock.callCount(), 1);
  assert.deepEqual(usageEntries, [['5', '2026-11-23', 'gpt-6-luna', 12, 2, 3]]);

  status = 'auto';
  const unfiltered = await (await ask(false)).json();
  assert.deepEqual(unfiltered.problems.map(({ id }) => id), ['1000', '1001']);

  status = 'tried';
  const tried = await (await ask(false)).json();
  assert.deepEqual(tried.problems.map(({ id }) => id), ['1001']);

  detailUnavailable = true;
  const unavailable = await (await ask()).json();
  assert.deepEqual(unavailable.problems, []);
  assert.match(unavailable.text, /풀이 상태를 일부 확인하지 못했어요/);
  assert.deepEqual(searches, ['*b5..g5 #dp -@member', '*b5..g5 #dp', '*b5..g5 #dp t@member -@member', '*b5..g5 #dp t@member -@member']);

  revoked = true;
  const disconnected = await ask();
  assert.equal(disconnected.status, 403);
  assert.equal((await disconnected.json()).code, 'SOLVES_REQUIRED');
  assert.equal(grant, undefined);
  assert.equal(reserved, 4);
  assert.equal(languageModel.mock.callCount(), 4);
  assert.equal(usageEntries.length, 4);
});

test('recommendations find unsolved candidates beyond the former per-page cutoff', async t => {
  configure(t);
  const candidates = Array.from({ length: 50 }, (_, index) => {
    const id = String(2000 + index);
    return {
      level: 10, judgeIds: [{ ojId: 'boj', problemId: id }],
      titles: [{ language: 'ko', title: id }], tags: [{ key: 'bfs' }],
      userStatus: index < 18 ? 'solved' : null,
    };
  });
  const queries = [];
  const checked = [];
  let handleFilterAvailable = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.pathname.endsWith('/problems')) {
      const q = endpoint.searchParams.get('q');
      queries.push(q);
      if (!q.endsWith('-@member')) return Response.json({ problems: candidates, total: 50, pageSize: 50 });
      if (!handleFilterAvailable) return Response.json({ problems: [], diagnostics: [{ severity: 'warning', code: 'unknown-handle' }] });
      return Response.json({ problems: candidates.slice(18), total: 32, pageSize: 50 });
    }
    assert.equal(options.headers.Authorization, 'Bearer access');
    const id = endpoint.pathname.split('/').at(-1);
    checked.push(id);
    return Response.json(candidates[Number(id) - 2000]);
  });
  const search = () => findRecommendations({ tags: ['bfs'], min: 1, max: 11, status: 'unsolved', number: 3, omit: [] },
    new Map([['bfs', 'BFS']]), { token: 'access', handle: 'member' }, AbortSignal.timeout(1000));
  assert.deepEqual((await search()).problems.map(({ id }) => id), ['2018', '2019', '2020']);
  assert.equal(checked.length, 6);
  assert.deepEqual(queries, ['*b5..g5 #bfs -@member']);

  handleFilterAvailable = false;
  checked.length = 0;
  queries.length = 0;
  assert.deepEqual((await search()).problems.map(({ id }) => id), ['2018', '2019', '2020']);
  assert.equal(checked.length, 24);
  assert.deepEqual(queries, ['*b5..g5 #bfs -@member', '*b5..g5 #bfs']);
});

test('recommendations unite alternative tags, exclude previous cards, and use the verified rating', async t => {
  configure(t);
  const lookup = [];
  let grant;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO solved_ac_solves_grants')) grant = { access_token: values[1], access_valid: true };
    return { rows: sql.includes('FROM member_sessions') ? [member]
      : sql.includes('FROM solved_ac_solves_grants') ? [grant]
        : sql.includes('INSERT INTO member_daily_usage') ? [{ allowed: true, usageDate: '2026-11-23' }] : [] };
  });
  await saveSolvesGrant(member.solved_ac_id, getAuthConfig(), { access_token: 'access', scope: 'solves', expires_in: 3600 });
  const problem = (id, key, level = 5) => ({
    level, judgeIds: [{ ojId: 'boj', problemId: id }], tags: [{ key }],
    titles: [{ language: 'ko', title: id }],
  });
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = new URL(url);
    if (endpoint.pathname.endsWith('/users/member')) return Response.json({ id: 5, tier: 15, rating: 1427 });
    if (endpoint.pathname.endsWith('/tags')) return Response.json({ tags: [{ key: 'dfs' }, { key: 'bfs' }] });
    if (endpoint.pathname.endsWith('/me/tag-progress')) return Response.json({ items: [] });
    const q = endpoint.searchParams.get('q');
    lookup.push(q);
    return Response.json({ problems: q.endsWith('#bfs') ? [problem('2000', 'bfs'), problem('2001', 'bfs')]
      : [problem('2002', 'dfs'), problem('2003', 'dfs', 12)] });
  });
  const model = t.mock.method(ChatOpenAI.prototype, 'invoke', async messages => ({
    content: JSON.stringify(JSON.parse(messages.at(-1).content).question.includes('레이팅')
      ? { action: 'profile', profileMetric: 'rating' }
      : { action: 'search', tags: ['bfs', 'dfs'], tagMatch: 'all', count: 3, omit: ['9999'] }),
  }));
  const ask = async (question, history) => (await recommend(new Request(origin + '/api/recommendation', {
    method: 'POST', headers: { origin, cookie: sessionCookie }, body: JSON.stringify({ question, history, excludeSolved: false }),
  }))).json();

  const result = await ask('방금 추천한 것은 빼고 BFS 또는 DFS, 골드 V 이하로 추천해줘',
    [{ role: 'assistant', text: '추천', problemIds: ['2000'] }]);
  assert.deepEqual(lookup, ['*b5..g5 #bfs', '*b5..g5 #dfs']);
  assert.deepEqual(result.problems.map(card => [card.id, card.reason]), [
    ['2001', '알고리즘 · bfs'], ['2002', '알고리즘 · dfs'],
  ]);
  assert.match(result.text, /제외했어요.*2개/);
  const rating = await ask('내 레이팅 숫자가 궁금해');
  assert.equal(rating.text, '현재 solved.ac 레이팅은 1,427입니다.');
  assert.equal(model.mock.callCount(), 2);
});
