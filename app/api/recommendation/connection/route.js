import { getAuthConfig, getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { disconnectSolvesGrant, getSolvesAccess, hasSolvesGrant } from '../../../../lib/solvesGrant.js';
import { getBojProblem } from '../../../../lib/solvedAc.js';

async function respond(request, disconnect = false) {
  const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
  const config = getAuthConfig();
  if (disconnect && !isSameOrigin(request, config)) return json({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  try {
    const member = await getSessionUser(request, config);
    if (!member) return json({ error: 'solved.ac로 로그인해 주세요.' }, 401);
    if (disconnect) {
      const revoked = await disconnectSolvesGrant(member.solved_ac_id, config);
      return json({ connected: false, revocationPending: revoked === false });
    }
    const problemId = new URL(request.url).searchParams.get('problemId');
    if (problemId !== null) {
      if (!/^[1-9]\d{0,8}$/.test(problemId)) return json({ error: '올바른 백준 문제 번호를 입력하세요.' }, 400);
      if (!await hasSolvesGrant(member.solved_ac_id)) return json({ connected: false });
      const access = await getSolvesAccess(member.solved_ac_id, config, request.signal);
      if (!access) return json({ connected: false });
      const problem = await getBojProblem(problemId, request.signal, access.token);
      return json({ memberId: member.solved_ac_id, connected: true, status: problem?.userStatus });
    }
    return json({ connected: await hasSolvesGrant(member.solved_ac_id) });
  } catch {
    return json({ error: '풀이 기록 연결을 확인하지 못했습니다.' }, 503);
  }
}

export const GET = request => respond(request);
export const DELETE = request => respond(request, true);
