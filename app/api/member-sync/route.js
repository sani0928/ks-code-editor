import { getDb } from '../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { readJson } from '../../../lib/requestJson.js';
import { validPresets } from '../../../lib/userCodePresets.js';
import { validExams } from '../../../lib/mockExam.js';
import { validEvaluations } from '../../../lib/storage.js';
import { validSharedCases } from '../../../lib/sharedCases.js';
import { validHints, validRecommendations } from '../../../lib/chatSync.js';
import { hasSolvesGrant } from '../../../lib/solvesGrant.js';

function validPreferences(p) {
  return p && Object.keys(p).length === 4 && ['enabled', 'snippetsEnabled', 'vim'].every(k => typeof p[k] === 'boolean')
    && ['', 'Python', 'JavaScript', 'C', 'C++', 'Java'].includes(p.language);
}

const validators = { preferences: validPreferences, presets: validPresets, exams: validExams,
  hints: validHints, recommendations: validRecommendations, evaluations: validEvaluations, counterexamples: validSharedCases };
const reply = (data, status = 200) => Response.json(data, { status, headers: privateHeaders });
const invalid = () => reply({ error: '동기화할 데이터 형식을 확인해 주세요.' }, 400);

async function sync(request, writing) {
  try {
    if (writing && !isSameOrigin(request)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403);
    const member = await getSessionUser(request);
    if (!member) return reply({ error: '로그인이 필요합니다.' }, 401);
    const memberId = member.solved_ac_id;
    const params = new URL(request.url).searchParams;
    const kind = params.get('kind');
    if (params.get('memberId') !== memberId) return reply({ error: '계정이 변경되었습니다.' }, 403);
    const db = getDb();
    if (request.method === 'DELETE' && kind === 'chats') {
      await db.query(`
        INSERT INTO member_sync_documents (solved_ac_id,kind,content)
        VALUES ($1,'hints',NULL),($1,'recommendations',NULL)
        ON CONFLICT (solved_ac_id,kind) DO UPDATE SET content=NULL,
          revision=member_sync_documents.revision+1, updated_at=now()`, [memberId]);
      return reply({ memberId, deleted: true });
    }
    if (request.method === 'DELETE' || !Object.hasOwn(validators, kind)) return invalid();
    if (kind === 'recommendations' && !await hasSolvesGrant(memberId)) {
      return reply({ memberId, disabled: true, revision: 0 });
    }
    if (!writing) {
      const known = Number(params.get('revision') || -1);
      const { rows } = await db.query(`
        SELECT revision, updated_at, CASE WHEN revision <> $3 THEN content END AS value
        FROM member_sync_documents WHERE solved_ac_id=$1 AND kind=$2`,
      [memberId, kind, Number.isSafeInteger(known) && known < 2147483647 && known >= 0 ? known : -1]);
      const row = rows[0] ?? { revision: 0, value: null };
      return reply({ memberId, ...row, unchanged: row.revision === known });
    }
    const body = await readJson(request, 4_000_000);
    if (body.status) return reply({ error: '동기화 용량이나 형식을 확인해 주세요.' }, body.status);
    const { revision, value } = body.value ?? {};
    if (!Number.isInteger(revision) || revision < 0 || revision >= 2147483647 || !validators[kind](value)) return invalid();
    const args = [memberId, kind, value === null ? null : JSON.stringify(value)];
    const { rows } = kind === 'recommendations' ? await db.query(`
      WITH permission AS (
        SELECT solved_ac_id FROM solved_ac_solves_grants WHERE solved_ac_id=$1
          AND (access_expires_at > now() OR refresh_expires_at > now()) FOR SHARE
      )
      INSERT INTO member_sync_documents AS doc (solved_ac_id,kind,content)
      SELECT solved_ac_id,$2,$3 FROM permission
      ON CONFLICT (solved_ac_id,kind) DO UPDATE
        SET content=EXCLUDED.content, revision=doc.revision+1, updated_at=now()
        WHERE doc.revision=$4 RETURNING revision`, [...args, revision])
      : revision === 0 ? await db.query(`
      INSERT INTO member_sync_documents (solved_ac_id, kind, content)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING revision`, args)
      : await db.query(`
      UPDATE member_sync_documents SET content=$3, revision=revision+1, updated_at=now()
      WHERE solved_ac_id=$1 AND kind=$2 AND revision=$4 RETURNING revision`, [...args, revision]);
    return rows.length ? reply({ memberId, revision: rows[0].revision }) : reply({ error: '다른 기기에서 변경됐어요.' }, 409);
  } catch {
    return reply({ error: '동기화 서버에 연결할 수 없어요.' }, 503);
  }
}

export const GET = request => sync(request, false);
export const PUT = request => sync(request, true);
export const DELETE = request => sync(request, true);
