import { getDb } from '../../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { readJson } from '../../../../lib/requestJson.js';
import { usageDate } from '../../../../lib/usage.js';

const pageSize = 25;
const last30Days = `usage_date BETWEEN (${usageDate} - 29) AND ${usageDate}`;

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
    if (!Number.isSafeInteger(page) || page < 1 || page > 100_000) return reply({ error: '페이지를 확인해 주세요.' }, 400);
    const db = getDb();
    const selectMembers = `
      WITH matches AS (
        SELECT solved_ac_id, handle, tier, created_at, last_login_at, daily_limit, is_admin
        FROM members
        WHERE strpos(lower(handle), lower($1)) > 0 OR $1 = '' OR solved_ac_id::text = $1
      ), selected AS (
        SELECT * FROM matches ORDER BY solved_ac_id DESC LIMIT $2 OFFSET $3
      ), member_usage AS (
        SELECT u.solved_ac_id,
          SUM(u.chatbot_count) AS chatbot_total, SUM(u.remote_count) AS remote_total,
          SUM(u.chatbot_count) FILTER (WHERE u.usage_date = ${usageDate}) AS chatbot_today,
          SUM(u.remote_count) FILTER (WHERE u.usage_date = ${usageDate}) AS remote_today
        FROM member_daily_usage u JOIN selected USING (solved_ac_id)
        GROUP BY u.solved_ac_id
      ), member_tokens AS (
        SELECT t.solved_ac_id,
          SUM(input_tokens + output_tokens) FILTER (WHERE usage_date = ${usageDate}) AS tokens_today,
          SUM(input_tokens + output_tokens) FILTER (WHERE ${last30Days}) AS tokens_30d,
          SUM(input_tokens + output_tokens) AS tokens_total,
          SUM(input_tokens) FILTER (WHERE ${last30Days}) AS input_30d,
          SUM(output_tokens) FILTER (WHERE ${last30Days}) AS output_30d
        FROM member_daily_token_usage t JOIN selected USING (solved_ac_id)
        GROUP BY t.solved_ac_id
      )
      SELECT (SELECT COUNT(*)::int FROM matches) AS matches,
        COALESCE(jsonb_agg(jsonb_build_object(
          'id', selected.solved_ac_id::text, 'handle', handle, 'tier', tier, 'isAdmin', is_admin,
          'createdAt', created_at, 'lastLoginAt', last_login_at, 'dailyLimit', daily_limit,
          'chatbotToday', COALESCE(chatbot_today, 0), 'remoteToday', COALESCE(remote_today, 0),
          'chatbotTotal', COALESCE(chatbot_total, 0), 'remoteTotal', COALESCE(remote_total, 0),
          'tokensToday', COALESCE(tokens_today, 0)::text, 'tokens30d', COALESCE(tokens_30d, 0)::text,
          'tokensTotal', COALESCE(tokens_total, 0)::text,
          'inputTokens30d', COALESCE(input_30d, 0)::text, 'outputTokens30d', COALESCE(output_30d, 0)::text
        ) ORDER BY selected.solved_ac_id DESC) FILTER (WHERE selected.solved_ac_id IS NOT NULL), '[]'::jsonb) AS members
      FROM selected LEFT JOIN member_usage USING (solved_ac_id)
      LEFT JOIN member_tokens USING (solved_ac_id)
    `;
    const selectTotals = `
      SELECT ${usageDate}::text AS date, (SELECT COUNT(*)::int FROM members) AS members,
        COALESCE(SUM(chatbot_count), 0) AS chatbot_total, COALESCE(SUM(remote_count), 0) AS remote_total,
        COALESCE(SUM(chatbot_count) FILTER (WHERE usage_date = ${usageDate}), 0) AS chatbot_today,
        COALESCE(SUM(remote_count) FILTER (WHERE usage_date = ${usageDate}), 0) AS remote_today
      FROM member_daily_usage
    `;
    const selectTokens = `
      WITH models AS (
        SELECT model, SUM(input_tokens) AS input, SUM(cached_input_tokens) AS cached,
          SUM(output_tokens) AS output, SUM(measured_requests) AS requests
        FROM member_daily_token_usage WHERE ${last30Days}
        GROUP BY model
      )
      SELECT
        COALESCE(SUM(input_tokens + output_tokens) FILTER (WHERE usage_date = ${usageDate}), 0)::text AS today,
        COALESCE(SUM(input_tokens + output_tokens) FILTER (WHERE ${last30Days}), 0)::text AS "last30Days",
        COALESCE(SUM(input_tokens + output_tokens), 0)::text AS total,
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('model', model, 'input', input::text,
          'cached', cached::text, 'output', output::text, 'requests', requests::text)
          ORDER BY input + output DESC, model), '[]'::jsonb) FROM models) AS models
      FROM member_daily_token_usage
    `;
    const [list, totals, tokens] = await Promise.all([
      db.query(selectMembers, [search, pageSize, (page - 1) * pageSize]),
      db.query(selectTotals),
      db.query(selectTokens),
    ]);
    return reply({ ...list.rows[0], totals: totals.rows[0], tokens: tokens.rows[0], page, pageSize });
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
