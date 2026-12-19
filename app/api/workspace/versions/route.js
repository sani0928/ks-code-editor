import { getDb } from '../../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { readJson } from '../../../../lib/requestJson.js';
import { fitsCloudWorkspace, normalizeWorkspace, workspaceMaxBytes } from '../../../../lib/workspaceSnapshot.js';
import { matchesProof, restoreProof } from '../../../../lib/workspaceProof.js';

const reply = (payload, status = 200) => Response.json(payload, { status, headers: privateHeaders });

async function versions(request) {
  try {
    const member = await getSessionUser(request);
    if (!member) return reply({ error: '로그인이 필요해요.' }, 401);
    const id = member.solved_ac_id;
    const params = new URL(request.url).searchParams;
    if (params.get('memberId') !== String(id)) return reply({ error: '계정이 변경됐어요.' }, 403);
    if (request.method === 'POST') {
      const { status, value } = await readJson(request, workspaceMaxBytes);
      if (status) return reply({ error: '보관할 작업의 크기와 형식을 확인해 주세요.' }, status);
      const snapshot = normalizeWorkspace(value?.snapshot);
      if (!snapshot || !fitsCloudWorkspace(snapshot, id, value.restoreProof)) return reply({ error: '보관할 수 없는 작업이에요.' }, 400);
      const proof = restoreProof(id, snapshot);
      if (proof && !matchesProof(proof, value.restoreProof)) return reply({ error: '기존 저장 기록을 확인할 수 없어요.' }, 400);
      await getDb().query('SELECT keep_workspace_version($1, $2, $3)', [id, JSON.stringify(snapshot),
        value.beforeRestore ? '복원 직전' : '직접 보관']);
      return reply({ memberId: id });
    }
    if (params.has('id')) {
      const key = params.get('id');
      if (!/^[1-9]\d{0,18}$/.test(key)) return reply({ error: '잘못된 버전이에요.' }, 400);
      const { rows: [row] } = await getDb().query(
        'SELECT snapshot FROM workspace_versions WHERE solved_ac_id = $1 AND id = $2', [id, key]);
      if (!row) return reply({ error: '더 이상 보관하지 않는 버전이에요.' }, 404);
      const snapshot = normalizeWorkspace(row.snapshot);
      if (!snapshot) throw new Error();
      return reply({ memberId: id, snapshot, restoreProof: restoreProof(id, snapshot) });
    }
    const { rows } = await getDb().query(`
      SELECT id::text AS key, created_at AS time, reason, snapshot #>> '{problem,problemId}' AS problem
      FROM workspace_versions WHERE solved_ac_id = $1 ORDER BY id DESC LIMIT 20`, [id]);
    return reply({ memberId: id, versions: rows });
  } catch {
    return reply({ error: '클라우드 이력에 연결하지 못했어요.' }, 503);
  }
}

export const GET = versions;
export function POST(request) {
  if (!isSameOrigin(request)) return reply({ error: '요청 출처를 확인할 수 없어요.' }, 403);
  return versions(request);
}
