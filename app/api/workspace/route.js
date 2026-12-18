import { createHmac, timingSafeEqual } from 'node:crypto';
import { getDb } from '../../../lib/db.js';
import { getAuthConfig, getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { readJson } from '../../../lib/requestJson.js';
import { fitsWorkspaceFiles, normalizeWorkspace, workspaceMaxBytes, workspaceMaxFiles } from '../../../lib/workspaceSnapshot.js';

function reply(payload, status = 200) {
  return Response.json(payload, { status, headers: privateHeaders });
}

// Only the exact legacy snapshot previously stored for this account may
// cross the new-file limit after replacement. Revision checks still apply.
function restoreProof(id, snapshot) {
  if (!snapshot || fitsWorkspaceFiles(snapshot)) return undefined;
  // Preserve proofs for pre-batch history, which had no empty test collection.
  const { testCases, ...legacy } = snapshot;
  return createHmac('sha256', getAuthConfig().clientSecret)
    .update(JSON.stringify(['ks-code-editor:workspace-restore:v1', id, Object.keys(testCases).length ? snapshot : legacy]))
    .digest('base64url');
}

function matchesProof(expected, supplied) {
  return expected && typeof supplied === 'string' && /^[\w-]{43}$/.test(supplied)
    && timingSafeEqual(Buffer.from(expected), Buffer.from(supplied));
}

async function loadWorkspace(id) {
  const { rows: [workspace] } = await getDb().query(
    'SELECT snapshot, revision FROM member_workspaces WHERE solved_ac_id = $1', [id],
  );
  if (!workspace) return { snapshot: null, revision: 0 };
  const snapshot = normalizeWorkspace(workspace.snapshot);
  if (!snapshot) throw new Error('Invalid saved workspace');
  return { revision: workspace.revision, snapshot, restoreProof: restoreProof(id, snapshot) };
}

export async function GET(request) {
  try {
    const member = await getSessionUser(request);
    if (!member) return reply({ error: 'solved.ac로 로그인해 주세요.' }, 401);
    return reply({ memberId: member.solved_ac_id, ...await loadWorkspace(member.solved_ac_id) });
  } catch {
    return reply({ error: '저장된 작업을 불러오지 못했습니다.' }, 503);
  }
}

export async function PUT(request) {
  if (!isSameOrigin(request)) return reply({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  try {
    const member = await getSessionUser(request);
    if (!member) return reply({ error: 'solved.ac로 로그인해 주세요.' }, 401);
    const { status, value } = await readJson(request, workspaceMaxBytes);
    if (status) return reply({ error: status === 413 ? '작업공간 저장 용량을 초과했습니다.' : '저장 요청을 읽지 못했습니다.' }, status);
    if (value?.memberId !== member.solved_ac_id) return reply({ error: '로그인한 계정이 바뀌었습니다.' }, 403);
    if (!Number.isInteger(value.revision) || value.revision < 0 || value.revision >= 2147483647) {
      return reply({ error: '올바른 작업공간 버전이 필요합니다.' }, 400);
    }
    const snapshot = normalizeWorkspace(value.snapshot);
    if (!snapshot) return reply({ error: '작업공간 형식을 확인해 주세요.' }, 400);
    const proof = restoreProof(member.solved_ac_id, snapshot);
    if (proof) {
      // The conditional UPDATE below still checks this exact revision.
      const existing = value.revision ? await loadWorkspace(member.solved_ac_id) : null;
      if (existing && existing.revision !== value.revision) {
        return reply({ error: '현재 작업과 클라우드 저장본이 다릅니다.', ...existing }, 409);
      }
      const restoring = existing?.snapshot && matchesProof(proof, value.restoreProof);
      if (!restoring && !fitsWorkspaceFiles(snapshot, existing?.snapshot)) {
        return reply({ error: `기본 파일과 보관한 풀이를 합쳐 파일을 최대 ${workspaceMaxFiles}개까지 저장할 수 있어요.` }, 400);
      }
    }
    // Check the raw request before normalization supplies a missing archive.
    // Keep the guard atomic with the revision check, including for a fresh GET by an older tab.
    const writesSolutions = Object.hasOwn(value.snapshot, 'solutions');
    const writesTestCases = Object.hasOwn(value.snapshot, 'testCases');
    const args = [member.solved_ac_id, JSON.stringify(snapshot)];
    const result = value.revision === 0 ? await getDb().query(`
      INSERT INTO member_workspaces (solved_ac_id, snapshot) VALUES ($1, $2)
      ON CONFLICT (solved_ac_id) DO NOTHING RETURNING revision
    `, args) : await getDb().query(`
      UPDATE member_workspaces SET snapshot = $2, revision = revision + 1, updated_at = now()
      WHERE solved_ac_id = $1 AND revision = $3
        AND ($4::boolean OR COALESCE(snapshot->'solutions', '{}'::jsonb) = '{}'::jsonb)
        AND ($5::boolean OR COALESCE(snapshot->'testCases', '{}'::jsonb) = '{}'::jsonb)
      RETURNING revision
    `, [...args, value.revision, writesSolutions, writesTestCases]);
    if (result.rows[0]) return reply({ ...result.rows[0], restoreProof: proof });
    return reply({ error: '현재 작업과 클라우드 저장본이 다릅니다.', ...await loadWorkspace(member.solved_ac_id) }, 409);
  } catch {
    return reply({ error: '작업공간을 저장하지 못했습니다.' }, 503);
  }
}
