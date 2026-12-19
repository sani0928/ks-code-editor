import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatOpenAI } from '@langchain/openai';
import pg from 'pg';
import { GET as startOAuth } from '../app/api/auth/solved-ac/route.js';
import { GET as completeOAuth } from '../app/api/auth/solved-ac/callback/route.js';
import { POST as recommend } from '../app/api/recommendation/route.js';
import { getAuthConfig } from '../lib/memberAuth.js';
import { findRecommendations, practiceTags, recentSolves, recommendationContext, recommendationPlan } from '../lib/problemRecommendations.js';
import { continueSearch } from '../lib/recommendationSearch.js';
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

test('login and recommendation share solves consent but keep their return destinations and session', async t => {
  configure(t);
  let signedIn = false;
  let saved;
  let saveFails = false;
  let scope = 'profile solves offline.access';
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO members')) {
      assert.deepEqual(values.slice(0, 2), [5, 'member']);
      signedIn = true;
      return { rows: [{ registered: false }] };
    }
    assert.match(sql, /INSERT INTO solved_ac_solves_grants/);
    assert.equal(signedIn, true);
    if (saveFails) throw new Error('fixture storage unavailable');
    saved = values;
  });
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/oauth/token') ? Response.json({
    access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope,
  }) : Response.json({ id: 5, handle: 'member' }));

  async function complete(purpose = 'recommendation') {
    signedIn = false;
    const start = await startOAuth(new Request(`${origin}/api/auth/solved-ac${purpose ? '?purpose=' + purpose : ''}`));
    const authorization = new URL(start.headers.get('location'));
    assert.equal(authorization.searchParams.get('scope'), purpose === 'profile' ? 'profile' : 'profile solves offline.access');
    const flowCookie = start.headers.get('set-cookie').split(';')[0];
    const callback = await completeOAuth(new Request(
      `${process.env.SOLVED_AC_REDIRECT_URI}?code=fixture&state=${authorization.searchParams.get('state')}`,
      { headers: { cookie: flowCookie } },
    ));
    assert.equal(signedIn, true);
    assert.match(callback.headers.getSetCookie()[1], /^__Host-ksc-session-\d{13}-[a-f0-9]{16}=/);
    const params = new URL(callback.headers.get('location')).searchParams;
    if (purpose === 'recommendation') return params.get('recommendation');
    assert.equal(params.has('recommendation'), false);
    assert.equal(params.get('auth'), 'success');
    return params.get('solves');
  }

  assert.equal(await complete('profile'), null);
  assert.equal(saved, undefined);
  assert.equal(await complete(''), null);
  assert.equal(saved[0], '5');
  saved = undefined;
  assert.equal(await complete(), 'connected');
  assert.equal(saved[0], '5');
  assert.doesNotMatch(JSON.stringify(saved), /fixture-access|fixture-refresh/);
  saved = undefined;
  scope = 'profile';
  assert.equal(await complete(''), 'missing-scope');
  assert.equal(await complete(), 'missing-scope');
  assert.equal(saved, undefined);
  scope = 'profile solves offline.access';
  saveFails = true;
  assert.equal(await complete(''), 'connection-failed');
  assert.equal(await complete(), 'connection-failed');
});

test('recommendations require a valid solves grant and honor the solved-problem filter', async t => {
  configure(t);
  let grant;
  let revoked = false;
  let detailRevoked = false;
  let detailUnavailable = false;
  let reserved = 0;
  const usageEntries = [];
  const searches = [];
  const metrics = [];
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO monitoring_events')) return metrics.push(values);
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
    assert.match(sql, /WHERE usage\.chatbot_count \+ usage\.recommendation_count \+ usage\.evaluation_count \+ usage\.counterexample_count < /);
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
      case '/api/v4/users/member/activity/feed':
        return Response.json({ events: [] });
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
        if (detailRevoked) return new Response(null, { status: 403 });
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
  assert.equal(metrics.length, 4);
  assert.ok(metrics.every(row => row[0] === 'recommendation' && row[2] === 'success' && row[3] >= 0));
  assert.deepEqual(metrics[0].slice(8), [12, 2, 3]);

  revoked = false;
  detailRevoked = true;
  await saveSolvesGrant(member.solved_ac_id, getAuthConfig(), { access_token: 'access', scope: 'solves', expires_in: 3600 });
  const expired = await ask();
  assert.equal(expired.status, 403);
  assert.equal(metrics.at(-1)[2], 'failed');
  assert.equal((await expired.json()).code, 'SOLVES_REQUIRED');
  assert.equal(grant, undefined);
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
    if (endpoint.pathname.endsWith('/activity/feed')) return Response.json({ events: [] });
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
  const ask = async (question, history, options = {}) => (await recommend(new Request(origin + '/api/recommendation', {
    method: 'POST', headers: { origin, cookie: sessionCookie }, body: JSON.stringify({ question, history, excludeSolved: false, ...options }),
  }))).json();

  const result = await ask('방금 추천한 것은 빼고 BFS 또는 DFS, 골드 V 이하로 추천해줘',
    [{ role: 'assistant', text: '추천', problemIds: ['2000'] }]);
  assert.deepEqual(lookup, ['*b5..g5 #bfs', '*b5..g5 #dfs']);
  assert.deepEqual(result.problems.map(card => [card.id, card.reason]), [
    ['2001', 'bfs · 낮은 난이도로 복습해요.'], ['2002', 'dfs · 낮은 난이도로 복습해요.'],
  ]);
  assert.match(result.text, /제외했어요.*2개/);
  const relaxed = await ask('상한 한 단계 높이기', [{ role: 'assistant', problemIds: ['2001', '2002'] },
    ...Array.from({ length: 10 }, () => ({ role: 'user', text: '질문' }))],
  { change: 'higher', search: result.search, seen: ['2000'] });
  assert.deepEqual(lookup.slice(-2), ['*b5..g4 #bfs', '*b5..g4 #dfs']);
  assert.deepEqual(relaxed.problems.map(card => card.id), ['2003']);
  assert.equal(relaxed.problems[0].tier, 'Gold IV');
  assert.deepEqual(relaxed.search.tags, ['bfs', 'dfs']);
  assert.equal(relaxed.search.status, 'any');
  assert.equal(model.mock.callCount(), 1);
  const rating = await ask('내 레이팅 숫자가 궁금해');
  assert.equal(rating.text, '현재 solved.ac 레이팅은 1,427입니다.');
  assert.equal(model.mock.callCount(), 2);
});

