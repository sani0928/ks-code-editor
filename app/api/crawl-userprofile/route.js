import { convertTierLevel } from '../../../lib/utils.js';
import { fetchSolvedAc } from '../../../lib/solvedAc.js';
import { getSessionUser, privateHeaders, updateMemberTier } from '../../../lib/memberAuth.js';
import { publicProfile } from '../../../lib/publicProfile.js';

async function optionalData(path, signal) {
  try {
    const response = await fetchSolvedAc(path, signal);
    return response?.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function GET(request) {
  let member;
  try {
    member = await getSessionUser(request);
  } catch {
    return Response.json({ error: '로그인 상태를 확인하지 못했습니다.' }, { status: 503, headers: privateHeaders });
  }
  if (!member) {
    return Response.json({ error: 'solved.ac로 로그인해 주세요.' }, { status: 401, headers: privateHeaders });
  }
  try {
    const response = await fetchSolvedAc(`users/${encodeURIComponent(member.handle)}?lang=ko`, request.signal);
    if (!response) {
      return Response.json({ error: '프로필을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503, headers: privateHeaders });
    }
    if (!response.ok) {
      const notFound = response.status === 404;
      return Response.json({
        error: notFound ? 'solved.ac 프로필을 찾지 못했습니다.' : 'solved.ac 프로필 조회에 실패했습니다.',
      }, { status: notFound ? 404 : 502, headers: privateHeaders });
    }
    const userData = await response.json();
    if (String(userData?.id) !== member.solved_ac_id
      || typeof userData?.handle !== 'string' || userData.handle.toLowerCase() !== member.handle.toLowerCase()) {
      return Response.json({ error: 'solved.ac 프로필을 확인하지 못했습니다. 다시 로그인해 주세요.' }, { status: 502, headers: privateHeaders });
    }

    const level = userData.tier === null ? 0 : userData.tier;
    const tierNumber = Number.isInteger(level) && level >= 0 && level <= 31 ? level : null;
    if (tierNumber != null && tierNumber !== member.tier) await updateMemberTier(member, tierNumber);
    const userPath = `users/${encodeURIComponent(member.handle)}`;
    // KST day boundaries are stable year-round.
    const today = Date.now() + 9 * 60 * 60 * 1000;
    const dates = Array.from({ length: 7 }, (_, i) => new Date(today - (6 - i) * 86400000).toISOString().slice(0, 10));
    const activityQuery = new URLSearchParams({ from: dates[0], to: dates.at(-1) });
    const [activity, feed] = await Promise.all([
      optionalData(`${userPath}/activity/days?${activityQuery}`, request.signal),
      optionalData(`${userPath}/activity/feed?limit=25`, request.signal),
    ]);
    return Response.json({
      success: true,
      memberId: member.solved_ac_id,
      profileInfo: {
        ...publicProfile(userData, dates, activity, feed),
        tierNumber, tier: convertTierLevel(tierNumber),
      },
    }, { headers: privateHeaders });
  } catch (error) {
    console.error('Solved.ac profile lookup failed', error.name);
    return Response.json(
      { error: 'solved.ac에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 502, headers: privateHeaders }
    );
  }
}

