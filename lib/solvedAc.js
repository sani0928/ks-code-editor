export async function fetchSolvedAc(path, signal, { accessToken, form } = {}) {
  const clientId = process.env.SOLVED_AC_CLIENT_ID;
  const clientSecret = process.env.SOLVED_AC_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  return fetch(`https://solved.ac/api/v4/${path}`, {
    method: form ? 'POST' : 'GET',
    body: form,
    headers: {
      'x-client-id': clientId,
      'x-client-secret': clientSecret,
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(form || accessToken ? 8000 : 3500)]),
    redirect: 'error',
    cache: 'no-store',
  });
}

export async function getBojLevel(problemId, signal) {
  try {
    const response = await fetchSolvedAc(`problems/${problemId}`, signal);
    if (!response?.ok) return null;
    const { level, judgeIds } = await response.json();
    const matchesBoj = Array.isArray(judgeIds) && judgeIds.some(judge =>
      judge.ojId?.toLowerCase() === 'boj' && String(judge.problemId) === problemId
    );
    return matchesBoj && Number.isInteger(level) && level > 0 && level <= 30 ? level : null;
  } catch {
    return null;
  }
}
