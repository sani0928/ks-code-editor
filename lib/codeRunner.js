import { executionLimits, providerTimeoutMs, serviceError } from './execution.js';

let pythonWorker;

export function disposePythonWorker() {
  pythonWorker?.terminate();
  pythonWorker = undefined;
}

export const runnableLanguages = ['python', 'javascript', 'c', 'cpp', 'java'];

export async function runSnapshot({ language, code, inputText }, signal, onPhase) {
  const python = language === 'python';
  const started = performance.now();
  let result;
  onPhase?.(python ? 'preparing' : 'running');
  try {
    result = python
      ? await runPythonCode(code, inputText, { signal, onReady: () => onPhase?.('running') })
      : await runRemoteCode(language, code, inputText, signal);
    return result;
  } catch {
    signal.throwIfAborted();
    return serviceError('실행 환경을 시작하지 못했습니다.');
  } finally {
    if (python) void reportPythonResult(signal.aborted ? 'cancelled' : result?.status === 'success' ? 'success' : 'failed',
      Math.round(performance.now() - started));
  }
}

async function reportPythonResult(outcome, elapsedMs) {
  try {
    await fetch('/api/monitoring/python', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: crypto.randomUUID(), outcome, elapsedMs }),
    });
  } catch { /* Offline execution still works. */ }
}

export function runPythonCode(code, inputText, { signal, onReady }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    // Only an idle worker may be reused. A stopped worker never serves another run.
    const worker = pythonWorker ?? new Worker('/python-runner.js');
    pythonWorker = undefined;
    let timeout;

    const cleanup = () => {
      clearTimeout(timeout);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      worker.removeEventListener('messageerror', onError);
      signal.removeEventListener('abort', onAbort);
    };
    const stop = () => {
      cleanup();
      worker.terminate();
    };
    const onAbort = () => {
      stop();
      reject(signal.reason);
    };
    const onError = () => {
      stop();
      resolve(serviceError('Python 실행 환경을 시작하지 못했습니다. 연결을 확인하고 다시 실행해 주세요.'));
    };
    const onMessage = ({ data }) => {
      if (data.type === 'ready') {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          stop();
          resolve({ status: 'timeout', errorKind: 'timeout', message: 'Python 실행 시간 5초를 초과했습니다.' });
        }, executionLimits.python.timeMs);
        onReady?.();
      } else if (data.type === 'output') {
        stop();
        resolve({ status: 'runtime_error', errorKind: 'output', message: '표준 출력과 표준 오류의 합이 64 KiB를 초과했습니다.' });
      } else if (data.type === 'error') {
        stop();
        resolve(serviceError(data.message, data.errorKind));
      } else if (data.type === 'result') {
        cleanup();
        if (data.result.errorKind === 'memory' || pythonWorker) worker.terminate();
        else pythonWorker = worker;
        resolve(data.result);
      }
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.addEventListener('messageerror', onError);
    signal.addEventListener('abort', onAbort, { once: true });
    timeout = setTimeout(() => {
      stop();
      resolve(serviceError('Python 준비 시간이 45초를 넘었습니다. 연결을 확인하고 다시 실행해 주세요.', 'network'));
    }, 45000);
    worker.postMessage({ code, inputText, outputBytes: executionLimits.python.outputBytes });
    void fetch('/api/usage/execution', { method: 'POST', keepalive: true }).catch(() => {});
  });
}

export async function runRemoteCode(language, code, inputText, signal) {
  signal.throwIfAborted();
  const deadline = AbortSignal.timeout(providerTimeoutMs + 7000);
  try {
    const response = await fetch('/api/execute-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, code, inputText }),
      signal: AbortSignal.any([signal, deadline]),
    });
    const result = await response.json();
    signal.throwIfAborted();
    if (!result?.status || (!response.ok && !['service_error', 'cancelled'].includes(result.status))) {
      return serviceError('실행 서비스 응답이 올바르지 않습니다.');
    }
    return result;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SyntaxError) return serviceError('실행 서비스 응답을 읽을 수 없습니다.');
    return serviceError(deadline.aborted || error.name === 'TimeoutError'
      ? '원격 요청의 응답 대기 시간이 초과되었습니다.'
      : '실행 서버에 연결할 수 없습니다.', 'network');
  }
}
