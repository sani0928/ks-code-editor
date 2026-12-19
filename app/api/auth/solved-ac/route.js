import { authRedirect, beginOAuth, editorOrigin, getAuthConfig, getSessionUser, privateHeaders } from '../../../../lib/memberAuth.js';

export async function GET(request) {
  const config = getAuthConfig();
  if (!config) {
    return Response.json({ error: '현재 solved.ac 로그인을 사용할 수 없습니다.' }, { status: 503, headers: privateHeaders });
  }

  let memberId = null;
  const purpose = request ? new URL(request.url).searchParams.get('purpose') : null;
  // Set the host-only flow cookie on the callback host before leaving for solved.ac.
  if (request && editorOrigin(request, config) !== config.origin) {
    const start = new URL('/api/auth/solved-ac', config.origin);
    if (['solves', 'recommendation', 'profile'].includes(purpose)) start.searchParams.set('purpose', purpose);
    return authRedirect(start);
  }
  if (purpose === 'solves') {
    try {
      memberId = (await getSessionUser(request, config))?.solved_ac_id;
    } catch {
      return Response.json({ error: '로그인 상태를 확인하지 못했습니다.' }, { status: 503, headers: privateHeaders });
    }
    if (!memberId) return authRedirect(new URL('/?recommendation=login', config.origin));
  }
  const { authorize, cookie } = beginOAuth(config, {
    memberId, recommendation: purpose === 'recommendation', profileOnly: purpose === 'profile',
  });
  return authRedirect(authorize, cookie);
}
