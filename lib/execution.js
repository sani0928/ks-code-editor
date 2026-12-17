export const executionLimits = {
  python: { timeMs: 5000, memoryBytes: null, outputBytes: 64 * 1024 },
  // Requested run time. Provider-specific memory and output caps are not measured here.
  remote: { timeMs: 5000, memoryBytes: null, outputBytes: null },
};
export const compileTimeoutMs = 10000;
export const providerTimeoutMs = 18000;

export function serviceError(message, errorKind = 'provider') {
  return { status: 'service_error', errorKind, message };
}

export function stoppedExecution(environment) {
  return {
    environment, status: 'cancelled', errorKind: 'cancelled',
    message: environment === 'python'
      ? '브라우저의 Python 워커를 종료했습니다.'
      : '원격 요청을 중단했습니다. 서버에서 작업이 종료됐는지는 확인할 수 없습니다.',
  };
}

// Keep status compatible with evaluation and chat. errorKind describes the cause.
export function executionNotice(environment, phase, result) {
  const status = phase || (!result ? 'idle' : result.status === 'success' ? 'finished'
    : result.status === 'cancelled' ? 'stopped' : 'error');
  const diagnostic = environment === 'python' ? result?.stderr : null;
  return {
    environment, status, limits: executionLimits[environment],
    errorKind: phase ? undefined : result?.errorKind,
    message: status === 'error' ? diagnostic || result?.message || result?.compilerOutput || result?.stderr
      : status === 'stopped' ? result.message : undefined,
  };
}
