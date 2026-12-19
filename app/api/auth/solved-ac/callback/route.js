import {
  authRedirect, clearOAuth, createMemberSession, getAuthConfig, getSessionUser, isSolvedAcIdentity, privateHeaders, verifyOAuth,
} from '../../../../../lib/memberAuth.js';
import { fetchSolvedAc } from '../../../../../lib/solvedAc.js';
import { saveSolvesGrant } from '../../../../../lib/solvesGrant.js';
import { isLiveHost } from '../../../../../lib/publicSite.js';

export async function GET(request) {
  const config = getAuthConfig();
  if (!config) {
    return Response.json({ error: '현재 solved.ac 로그인을 사용할 수 없습니다.' }, { status: 503, headers: privateHeaders });
  }

  const params = new URL(request.url).searchParams;
  const home = new URL('/', config.origin);
  const flow = verifyOAuth(request, config, params.get('state'));
  const finish = (result, ...cookies) => {
    home.searchParams.set(flow?.recommendation ? 'recommendation' : 'auth', result);
    return authRedirect(home, ...cookies);
  };
  if (!flow) return finish('invalid');

  const clear = clearOAuth(config);
  if (params.get('error') === 'access_denied') return finish('cancelled', clear);
  const code = params.get('code');
  if (!code || params.has('error')) return finish('failed', clear);

  try {
    if (flow.memberId && String((await getSessionUser(request, config))?.solved_ac_id) !== flow.memberId) {
      return finish('login', clear);
    }
    const tokenResponse = await fetchSolvedAc('oauth/token', request.signal, {
      form: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: flow.verifier,
        redirect_uri: config.redirectUri,
      }),
    });
    if (!tokenResponse?.ok) return finish('failed', clear);
    const tokens = await tokenResponse.json();
    const { access_token: accessToken } = tokens;
    if (typeof accessToken !== 'string' || !accessToken) return finish('failed', clear);

    const profileResponse = await fetchSolvedAc('me', request.signal, { accessToken });
    if (!profileResponse?.ok) return finish('failed', clear);
    const profile = await profileResponse.json();
    if (!isSolvedAcIdentity(profile)) return finish('failed', clear);
    if (flow.memberId) {
      if (String(profile.id) !== flow.memberId) return finish('wrong-account', clear);
      const saved = await saveSolvesGrant(flow.memberId, config, tokens);
      return finish(saved ? 'connected' : 'missing-scope', clear);
    }

    const track = isLiveHost(new URL(config.origin).host) && Boolean(process.env.NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID);
    const session = await createMemberSession(request, config, profile, track);
    if (flow.connectSolves) {
      let connection;
      try {
        const saved = await saveSolvesGrant(String(profile.id), config, tokens);
        connection = saved ? 'connected' : 'missing-scope';
      } catch (error) {
        console.error('solved.ac solves grant storage failed', error.name);
        connection = 'connection-failed';
      }
      if (flow.recommendation) return finish(connection, clear, ...session);
      if (connection !== 'connected') home.searchParams.set('solves', connection);
    }
    return finish('success', clear, ...session);
  } catch (error) {
    console.error('solved.ac sign-in failed', error.name);
    return finish('failed', clear);
  }
}
