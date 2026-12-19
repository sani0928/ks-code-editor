import { getDb } from './db.js';

export const usageDate = "(statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date";
const nextReset = `((${usageDate} + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`;
const aiUsage = {
  chatbot: { count: 'chatbot_count', tokens: 'member_daily_token_usage' },
  recommendation: { count: 'recommendation_count', tokens: 'member_daily_recommendation_token_usage' },
  evaluation: { count: 'evaluation_count', tokens: 'member_daily_evaluation_token_usage' },
  counterexample: { count: 'counterexample_count', tokens: 'member_daily_counterexample_token_usage' },
};
const usedBy = alias => Object.values(aiUsage).map(({ count }) => alias + '.' + count).join(' + ');

export async function getDailyUsage(memberId) {
  const { rows: [row] } = await getDb().query(`
    SELECT m.daily_limit AS "limit",
      COALESCE(${usedBy('u')}, 0) AS used,
      ${nextReset} AS "resetsAt"
    FROM members m
    LEFT JOIN member_daily_usage u ON u.solved_ac_id = m.solved_ac_id AND u.usage_date = ${usageDate}
    WHERE m.solved_ac_id = $1
  `, [memberId]);
  if (!row) return null;

  return { ...row, remaining: Math.max(0, row.limit - row.used) };
}

export async function reserveAiUsage(memberId, feature) {
  const count = aiUsage[feature].count;
  const { rows: [result] } = await getDb().query(`
    WITH member AS (
      SELECT solved_ac_id, daily_limit FROM members WHERE solved_ac_id = $1 FOR SHARE
    ), reserved AS (
      INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, ${count})
      SELECT solved_ac_id, ${usageDate}, 1
      FROM member WHERE daily_limit > 0
      ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
      SET ${count} = usage.${count} + 1
      WHERE ${usedBy('usage')} < (SELECT daily_limit FROM member)
      RETURNING 1
    )
    SELECT daily_limit, ${usageDate}::text AS "usageDate", ${nextReset} AS "resetsAt",
      EXISTS(SELECT 1 FROM reserved) AS allowed FROM member
  `, [memberId]);
  return result ?? { allowed: false, daily_limit: 0 };
}

export async function recordAiTokens(memberId, feature, date, model, usage) {
  const table = aiUsage[feature].tokens;
  const { input_tokens: input, output_tokens: output, input_token_details: details } = usage;
  const valid = count => Number.isSafeInteger(count) && count >= 0;
  if (!valid(input) || !valid(output) || (!input && !output)) return;
  const cached = valid(details?.cache_read) ? Math.min(input, details.cache_read) : 0;
  await getDb().query(`
    INSERT INTO ${table} AS usage
      (solved_ac_id, usage_date, model, input_tokens, cached_input_tokens, output_tokens, measured_requests)
    VALUES ($1, $2::date, $3, $4, $5, $6, 1)
    ON CONFLICT (solved_ac_id, usage_date, model) DO UPDATE
    SET input_tokens = usage.input_tokens + EXCLUDED.input_tokens,
        cached_input_tokens = usage.cached_input_tokens + EXCLUDED.cached_input_tokens,
        output_tokens = usage.output_tokens + EXCLUDED.output_tokens,
        measured_requests = usage.measured_requests + 1
  `, [memberId, date, model, input, cached, output]);
}

export async function recordRemoteUsage(memberId) {
  await getDb().query(`
    INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, remote_count)
    VALUES ($1, ${usageDate}, 1)
    ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
    SET remote_count = usage.remote_count + 1
  `, [memberId]);
}

export async function recordPythonUsage(memberId) {
  if (!memberId) {
    await getDb().query(`
      INSERT INTO guest_daily_code_usage AS usage (usage_date, python_count)
      VALUES (${usageDate}, 1)
      ON CONFLICT (usage_date) DO UPDATE
      SET python_count = usage.python_count + 1
    `);
    return;
  }

  await getDb().query(`
    INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, python_count)
    VALUES ($1, ${usageDate}, 1)
    ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
    SET python_count = usage.python_count + 1
  `, [memberId]);
}

export function quotaMessage(limit) {
  if (limit === 0) return '이 계정의 AI 사용 한도가 0회로 설정되어 있습니다.';
  return `오늘의 AI 사용 한도(${limit}회)에 도달했습니다. 자정에 다시 이용할 수 있습니다.`;
}
