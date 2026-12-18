// Synthetic problem and fixed execution evidence for repeatable evaluation checks.
export const phase2EvaluationProblem = {
  problemId: '900001',
  title: '두 정수의 합',
  problemText: '두 정수 A와 B의 합을 구하세요.',
  inputText: '한 줄에 두 정수 A와 B가 주어집니다. -10000 ≤ A, B ≤ 10000.',
  outputText: 'A와 B의 합을 한 줄에 출력합니다.',
  sampleInputs: ['1 2\n'],
  sampleOutputs: ['3\n'],
  statistics: { timeLimit: '1초', memoryLimit: '128 MB' },
};

export const phase2EvaluationCases = [
  { id: 'example:900001:1', source: 'example', input: '1 2\n', expected: '3\n', verified: true },
  { id: 'user-ordinary', source: 'user', input: '8 11\n', expected: '19\n', verified: true },
  { id: 'user-boundary', source: 'user', input: '-10000 -10000\n', expected: '-20000\n', verified: true },
];

function outputs(...values) {
  return phase2EvaluationCases.map((testCase, index) => {
    const actual = `${values[index]}\n`;
    const matches = testCase.expected === actual;
    return {
      ...testCase,
      actual,
      status: matches ? 'passed' : 'failed',
      error: null,
      firstDiffLine: matches ? null : 1,
      stale: false,
    };
  });
}

function errors(error) {
  return phase2EvaluationCases.map(testCase => ({
    ...testCase, status: 'error', actual: '', error, firstDiffLine: null, stale: false,
  }));
}

export const phase2EvaluationFixtures = [
  {
    id: 'correct',
    label: '정답 코드',
    language: 'python',
    code: 'a, b = map(int, input().split())\nprint(a + b)\n',
    batchResults: outputs(3, 19, -20000),
  },
  {
    id: 'fixed-output',
    label: '예제 출력 고정',
    language: 'python',
    code: 'print(3)\n',
    batchResults: outputs(3, 3, 3),
  },
  {
    id: 'boundary-error',
    label: '경계값 오답',
    language: 'python',
    code: 'a, b = map(int, input().split())\nprint(max(a, -9999) + b)\n',
    batchResults: outputs(3, 19, -19999),
  },
  {
    id: 'syntax-error',
    label: '문법 오류',
    language: 'python',
    code: 'a, b = map(int, input().split())\nprint(a + b\n',
    batchResults: errors("SyntaxError: '(' was never closed"),
  },
  {
    id: 'timeout',
    label: '시간 초과',
    language: 'python',
    code: 'a, b = map(int, input().split())\nwhile True:\n    pass\n',
    batchResults: errors('실행 시간 초과'),
  },
];

export const phase2EvaluationMissingEvidence = {
  problem: { ...phase2EvaluationProblem, problemText: '', inputText: '', outputText: '' },
  batchResults: [],
};
