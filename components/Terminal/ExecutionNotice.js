import styles from './ExecutionNotice.module.css';

const statusLabels = {
  idle: '실행 대기',
  preparing: '준비 중',
  running: '실행 중',
  finished: '실행 완료',
  stopped: '실행 중지됨',
  error: '실행 실패',
};

const errorLabels = {
  compile: '컴파일·구문 오류',
  runtime: '실행 오류',
  timeout: '실행 시간 초과',
  memory: '메모리 한도 초과',
  output: '출력 한도 초과',
  cancelled: '실행 중지됨',
  network: '네트워크 오류',
  provider: '실행 서비스 오류',
  provider_auth: '원격 실행 서비스 인증 오류',
};

const errorHints = {
  compile: '오류가 난 줄의 코드와 문법을 확인한 뒤 다시 실행해 보세요.',
  runtime: '오류가 난 줄의 코드와 입력값을 확인해 보세요.',
  timeout: '반복이 끝나는 조건과 입력 크기에 따른 실행 시간을 확인해 보세요.',
  memory: '입력 크기와 리스트·배열에 저장하는 데이터의 양을 확인해 보세요.',
  output: '반복문 안의 출력이나 확인용 출력이 너무 많은지 확인해 보세요.',
  network: '인터넷 연결을 확인한 뒤 실행 버튼으로 다시 시도해 보세요.',
  provider: '잠시 후 실행 버튼으로 다시 시도해 보세요.',
  provider_auth: '서버 관리자가 실행 서비스의 API 키를 확인해야 해요. 지금은 실행 결과 없이 코드만 분석할 수 있어요.',
};

function formatTime(timeMs) {
  if (!Number.isFinite(timeMs) || timeMs < 0) return '미확인';
  return timeMs >= 1000 ? `${timeMs / 1000}초` : `${timeMs}ms`;
}

function formatBytes(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return '미확인';
  if (bytes >= 1024 ** 2 && bytes % (1024 ** 2) === 0) return `${bytes / (1024 ** 2)} MiB`;
  if (bytes >= 1024 && bytes % 1024 === 0) return `${bytes / 1024} KiB`;
  return `${bytes.toLocaleString('ko-KR')} B`;
}

function findIndexError(message) {
  // Python 워커는 실제 예외 형식을 traceback 마지막 줄에 남깁니다.
  const traceback = message.trimEnd();
  const exceptionStart = traceback.lastIndexOf('\n') + 1;
  if (!/^IndexError(?::.*)?$/.test(traceback.slice(exceptionStart))) return null;

  const tracebackStart = traceback.lastIndexOf('Traceback (most recent call last):');
  const frames = tracebackStart === -1 ? '' : traceback.slice(tracebackStart, exceptionStart);
  const editorFrames = [...frames.matchAll(/^\s*File "<editor>", line (\d+)\b/gm)];
  return { line: editorFrames.at(-1)?.[1] };
}

export default function ExecutionNotice({ environment, status, errorKind, message, limits, compact, headingAction }) {
  const isRemote = environment === 'remote';
  const isError = status === 'error';
  const stopped = status === 'stopped' || (isError && errorKind === 'cancelled');
  const diagnostic = isError && !stopped && typeof message === 'string' && message.trim() ? message : '';
  const indexError = environment === 'python' && errorKind === 'runtime' && diagnostic
    ? findIndexError(diagnostic) : null;
  let statusLabel = (isError && errorLabels[errorKind]) || statusLabels[status];
  if (indexError) statusLabel = '인덱스 범위 오류 (IndexError)';
  if (stopped && isRemote) statusLabel = '원격 실행 요청 중지됨';

  const hint = isError && errorHints[errorKind];
  const showPythonAlternative = isRemote && isError && (errorKind === 'network' || errorKind === 'provider');

  return (
    <div className={styles.notice} data-status={stopped ? 'stopped' : status}>
      <div className={styles.heading}>
        <strong>{isRemote ? '원격 실행' : '브라우저 Python'}</strong>
        <span role="status" aria-atomic="true">{statusLabel}</span>
        {headingAction}
      </div>
      {(!compact || isError || stopped) && <dl className={styles.limits} aria-label="실행 한도">
        <div><dt>시간</dt><dd>{formatTime(limits?.timeMs)}</dd>{isRemote && <dd>요청 기준</dd>}</div>
        <div><dt>메모리</dt><dd>{formatBytes(limits?.memoryBytes)}</dd></div>
        <div><dt>출력</dt><dd>{formatBytes(limits?.outputBytes)}</dd></div>
      </dl>}
      {indexError ? (
        <p>리스트나 튜플의 범위를 벗어난 위치에 접근했어요. 예를 들어 항목이 3개인 리스트의 첫 인덱스는 0이고 마지막 인덱스는 2예요. 반복 범위와 입력 개수를 확인해 보세요.</p>
      ) : hint && <p>{hint}</p>}
      {showPythonAlternative && <p>Python 코드가 있으면 Python 파일을 열어 브라우저에서 실행할 수 있어요.</p>}
      {diagnostic && (
        <details className={styles.details}>
          <summary>{indexError?.line ? `오류 원문 · 편집기 ${indexError.line}번째 줄` : '오류 원문'}</summary>
          <pre>{diagnostic}</pre>
        </details>
      )}
    </div>
  );
}
