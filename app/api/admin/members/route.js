import { getDb } from '../../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { readJson } from '../../../../lib/requestJson.js';
import { usageDate } from '../../../../lib/usage.js';

const pageSize = 25;
const periods = { today: 1, week: 7, month: 30, all: null };
const sortColumns = {
  lastSeen: 'seen_date',
  lastLogin: 'last_login_at', joined: 'created_at', requests: 'request_total', tokens: 'token_total',
  execution: 'execution_total', remote: 'remote_total', limit: 'daily_limit', tier: 'tier', handle: 'lower(handle)',
};
const inPeriod = `usage_date BETWEEN COALESCE((SELECT start_date FROM bounds), '-infinity'::date)
  AND (SELECT end_date FROM bounds)`;
const tokenRows = `
  SELECT 'chatbot' AS feature, solved_ac_id, usage_date, model, input_tokens, cached_input_tokens, output_tokens, measured_requests
  FROM member_daily_token_usage
  UNION ALL
  SELECT 'recommendation', solved_ac_id, usage_date, model, input_tokens, cached_input_tokens, output_tokens, measured_requests
  FROM member_daily_recommendation_token_usage
  UNION ALL
  SELECT 'evaluation', solved_ac_id, usage_date, model, input_tokens, cached_input_tokens, output_tokens, measured_requests
  FROM member_daily_evaluation_token_usage
  UNION ALL
  SELECT 'counterexample', solved_ac_id, usage_date, model, input_tokens, cached_input_tokens, output_tokens, measured_requests
  FROM member_daily_counterexample_token_usage
`;

function reply(payload, status = 200) {
  return Response.json(payload, { status, headers: privateHeaders });
}

function accessError(member) {
  if (!member) return reply({ error: 'solved.ac로 로그인해 주세요.' }, 401);
  if (!member.is_admin) return reply({ error: '관리자 권한이 필요합니다.' }, 403);
  return null;
}