const testCatalog = new Map([['bfs', '너비 우선 탐색'], ['dp', '다이나믹 프로그래밍'], ['dfs', '깊이 우선 탐색']]);
const access = { token: 'fixture', handle: 'member' };
const searchPlan = { min: 8, max: 11, tags: [], tagMatch: 'all', status: 'unsolved', number: 3, omit: [] };
function candidate(id, level, keys, userStatus = null) {
  return { judgeIds: [{ ojId: 'boj', problemId: String(id) }], level, userStatus,
    titles: [{ language: 'ko', title: '후보 ' + id }], tags: keys.map(key => ({ key })) };
}

test('explicit ranges and selective relaxation preserve all untouched filters', () => {
  const plan = recommendationPlan({ action: 'search', tags: ['bfs'], tagMatch: 'any', status: 'tried', count: 4, reference: '1000' },
    [], testCatalog, 0, { question: '실버 III ~ 골드 V 사이 BFS와 DP 모두 포함', previous: ['1111', '1112'] });
  assert.deepEqual([plan.min, plan.max, plan.tagMatch, plan.omit], [8, 11, 'all', ['1111', '1112']]);
  const search = { ...plan, page: 4, skipped: ['1020'] };
  for (const [change, min, max, tagMatch, tags] of [
    ['lower', 7, 11, 'all', ['bfs', 'dp']], ['higher', 8, 12, 'all', ['bfs', 'dp']],
    ['either', 8, 11, 'any', ['bfs', 'dp']], ['untagged', 8, 11, 'all', []],
  ]) {
    const next = continueSearch(search, change, []);
    assert.deepEqual([next.min, next.max, next.tagMatch, next.tags], [min, max, tagMatch, tags]);
    assert.deepEqual([next.status, next.number, next.page, next.skipped, next.reference], ['tried', 4, 1, [], '1000']);
  }
  assert.equal(continueSearch({ ...search, tags: ['dp #bfs'] }, 'more', []), null);
  assert.equal(continueSearch({ ...search, page: 0 }, 'more', []), null);
  assert.equal(continueSearch(search, 'unknown', []), null);
  assert.equal(recommendationPlan({ action: 'search', tags: ['bfs', 'missing'] }, [], testCatalog, 0).action, 'clarify');
});

