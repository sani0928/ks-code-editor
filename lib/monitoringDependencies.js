async function check(name, probe) {
  const checkedAt = new Date().toISOString();
  if (!probe) return { name, status: 'unknown', latencyMs: null, checkedAt };
  const started = performance.now();
  let status;
  try {
    status = await probe();
  } catch {
    status = 'error';
  }
  const latencyMs = Math.round(performance.now() - started);
  if (status === 'ok' && latencyMs >= 1500) status = 'degraded';
  return { name, status, latencyMs, checkedAt };
}

function http(url, options = {}) {
  return async () => {
    const response = await fetch(url, {
      ...options, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000),
    });
    await response.body?.cancel();
    if (options.method === 'HEAD' && [401, 403, 405].includes(response.status)) return 'unknown';
    if (response.status === 429) return 'degraded';
    return response.ok ? 'ok' : 'error';
  };
}

export function checkDependencies(db, env = process.env) {
  const remote = env.ONLINECOMPILER_API_KEY ? 'https://api.onlinecompiler.io/api/v2/piston/execute'
    : env.PISTON_EXECUTE_URL || (env.PISTON_API_TOKEN && 'https://emkc.org/api/v2/piston/execute');
  const executionProbe = env.MONITORING_EXECUTION_HEALTH_URL
    ? http(env.MONITORING_EXECUTION_HEALTH_URL) : remote && http(remote, { method: 'HEAD' });
  return Promise.all([
    check('DB', async () => { await db.query('SELECT 1'); return 'ok'; }),
    check('원격 실행', executionProbe),
    check('AI', env.OPENAI_API_KEY && http('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    })),
    check('문제 조회', http('https://www.acmicpc.net/problem/1000')),
  ]);
}
