import { sameTarget } from './testBatch.js';

export const hintStages = [
  { name: '문제 이해', prompt: '무엇을 구해야 하는지 예제로 설명해 줘.' },
  { name: '풀이 방향', prompt: '풀이의 실마리가 되는 관찰 하나를 알려 줘.' },
  { name: '알고리즘', prompt: '어떤 알고리즘이 어울리고 왜 그런지 알려 줘.' },
  { name: '의사코드', prompt: '핵심 흐름을 의사코드로 보여 줘.' },
  { name: '정답', prompt: '완성 코드와 풀이를 설명해 줘.' },
];

export function isHintStage(value) {
  return Number.isInteger(value) && value >= 1 && value <= hintStages.length;
}

// Untagged history predates spoiler controls and may contain complete answers.
export function messageStage(message) {
  return isHintStage(message?.hintStage) ? message.hintStage : 5;
}

export function visibleHistory(messages, stage) {
  return messages.filter(message => messageStage(message) <= stage);
}

// Keep stage 5 in storage as a progress marker, never as permission to reveal the answer.
export function resumeHintThread(saved) {
  const locked = saved?.hintStage === 5;
  return {
    messages: recentMessages(saved?.messages ?? []), draft: saved?.draft ?? '',
    draftStage: saved?.draftStage ?? 5, hintStage: locked ? 1 : saved?.hintStage ?? 1, locked,
  };
}

export function recentMessages(messages) {
  const selected = [];
  let length = 0;
  for (let index = messages.length - 1; index >= 0 && selected.length < 20; index--) {
    const message = messages[index];
    if (!['user', 'assistant'].includes(message?.role) || typeof message.content !== 'string' || !message.content.trim()) continue;
    const content = message.content.slice(0, 12000);
    if (length + content.length > 18000) break;
    length += content.length;
    selected.unshift({ role: message.role, content, hintStage: messageStage(message),
      ...(message.interrupted === true && { interrupted: true }) });
  }
  return selected;
}

export function finishTurn(request, content, interrupted = false) {
  if (!content.trim()) return request.thread;
  const reply = { role: 'assistant', content, hintStage: request.question.hintStage, interrupted };
  return {
    ...request.thread, draft: '',
    messages: recentMessages([...request.thread.messages, request.question, reply]),
  };
}

export function interruptTurn(request) {
  request.controller.abort();
  return finishTurn(request, request.completedAnswer ?? request.answer, !request.completedAnswer);
}

export function clipForContext(value, length) {
  return typeof value === 'string' && value.length > length ? value.slice(0, length) + '\n[이후 생략]' : value;
}

export function selectChatExecution(target, single, batch, tests) {
  // General questions also support runs without a problem number.
  const execution = [single, batch].find(item => item?.run && sameTarget(item.run, target) &&
    ['success', 'compile_error', 'runtime_error', 'timeout'].includes(item.status));
  if (!execution?.caseId) return execution ? { ...execution, tests } : null;
  const primary = tests.find(row => row.id === execution.caseId);
  return {
    ...execution, expected: primary?.verified ? primary.expected : undefined,
    tests: tests.filter(row => row.id !== execution.caseId),
  };
}

// Bound evidence on both sides of the request, including user-created tests.
export function chatRunEvidence(run) {
  if (!run) return undefined;
  const clip = (value, length = 800) => typeof value === 'string' ? clipForContext(value, length) : undefined;
  const tests = Array.isArray(run.tests) ? run.tests.filter(test => test && !test.stale &&
    ['passed', 'failed', 'error', 'unverified'].includes(test.status)) : [];
  const priority = { failed: 0, error: 0, unverified: 1, passed: 2 };
  const selected = tests.sort((a, b) => priority[a.status] - priority[b.status]).slice(0, 4);
  return {
    filename: clip(run.filename, 150), status: clip(run.status, 40),
    input: clip(run.input), stdout: clip(run.stdout), stderr: clip(run.stderr),
    expected: clip(run.expected), compilerOutput: clip(run.compilerOutput),
    ...(selected.length > 0 && {
      tests: selected.map(test => ({
        source: clip(test.source, 20), input: clip(test.input, 300), actual: clip(test.actual, 300),
        expected: test.verified === true ? clip(test.expected, 300) : null,
        verified: test.verified === true, status: test.status, error: clip(test.error, 300),
        firstDiffLine: Number.isSafeInteger(test.firstDiffLine) ? test.firstDiffLine : null,
      })),
      testsTruncated: tests.length > selected.length || run.testsTruncated === true,
    }),
  };
}
