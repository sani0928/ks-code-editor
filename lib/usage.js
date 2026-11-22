import { getDb } from './db.js';

export const usageDate = "(statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date";

export async function reserveUsage(memberId, kind) {
  const { rows: [result] } = await getDb().query(`
    WITH member AS (
      SELECT solved_ac_id, daily_limit FROM members WHERE solved_ac_id = $1 FOR SHARE
    ), reserved AS (
      INSERT INTO member_daily_usage AS usage (solved_ac_id, usage_date, chatbot_count, remote_count)
      SELECT solved_ac_id, ${usageDate}, ($2 = 'chatbot')::int, ($2 = 'remote')::int
      FROM member WHERE daily_limit > 0
      ON CONFLICT (solved_ac_id, usage_date) DO UPDATE
      SET chatbot_count = usage.chatbot_count + EXCLUDED.chatbot_count,
          remote_count = usage.remote_count + EXCLUDED.remote_count
      WHERE usage.chatbot_count + usage.remote_count < (SELECT daily_limit FROM member)
      RETURNING 1
    )
    SELECT daily_limit, EXISTS(SELECT 1 FROM reserved) AS allowed FROM member
  `, [memberId, kind]);
  return result ?? { allowed: false, daily_limit: 0 };
}

export function quotaMessage(limit) {
  return `오늘의 챗봇·원격 실행 한도(${limit}회)에 도달했습니다. 한국 시간 자정에 다시 이용할 수 있습니다.`;
}
