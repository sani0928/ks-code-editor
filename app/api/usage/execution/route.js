import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { recordPythonUsage } from '../../../../lib/usage.js';

export async function POST(request) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403, headers: privateHeaders });
  try {
    const member = await getSessionUser(request);
    await recordPythonUsage(member?.solved_ac_id);
    return new Response(null, { status: 204, headers: privateHeaders });
  } catch {
    return new Response(null, { status: 503, headers: privateHeaders });
  }
}
