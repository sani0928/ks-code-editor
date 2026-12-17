import { getSessionUser, isSameOrigin, privateHeaders } from '../../../../lib/memberAuth.js';
import { readJson } from '../../../../lib/requestJson.js';
import { recordEvent } from '../../../../lib/monitoringEvents.js';

const reply = status => new Response(null, { status, headers: privateHeaders });

export async function POST(request) {
  if (!isSameOrigin(request)) return reply(403);
  const { value, status } = await readJson(request, 256);
  if (status) return reply(status);
  const { requestId, outcome, elapsedMs } = value ?? {};
  if (typeof requestId !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId)
    || !['success', 'failed', 'cancelled'].includes(outcome)
    || !Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > 120000
    || Object.keys(value).length !== 3) return reply(400);
  try {
    const member = await getSessionUser(request);
    await recordEvent({ feature: 'execution', language: 'python', provider: 'pyodide', guest: !member,
      requestId, outcome, elapsedMs });
    return reply(204);
  } catch {
    return reply(503);
  }
}
