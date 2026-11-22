import {
  authRedirect, clearOAuth, createMemberSession, getAuthConfig, isSolvedAcIdentity, privateHeaders, verifyOAuth,
} from '../../../../../lib/memberAuth.js';
import { fetchSolvedAc } from '../../../../../lib/solvedAc.js';

export async function GET(request) {
  const config = getAuthConfig();
  if (!config) {
    return Response.json({ error: '현재 solved.ac 로그인을 사용할 수 없습니다.' }, { status: 503, headers: privateHeaders });
  }

  const params = new URL(request.url).searchParams;
  const home = new URL('/', config.origin);
  const finish = (result, ...cookies) => {
    home.searchParams.set('auth', result);
    return authRedirect(home, ...cookies);
  };
  const verifier = verifyOAuth(request, config, params.get('state'));
  if (!verifier) return finish('invalid');

  const clear = clearOAuth(config);
  if (params.get('error') === 'access_denied') return finish('cancelled', clear);
  const code = params.get('code');
  if (!code || params.has('error')) return finish('failed', clear);

  try {
    const tokenResponse = await fetchSolvedAc('oauth/token', request.signal, {
      form: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: config.redirectUri,
      }),
    });
    if (!tokenResponse?.ok) return finish('failed', clear);
    const { access_token: accessToken } = await tokenResponse.json();
    if (typeof accessToken !== 'string' || !accessToken) return finish('failed', clear);

    const profileResponse = await fetchSolvedAc('me', request.signal, { accessToken });
    if (!profileResponse?.ok) return finish('failed', clear);
    const profile = await profileResponse.json();
    if (!isSolvedAcIdentity(profile)) return finish('failed', clear);

    const session = await createMemberSession(request, config, profile);
    return finish('success', clear, session);
  } catch (error) {
    console.error('solved.ac sign-in failed', error.name);
    return finish('failed', clear);
  }
}
