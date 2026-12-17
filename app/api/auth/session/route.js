import { deleteMemberSession, getAuthConfig, getSessionUser, privateHeaders } from '../../../../lib/memberAuth.js';
import { recordVisit } from '../../../../lib/monitoringEvents.js';

export async function GET(request) {
  try {
    const config = getAuthConfig();
    const member = await getSessionUser(request, config);
    if (member && !member.is_admin) await recordVisit(member.solved_ac_id);
    return Response.json({
      loginAvailable: Boolean(config),
      user: member ? { id: member.solved_ac_id, handle: member.handle, isAdmin: member.is_admin === true, expiresAt: member.expires_at } : null,
    }, { headers: privateHeaders });
  } catch {
    return unavailable();
  }
}

export async function DELETE(request) {
  const config = getAuthConfig();
  if (!config) return unavailable();
  if (request.headers.get('origin') !== config.origin) {
    return Response.json({ error: '로그아웃 요청을 확인하지 못했습니다.' }, { status: 403, headers: privateHeaders });
  }
  try {
    const cookie = await deleteMemberSession(request, config);
    return new Response(null, { status: 204, headers: { ...privateHeaders, 'Set-Cookie': cookie } });
  } catch {
    return unavailable();
  }
}

function unavailable() {
  return Response.json({ error: '로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, {
    status: 503, headers: privateHeaders,
  });
}