export async function GET(request) {
  try {
    const error = accessError(await getSessionUser(request));
    if (error) return error;
    const params = new URL(request.url).searchParams;
    const search = (params.get('search') || '').trim().slice(0, 64);
    const page = Number(params.get('page') || 1);
    const period = params.get('period') ?? 'today';
    const sort = params.get('sort') ?? 'lastSeen';
    const direction = params.get('direction') ?? 'desc';
    const role = params.get('role') ?? 'all';
    const activity = params.get('activity') ?? 'all';
    if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) return reply({ error: '페이지를 확인해 주세요.' }, 400);
    if (!Object.hasOwn(periods, period) || !Object.hasOwn(sortColumns, sort) || !['asc', 'desc'].includes(direction)
      || !['all', 'admin', 'member'].includes(role) || !['all', 'active', 'idle'].includes(activity)) {
      return reply({ error: '기간, 정렬 또는 회원 필터를 확인해 주세요.' }, 400);
    }
    const secondary = sort === 'lastSeen' ? `last_seen_at ${direction} NULLS LAST, ` : '';
    const orderBy = `${sortColumns[sort]} ${direction} NULLS LAST, ${secondary}solved_ac_id DESC`;
    const { rows: [dashboard] } = await getDb().query(`
      WITH bounds AS (
        SELECT ${usageDate} AS end_date, ${usageDate} - ($1::integer - 1) AS start_date
      ), usage_by_member AS (
        SELECT solved_ac_id, SUM(chatbot_count) AS chatbot, SUM(recommendation_count) AS recommendation,
          SUM(evaluation_count) AS evaluation, SUM(counterexample_count) AS counterexample, SUM(remote_count) AS remote,
          SUM(remote_count::bigint + python_count) AS execution
        FROM member_daily_usage WHERE ${inPeriod} GROUP BY solved_ac_id
      ), tokens AS NOT MATERIALIZED (${tokenRows}), token_rollups AS (
        SELECT solved_ac_id, feature, model, SUM(input_tokens) AS input, SUM(output_tokens) AS output,
          SUM(cached_input_tokens) AS cached, SUM(measured_requests) AS requests
        FROM tokens WHERE ${inPeriod}
        GROUP BY GROUPING SETS ((solved_ac_id, feature), (feature, model))
      ), tokens_by_member AS (
        SELECT solved_ac_id, SUM(input + output) AS total,
          jsonb_object_agg(feature, jsonb_build_object('input', input::text, 'output', output::text)) AS by_feature
        FROM token_rollups WHERE solved_ac_id IS NOT NULL GROUP BY solved_ac_id
      ), tokens_by_feature AS (
        SELECT feature, SUM(input + output) AS total
        FROM token_rollups WHERE solved_ac_id IS NULL GROUP BY feature
      ), usage_totals AS (
        SELECT COALESCE(SUM(chatbot), 0)::text AS chatbot, COALESCE(SUM(recommendation), 0)::text AS recommendation,
          COALESCE(SUM(evaluation), 0)::text AS evaluation, COALESCE(SUM(remote), 0)::text AS remote,
          COALESCE(SUM(counterexample), 0)::text AS counterexample,
          COALESCE(SUM(execution), 0) AS execution
        FROM usage_by_member
      ), members_with_usage AS (
        SELECT m.solved_ac_id, handle, tier, created_at, last_login_at, daily_limit, is_admin,
          last_seen_at, COALESCE((last_seen_at AT TIME ZONE 'Asia/Seoul')::date,
            (SELECT max(visit_date) FROM monitoring_visits v WHERE v.solved_ac_id = m.solved_ac_id)) AS seen_date,
          COALESCE(u.chatbot, 0) + COALESCE(u.recommendation, 0) + COALESCE(u.evaluation, 0) + COALESCE(u.counterexample, 0) AS request_total,
          COALESCE(u.remote, 0) AS remote_total, COALESCE(u.execution, 0) AS execution_total, COALESCE(t.total, 0) AS token_total,
          jsonb_build_object('chatbot', COALESCE(u.chatbot, 0)::text,
            'recommendation', COALESCE(u.recommendation, 0)::text, 'evaluation', COALESCE(u.evaluation, 0)::text,
            'counterexample', COALESCE(u.counterexample, 0)::text) AS ai_requests,
          COALESCE(t.by_feature, '{}'::jsonb) AS ai_tokens
        FROM members m LEFT JOIN usage_by_member u USING (solved_ac_id) LEFT JOIN tokens_by_member t USING (solved_ac_id)
        WHERE ($2 = '' OR strpos(lower(handle), lower($2)) > 0 OR m.solved_ac_id::text = $2)
          AND ($3 = 'all' OR is_admin = ($3 = 'admin'))
      ), matches AS (
        SELECT * FROM members_with_usage
        WHERE $4 = 'all' OR (request_total > 0 OR token_total > 0 OR execution_total > 0) = ($4 = 'active')
      ), selected AS (
        SELECT * FROM matches ORDER BY ${orderBy} LIMIT $5 OFFSET $6
      )
      SELECT now() AS "asOf", end_date::text AS "endDate", start_date::text AS "startDate",
        (SELECT COUNT(*)::int FROM members) AS "memberCount",
        (SELECT COUNT(*)::int FROM matches) AS matches,
        (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', solved_ac_id::text, 'handle', handle, 'tier', tier, 'isAdmin', is_admin,
          'createdAt', created_at, 'lastLoginAt', last_login_at, 'dailyLimit', daily_limit,
          'lastSeenAt', last_seen_at, 'lastSeenDate', seen_date,
          'aiRequests', ai_requests, 'aiTokens', ai_tokens,
          'requestTotal', request_total::text, 'tokenTotal', token_total::text,
          'remoteTotal', remote_total::text, 'executionTotal', execution_total::text
        ) ORDER BY ${orderBy}), '[]'::jsonb) FROM selected) AS members,
        (SELECT to_jsonb(usage_totals) - ARRAY['remote', 'execution'] FROM usage_totals) AS "aiRequests",
        (SELECT remote FROM usage_totals) AS "remoteTotal",
        (SELECT (execution + COALESCE((SELECT SUM(python_count) FROM guest_daily_code_usage WHERE ${inPeriod}), 0))::text
          FROM usage_totals) AS "executionTotal",
        (SELECT COALESCE(jsonb_object_agg(feature, total::text), '{}'::jsonb) FROM tokens_by_feature) AS "aiTokens",
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('feature', feature, 'model', model, 'input', input::text,
          'cached', cached::text, 'output', output::text, 'requests', requests::text)
          ORDER BY feature, input + output DESC, model), '[]'::jsonb)
          FROM token_rollups WHERE solved_ac_id IS NULL) AS models
      FROM bounds
    `, [periods[period], search, role, activity, pageSize, (page - 1) * pageSize]);
    return reply({ ...dashboard, period, page, pageSize, chatModel: process.env.OPENAI_CHAT_MODEL?.trim() || null });
  } catch {
    return reply({ error: '회원과 사용량을 불러오지 못했습니다.' }, 503);
  }
}

export async function PATCH(request) {
  if (!isSameOrigin(request)) return reply({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  try {
    const error = accessError(await getSessionUser(request));
    if (error) return error;
    const { value, status } = await readJson(request, 4096);
    if (status) return reply({ error: '한도 변경 요청을 읽지 못했습니다.' }, status);
    const { id, dailyLimit } = value ?? {};
    if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n
      || !Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 2147483647) {
      return reply({ error: '회원 ID와 0 이상의 정수 한도를 확인해 주세요.' }, 400);
    }
    const { rows: [member] } = await getDb().query(
      'UPDATE members SET daily_limit = $2 WHERE solved_ac_id = $1 RETURNING daily_limit AS "dailyLimit"', [id, dailyLimit],
    );
    return member ? reply(member) : reply({ error: '회원을 찾지 못했습니다.' }, 404);
  } catch {
    return reply({ error: '일일 한도를 저장하지 못했습니다.' }, 503);
  }
}
