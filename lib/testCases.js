// Example IDs depend on the problem and position, never on the (possibly identical) input.
export function problemCases(problem, saved) {
  if (!problem) return [];
  const examples = (problem.sampleInputs ?? []).map((input, index) => {
    const expected = problem.sampleOutputs?.[index] ?? null;
    return {
      id: `example:${problem.problemId}:${index + 1}`, source: 'example',
      input, expected, verified: typeof expected === 'string',
    };
  });
  const added = saved[problem.problemId] ?? [];
  return [...examples, ...added.filter(c => c.source === 'user'), ...added.filter(c => c.source === 'ai')];
}

export function customCase(value) {
  if (!['user', 'ai'].includes(value?.source) || typeof value.id !== 'string'
    || !value.id.trim() || value.id.startsWith('example:') || typeof value.input !== 'string'
    || !(value.expected === null || typeof value.expected === 'string') || typeof value.verified !== 'boolean') return null;
  const { id, source, input, expected, verified } = value;
  return { id, source, input, expected, verified: expected !== null && verified };
}

export function normalizeTestCases(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
  const normalized = {};
  for (const [id, items] of Object.entries(saved)) {
    if (!/^\d{1,9}$/.test(id) || !Array.isArray(items)) return null;
    const cases = items.map(customCase);
    if (cases.includes(null) || new Set(cases.map(item => item.id)).size !== cases.length) return null;
    if (cases.length) normalized[id] = cases;
  }
  return normalized;
}

export function sameCase(a, b) {
  return a?.id === b.id && a.source === b.source && a.input === b.input
    && a.expected === b.expected && a.verified === b.verified;
}

export function addTestCase(saved, problemId, item) {
  const cases = saved[problemId] ?? [];
  const existing = cases.find(c => c.id === item.id);
  if (existing && sameCase(existing, item)) return saved;
  // Separate evaluations may reuse a local ID for a different counterexample.
  let next = item;
  if (existing) {
    const byId = new Map(cases.map(c => [c.id, c]));
    for (let index = 2; byId.has(next.id); index++) {
      if (sameCase(byId.get(next.id), next)) return saved;
      next = { ...item, id: `${item.id}:${index}` };
    }
  }
  return { ...saved, [problemId]: [...cases, next] };
}

export function removeTestCase(saved, problemId, id) {
  const cases = (saved[problemId] ?? []).filter(c => c.id !== id);
  const next = { ...saved };
  if (cases.length) next[problemId] = cases;
  else delete next[problemId];
  return next;
}
