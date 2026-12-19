import { goalWeek, goalProgress } from './learningGoals.js';
import { addDays, kstDate } from './curriculum.js';
import { rewards, growthSummary } from './petGrowth.js';

async function award(db, id, entries) {
  if (!entries.length) return;
  const rows = entries.map(({ kind, period }) => ({ kind, period, xp: rewards[kind].xp, bond: rewards[kind].bond }));
  await db.query(`INSERT INTO pet_rewards (solved_ac_id,kind,period,xp,bond)
    SELECT m.solved_ac_id, r.kind, r.period, r.xp, r.bond FROM members m
    CROSS JOIN jsonb_to_recordset($2::jsonb) AS r(kind text, period date, xp int, bond int)
    WHERE m.solved_ac_id=$1 AND m.tier>0 AND m.pet_started <= r.period + CASE WHEN r.kind='weekly' THEN 6 ELSE 0 END
    ORDER BY r.period, r.kind ON CONFLICT DO NOTHING`, [id, JSON.stringify(rows)]);
}

// Rebuild from persisted days so a late offline activity also fills streak gaps.
export async function syncStudy(db, id, now = Date.now()) {
  const { rows } = await db.query(`SELECT DISTINCT to_char((activity->>'at')::timestamptz
      AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS day
    FROM learning_activities JOIN members USING(solved_ac_id)
    WHERE solved_ac_id=$1 AND tier>0 AND activity->>'kind' IN ('test','review')
      AND (activity->>'at')::timestamptz BETWEEN (pet_started::timestamp AT TIME ZONE 'Asia/Seoul') AND $2::timestamptz`,
  [id, new Date(now).toISOString()]);
  const days = new Set(rows.map(row => row.day));
  const entries = [];
  for (const period of days) {
    entries.push({ kind: 'study', period });
    if (days.has(addDays(period, -1)) && days.has(addDays(period, -2))) entries.push({ kind: 'streak', period });
  }
  await award(db, id, entries);
}

export async function syncWeekly(db, id, external, now = Date.now()) {
  if (!external.solves?.length) return;
  const { weekStart } = goalWeek(now);
  const entries = [];
  for (const period of [addDays(weekStart, -7), weekStart]) {
    const [goal] = (await db.query(`SELECT target FROM pet_goal_history WHERE solved_ac_id=$1
      AND week_start <= $2 ORDER BY week_start DESC LIMIT 1`, [id, period])).rows;
    if (!goal?.target) continue;
    const end = Date.parse(addDays(period, 7) + 'T00:00:00+09:00') - 1;
    const progress = goalProgress({ enabled: true, weeklyTarget: goal.target }, {}, external, Math.min(now, end));
    if (progress.solvedCount >= goal.target) entries.push({ kind: 'weekly', period });
  }
  await award(db, id, entries);
}

export function pat(db, id, now = Date.now()) {
  return award(db, id, [{ kind: 'pat', period: kstDate(now) }]);
}

export async function getGrowth(db, id) {
  const { rows } = await db.query(`SELECT kind, to_char(period,'YYYY-MM-DD') AS period,xp,bond,
    sum(xp) OVER () AS total, sum(bond) OVER () AS affinity FROM pet_rewards
    WHERE solved_ac_id=$1 ORDER BY period DESC, kind LIMIT 12`, [id]);
  return growthSummary(Number(rows[0]?.total ?? 0), Number(rows[0]?.affinity ?? 0),
    rows.map(({ kind, period, xp, bond }) => ({ kind, period, xp, bond })));
}
