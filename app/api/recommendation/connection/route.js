import { getAuthConfig, getSessionUser, privateHeaders } from '../../../../lib/memberAuth.js';
import { getSolvesAccess, hasSolvesGrant } from '../../../../lib/solvesGrant.js';
import { solveStatuses } from '../../../../lib/solveCache.js';

export async function GET(request) {
  const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
  const config = getAuthConfig();
  try {
    const member = await getSessionUser(request, config);
    if (!member) return json({ error: 'solved.ac로 로그인해 주세요.' }, 401);
    const params = new URL(request.url).searchParams;
    const problemId = params.get('problemId');
    if (problemId !== null || params.has('ids')) {
      const ids = [...new Set((problemId ?? params.get('ids')).split(','))];
      if (ids.length > 24 || ids.some(id => !/^[1-9]\d{0,8}$/.test(id))) return json({ error: '올바른 백준 문제 번호를 입력하세요.' }, 400);
      const access = await getSolvesAccess(member.solved_ac_id, config, request.signal);
      if (!access) return json({ connected: false });
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10500)]);
      const result = await solveStatuses(member.solved_ac_id, access, ids, signal, params.get('mode'));
      if (!result) return json({ connected: false });
      const status = result.statuses[problemId];
      return json({ memberId: member.solved_ac_id, connected: true, ...result, status: status === 'none' ? null : status });
    }
    return json({ connected: await hasSolvesGrant(member.solved_ac_id) });
  } catch {
    return json({ error: '풀이 기록 연결을 확인하지 못했습니다.' }, 503);
  }
}
