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

export function getBojProblemNumber(problem) {
  const judge = problem?.judgeIds?.find?.(entry => entry?.ojId?.toLowerCase() === 'boj'
    && !entry.subId && /^[1-9]\d{0,8}$/.test(entry.problemId));
  return judge ? String(judge.problemId) : null;
}

export async function getBojProblem(problemId, signal, accessToken) {
  try {
    const response = await fetchSolvedAc(`problems/${problemId}`, signal, { accessToken });
    if (!response?.ok) return null;
    const data = await response.json();
    return getBojProblemNumber(data) === problemId ? data : null;
  } catch {
    return null;
  }
}

const catalogLifetime = 60 * 60 * 1000;
let catalog;
let catalogRequest;

export function getSolvedAcTags() {
  if (catalog?.until > Date.now()) return Promise.resolve(catalog.tags);
  if (!catalogRequest) {
    catalogRequest = (async () => {
      try {
        const response = await fetchSolvedAc('tags', AbortSignal.timeout(3500));
        if (!response?.ok) return new Map();
        const { tags } = await response.json();
        const entries = tags.filter(tag => !tag.isMeta && /^[a-z0-9_]{1,40}$/.test(tag.key))
          .map(tag => [tag.key, tag.names?.ko || tag.names?.en || tag.key]);
        const result = new Map(entries);
        catalog = { tags: result, until: Date.now() + catalogLifetime };
        return result;
      } catch {
        return new Map();
      } finally {
        catalogRequest = null;
      }
    })();
  }
  return catalogRequest;
}
