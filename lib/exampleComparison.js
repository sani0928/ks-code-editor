const normalize = text => text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
export const exampleOutputsMatch = (actual, expected) => normalize(actual) === normalize(expected);

export function firstDiffLine(actual, expected) {
  const left = normalize(actual).split('\n');
  const right = normalize(expected).split('\n');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] !== right[i]) return i + 1;
  }
  return null;
}

export function matchExampleIndex(problem, input, selected) {
  if (!Array.isArray(problem?.sampleInputs)) return -1;
  const comparedInput = normalize(input);
  const matches = problem.sampleInputs.map((_, i) => i).filter(i =>
    (selected == null || selected === i) && typeof problem.sampleInputs[i] === 'string'
    && normalize(problem.sampleInputs[i]) === comparedInput
  );
  return matches.length === 1 ? matches[0] : -1;
}

export function compareExample(problem, input, actual, selected) {
  const index = matchExampleIndex(problem, input, selected);
  const expected = problem?.sampleOutputs?.[index];
  if (index < 0 || typeof expected !== 'string') return null;
  return {
    problemId: String(problem.problemId),
    number: index + 1,
    input,
    expected,
    actual,
    matches: exampleOutputsMatch(actual, expected),
  };
}
