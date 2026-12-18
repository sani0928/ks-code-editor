import {
  consumeAuthReceipt, deleteMemberSession, getAuthConfig, getSessionUser, isSameOrigin, privateHeaders, touchMemberSession,
} from '../../../../lib/memberAuth.js';
import { recordVisit } from '../../../../lib/monitoringEvents.js';

function reply(config, member, cookie, bootRequest) {
  const headers = new Headers(privateHeaders);
  if (cookie) headers.set('Set-Cookie', cookie);
  return Response.json({
    authEvent: bootRequest && consumeAuthReceipt(bootRequest, config, member, headers),
    loginAvailable: Boolean(config),
    serverNow: member?.server_now,
    user: member ? {
      id: String(member.solved_ac_id), handle: member.handle, isAdmin: member.is_admin === true, expiresAt: member.expires_at,
    } : null,
  }, { headers });
}

export async function GET(request) {
  try {
    const config = getAuthConfig();
    return reply(config, await getSessionUser(request, config), null, request);
  } catch {
    return unavailable();
  }
}

function expectedMember(request, config) {
  const id = request.headers.get('x-member-id');
  return isSameOrigin(request, config) && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n ? id : null;
}

function forbidden() {
  return Response.json({ error: '요청 출처와 계정을 확인해 주세요.' }, { status: 403, headers: privateHeaders });
}

export async function POST(request) {
  const config = getAuthConfig();
  if (!config) return unavailable();
  const id = expectedMember(request, config);
  if (!id) return forbidden();
  try {
    const session = await touchMemberSession(request, config, id);
    if (!session) return reply(config, null);
    if (!session.member.is_admin) await recordVisit(id);
    return reply(config, session.member, session.cookie);
  } catch {
    return unavailable();
  }
}

export async function DELETE(request) {
  const config = getAuthConfig();
  if (!config) return unavailable();
  const id = expectedMember(request, config);
  if (!id) return forbidden();
  try {
    const headers = new Headers(privateHeaders);
    for (const cookie of await deleteMemberSession(request, config, id)) headers.append('Set-Cookie', cookie);
    return new Response(null, { status: 204, headers });
  } catch {
    return unavailable();
  }
}

function unavailable() {
  return Response.json({ error: '로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, {
    status: 503, headers: privateHeaders,
  });
}