test('recent BOJ solves, trustworthy attempt counts and verified details determine cards', async t => {
  configure(t);
  const problems = [candidate(1, 9, ['bfs']), candidate(2, 9, ['bfs']), candidate(3, 10, ['dp'], 'partial'),
    candidate(4, 11, ['dfs']), candidate(5, 10, ['dp']), candidate(6, 10, ['dp']), candidate(7, 10, ['dp'])];
  const details = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/activity/feed')) return Response.json({ events: [
      { type: 'solved', problem: candidate(1, 10, ['bfs']) }, { type: 'tried', problem: problems[1] },
      { type: 'solved', problem: candidate(1, 15, ['dp']) },
    ] });
    if (path.endsWith('/problems')) return Response.json({ problems: [...problems, problems[1]] });
    const id = Number(path.split('/').at(-1));
    details.push(id);
    if (id === 5) return Response.json(candidate(5, 18, ['dp']));
    if (id === 6) return Response.json(candidate(6, 10, ['dp'], 'solved'));
    return Response.json(problems[id - 1]);
  });
  const recent = await recentSolves('member', AbortSignal.timeout(1000));
  const stats = [{ key: 'dfs', tried: 2, solved: 1 }, { key: 'dp', tried: 15, solved: 3 }, { key: 'bfs', tried: 5, solved: 2 }];
  assert.deepEqual(practiceTags(stats, testCatalog).map(item => item.key), ['dp', 'bfs', 'dfs']);
  const context = recommendationContext(0, recent, stats, testCatalog);
  assert.equal(context.baseline, 10);
  assert.match(context.basis, /최근 해결/);
  const result = await findRecommendations({ ...searchPlan, omit: ['7'] }, testCatalog, access, AbortSignal.timeout(1000), context);
  assert.deepEqual(result.problems.map(card => [card.id, card.group, card.status]),
    [['2', '쉬움', null], ['3', '적정', 'partial'], ['4', '도전', null]]);
  assert.match(result.problems[0].reason, /최근 푼 1번.*너비 우선 탐색/);
  assert.match(result.problems[1].reason, /다이나믹 프로그래밍.*15문제.*3문제/);
  assert.match(result.problems[2].reason, /깊이 우선 탐색.*연습량이 적은/);
  assert.deepEqual(details.sort(), [2, 3, 4, 5, 6]);
  assert.equal(recommendationContext(0, null, [], testCatalog).baseline, 5);
  assert.match(recommendationContext(0, null, [], testCatalog).basis, /티어 미확인/);
});

test('resume within a page after 36 checks, then reuse remaining candidates and advance without duplicates', async t => {
  configure(t);
  const items = Array.from({ length: 43 }, (_, i) => candidate(i + 1, 10, ['bfs', 'dp'], i < 36 ? 'solved' : 'tried'));
  const pages = [];
  const checks = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = new URL(url);
    if (endpoint.pathname.endsWith('/problems')) {
      const page = Number(endpoint.searchParams.get('page'));
      pages.push(page);
      assert.equal(endpoint.searchParams.get('q'), '*s3..g5 #bfs #dp t@member -@member');
      return Response.json({ pageSize: 40, total: items.length, problems: items.slice((page - 1) * 40, page * 40) });
    }
    const id = Number(endpoint.pathname.split('/').at(-1));
    checks.push(id);
    return Response.json(items[id - 1]);
  });
  const seen = [];
  let plan = { ...searchPlan, tags: ['bfs', 'dp'], status: 'tried' };
  for (const expected of [[], ['37', '38', '39'], ['40', '41', '42'], ['43']]) {
    const result = await findRecommendations({ ...plan, omit: seen }, testCatalog, access, AbortSignal.timeout(1000));
    assert.deepEqual(result.problems.map(card => card.id), expected);
    seen.push(...expected);
    plan = continueSearch(result.search, 'more', []);
  }
  assert.equal(plan, null);
  assert.deepEqual(pages, [1, 1, 1, 2, 2]);
  assert.equal(checks.filter(id => id <= 36).length, 36);
});

test('AND checks detail tags, OR deduplicates across queries, page cap yields a usable cursor', async t => {
  configure(t);
  const queries = [];
  let failure = false;
  t.mock.method(globalThis, 'fetch', async url => {
    const endpoint = new URL(url);
    if (failure) return new Response(null, { status: 503 });
    if (endpoint.pathname.endsWith('/problems')) {
      const page = Number(endpoint.searchParams.get('page'));
      queries.push(endpoint.searchParams.get('q'));
      return Response.json({ pageSize: 1, total: 4, problems: [candidate(page, 9, ['dp', 'bfs'])] });
    }
    const id = endpoint.pathname.split('/').at(-1);
    return Response.json(candidate(id, 9, id === '4' ? ['dp', 'bfs'] : ['dp'], 'tried'));
  });
  const run = plan => findRecommendations({ omit: [], ...plan }, testCatalog, access, AbortSignal.timeout(1000));
  const result = await run({ ...searchPlan, tags: ['dp', 'bfs'] });
  assert.deepEqual(result.problems, []);
  assert.match(result.scope, /1–3페이지/);
  assert.equal(result.search.page, 4);
  const more = await run(continueSearch(result.search, 'more', []));
  assert.deepEqual(more.problems.map(item => item.id), ['4']);
  const either = await run(continueSearch(more.search, 'either', []));
  assert.deepEqual(either.problems.map(item => item.id), ['1', '2', '3']);
  assert.ok(either.problems.every(item => !item.reason.includes('너비 우선 탐색')));
  assert.deepEqual(queries.slice(-2), ['*s3..g5 #dp -@member', '*s3..g5 #bfs -@member']);
  failure = true;
  assert.equal(await recentSolves('member', AbortSignal.timeout(1000)), null);
  await assert.rejects(run(searchPlan), /search failed/);
});
