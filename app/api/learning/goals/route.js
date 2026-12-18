import { getDb } from '../../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { readJson } from '../../../../lib/requestJson.js';
import { learningVersion } from '../../../../lib/learning.js';
import { defaultGoals, goalWeek, normalizeGoals } from '../../../../lib/learningGoals.js';

const reply = (payload, status = 200) => Response.json(payload, { status, headers: privateHeaders });
const signIn = () => reply({ error: 'solved.ac로 다시 로그인해 주세요.' }, 401);
const invalid = () => reply({ error: '목표 설정과 버전을 확인해 주세요.' }, 400);

function snapshot(memberId, row) {
  return reply({ memberId, version: learningVersion, revision: row?.revision ?? 0,
    settings: row?.settings ?? defaultGoals, notifiedWeek: row?.notified_week ?? null });
}

const fields = 'revision, settings, to_char(notified_week, \'YYYY-MM-DD\') AS notified_week';

export async function GET(request) {
  try {
    const member = await getSessionUser(request);
    if (!member) return signIn();
    const memberId = member.solved_ac_id;
    const result = await getDb().query('SELECT ' + fields + ' FROM learning_goals WHERE solved_ac_id = $1', [memberId]);
    return snapshot(memberId, result.rows[0]);
  } catch {
    return reply({ error: '목표 설정을 불러오지 못했습니다.' }, 503);
  }
}

export async function PUT(request) {
  if (!isSameOrigin(request)) return reply({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  try {
    const member = await getSessionUser(request);
    if (!member) return signIn();
    const memberId = member.solved_ac_id;
    const { value: body, status } = await readJson(request, 2048);
    if (status) return reply({ error: '목표 설정을 읽을 수 없습니다.' }, status);
    if (body?.memberId !== memberId) return reply({ error: '로그인 계정이 변경되었습니다.' }, 403);
    const { kind, revision, value, version } = body;
    if (version !== learningVersion || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) return invalid();
    const db = getDb();
    if (kind === 'notice') {
      // Claim display once per account and KST week, without changing the settings revision.
      if (value !== goalWeek().weekStart) return invalid();
      const result = await db.query(`
        UPDATE learning_goals SET notified_week = $3::date
        WHERE solved_ac_id = $1 AND revision = $2 AND (notified_week IS NULL OR notified_week < $3::date)
          AND settings @> '{"enabled":true,"notificationsEnabled":true}'::jsonb
        RETURNING revision
      `, [memberId, revision, value]);
      return reply({ memberId, claimed: result.rows.length === 1 });
    }
    const settings = normalizeGoals(value);
    if (kind !== 'settings' || !settings) return invalid();
    const params = [memberId, JSON.stringify(settings)];
    const result = revision === 0 ? await db.query(`
      INSERT INTO learning_goals (solved_ac_id, settings) VALUES ($1, $2)
      ON CONFLICT DO NOTHING RETURNING ${fields}
    `, params) : await db.query(`
      UPDATE learning_goals SET settings = $2, revision = revision + 1
      WHERE solved_ac_id = $1 AND revision = $3 RETURNING ${fields}
    `, [...params, revision]);
    if (result.rows.length) return snapshot(memberId, result.rows[0]);
    // A successful save with a lost response can be safely retried.
    const current = await db.query(`
      SELECT ${fields} FROM learning_goals WHERE solved_ac_id = $1 AND settings = $2::jsonb
    `, params);
    return current.rows.length ? snapshot(memberId, current.rows[0])
      : reply({ error: '다른 곳에서 목표가 변경됐어요. 최신 설정을 확인해 주세요.' }, 409);
  } catch {
    return reply({ error: '목표 설정을 저장하지 못했습니다.' }, 503);
  }
}
