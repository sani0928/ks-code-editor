import { exampleOutputsMatch } from './exampleComparison.js';

// AI output is not an independent reference, even if an earlier run matched it.
export function counterexampleBasis({ input, expected }, problem, rows) {
  if (typeof expected !== 'string') return null;
  const references = [];
  for (const [index, sample] of (problem.sampleInputs ?? []).entries()) {
    const output = problem.sampleOutputs?.[index];
    if (typeof sample === 'string' && typeof output === 'string' && exampleOutputsMatch(sample, input))
      references.push({ label: `백준 예제 ${index + 1}`, output });
  }
  if (!references.length) {
    for (const row of rows) {
      if (row.verified && !row.stale && ['user', 'example'].includes(row.source)
        && typeof row.expected === 'string' && exampleOutputsMatch(row.input, input))
        references.push({ label: row.source === 'example' ? '백준 예제' : '사용자 확인 테스트', output: row.expected });
    }
  }
  return references.length && references.every(ref => exampleOutputsMatch(ref.output, expected))
    ? references[0].label : null;
}

// Example IDs depend on the problem and position, never on the (possibly identical) input.
export function problemCases(problem, saved) {
  if (!problem) return saved.standalone ?? [];
  const examples = (problem.sampleInputs ?? []).map((input, index) => {
    const expected = problem.sampleOutputs?.[index] ?? null;
    return {
      id: `example:${problem.problemId}:${index + 1}`, source: 'example',
      input, expected, verified: typeof expected === 'string',
    };
  });
  const added = saved[problem.problemId] ?? [];
  const users = added.filter(c => c.source === 'user');
  const suggestions = added.filter(c => c.source === 'ai').map(item =>
    item.verified && !counterexampleBasis(item, problem, users) ? { ...item, verified: false } : item);
  return [...examples, ...users, ...suggestions];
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
    if ((id !== 'standalone' && !/^\d{1,9}$/.test(id)) || !Array.isArray(items)) return null;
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
