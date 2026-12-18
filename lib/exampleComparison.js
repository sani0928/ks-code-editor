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

export function compareExample(problem, input, actual, selected) {
  if (!Array.isArray(problem?.sampleInputs) || !Array.isArray(problem.sampleOutputs)) return null;
  const comparedInput = normalize(input);
  const matches = problem.sampleInputs.map((_, i) => i).filter(i =>
    (selected == null || selected === i) &&
    typeof problem.sampleInputs[i] === 'string' && typeof problem.sampleOutputs[i] === 'string'
    && normalize(problem.sampleInputs[i]) === comparedInput
  );
  if (matches.length !== 1) return null;
  const [index] = matches;
  const expected = problem.sampleOutputs[index];
  return {
    problemId: String(problem.problemId),
    number: index + 1,
    input,
    expected,
    actual,
    matches: exampleOutputsMatch(actual, expected),
  };
}
