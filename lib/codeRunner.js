let pythonWorker;

export const runnableLanguages = ['python', 'javascript', 'c', 'cpp', 'java'];

export function runPythonCode(code, inputText, { signal, onReady }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    pythonWorker ??= new Worker('/python-runner.js');
    const worker = pythonWorker;
    let timeout;

    const cleanup = () => {
      clearTimeout(timeout);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
    };
    const stop = () => {
      cleanup();
      worker.terminate();
      pythonWorker = undefined;
    };
    const onAbort = () => {
      stop();
      reject(signal.reason);
    };
    const onError = () => {
      stop();
      reject(new Error('Python 실행 환경을 시작하지 못했습니다.'));
    };
    const onMessage = ({ data }) => {
      if (data.type === 'ready') {
        clearTimeout(timeout);
        onReady();
        timeout = setTimeout(() => {
          stop();
          resolve({ status: 'timeout', message: 'Python 실행 시간 5초를 초과했습니다.' });
        }, 5000);
      } else if (data.type === 'error') {
        onError();
      } else if (data.type === 'result') {
        cleanup();
        resolve(data.result);
      }
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    signal.addEventListener('abort', onAbort, { once: true });
    timeout = setTimeout(onError, 45000);
    worker.postMessage({ code, inputText });
    void fetch('/api/usage/execution', { method: 'POST', keepalive: true }).catch(() => {});
  });
}

export async function runRemoteCode(language, code, inputText, signal) {
  const response = await fetch('/api/execute-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, code, inputText }),
    signal,
  });
  const result = await response.json();
  if (!response.ok && !result.status) {
    throw new Error(result.error || '코드 실행 서비스에 연결하지 못했습니다.');
  }
  return result;
}
