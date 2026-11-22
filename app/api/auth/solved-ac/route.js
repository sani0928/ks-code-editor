import { authRedirect, beginOAuth, getAuthConfig, privateHeaders } from '../../../../lib/memberAuth.js';

export async function GET() {
  const config = getAuthConfig();
  if (!config) {
    return Response.json({ error: '현재 solved.ac 로그인을 사용할 수 없습니다.' }, { status: 503, headers: privateHeaders });
  }

  const { authorize, cookie } = beginOAuth(config);
  return authRedirect(authorize, cookie);
}
