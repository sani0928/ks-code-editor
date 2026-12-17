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

export function compareExample(problem, input, actual) {
  if (!Array.isArray(problem?.sampleInputs) || !Array.isArray(problem.sampleOutputs)) return null;
  const comparedInput = normalize(input);
  const index = problem.sampleInputs.findIndex((candidate, i) =>
    typeof candidate === 'string' && typeof problem.sampleOutputs[i] === 'string'
    && normalize(candidate) === comparedInput
  );
  if (index < 0) return null;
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
