import { getSessionUser, privateHeaders } from '../../../lib/memberAuth.js';
import { getDailyUsage } from '../../../lib/usage.js';

function reply(payload, status = 200) {
  return Response.json(payload, { status, headers: privateHeaders });
}

export async function GET(request) {
  try {
    const member = await getSessionUser(request);
    if (member) {
      const usage = await getDailyUsage(member.solved_ac_id);
      if (usage) return reply({ memberId: member.solved_ac_id, ...usage });
    }
    return reply({ error: 'solved.ac로 로그인해 주세요.' }, 401);
  } catch {
    return reply({ error: '오늘 사용량을 불러오지 못했습니다.' }, 503);
  }
}
