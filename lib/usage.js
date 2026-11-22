import { getDb } from './db.js';

export const usageDate = "(statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date";
const nextReset = `((${usageDate} + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`;

export async function getDailyUsage(memberId) {
  const { rows: [row] } = await getDb().query(`
    SELECT m.daily_limit AS "limit",
      COALESCE(u.chatbot_count, 0) AS used,
      ${nextReset} AS "resetsAt"
    FROM members m
    LEFT JOIN member_daily_usage u ON u.solved_ac_id = m.solved_ac_id AND u.usage_date = ${usageDate}
    WHERE m.solved_ac_id = $1
  `, [memberId]);
  if (!row) return null;

  return { ...row, remaining: Math.max(0, row.limit - row.used) };
}

export async function reserveChatbotUsage(memberId) {
  const { rows: [result] } = await getDb().query(`
    WITH member AS (
      SELECT solved_ac_id, daily_limit FROM members WHERE solved_ac_id = $1 FOR SHARE
    ), reserved AS (
      INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, chatbot_count)
      SELECT solved_ac_id, ${usageDate}, 1
      FROM member WHERE daily_limit > 0
      ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
      SET chatbot_count = usage.chatbot_count + 1
      WHERE usage.chatbot_count < (SELECT daily_limit FROM member)
      RETURNING 1
    )
    SELECT daily_limit, ${nextReset} AS "resetsAt", EXISTS(SELECT 1 FROM reserved) AS allowed FROM member
  `, [memberId]);
  return result ?? { allowed: false, daily_limit: 0 };
}

export async function recordRemoteUsage(memberId) {
  await getDb().query(`
    INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, remote_count)
    VALUES ($1, ${usageDate}, 1)
    ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
    SET remote_count = usage.remote_count + 1
  `, [memberId]);
}

export function quotaMessage(limit) {
  if (limit === 0) return '이 계정의 챗봇 한도가 0회로 설정되어 있습니다.';
  return `오늘의 챗봇 한도(${limit}회)에 도달했습니다. 한국 시간 자정에 다시 이용할 수 있습니다.`;
}
