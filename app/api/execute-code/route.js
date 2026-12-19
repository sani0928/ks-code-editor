import { getSessionUser, isSameOrigin } from '../../../lib/memberAuth.js';
import { recordRemoteUsage } from '../../../lib/usage.js';
import { recordEvent } from '../../../lib/monitoringEvents.js';
import { compileTimeoutMs, executionLimits, providerTimeoutMs, serviceError, stoppedExecution } from '../../../lib/execution.js';

const languages = {
  cpp: { filename: 'main.cpp', version: '10.2.0' },
  c: { filename: 'main.c', version: '10.2.0' },
  java: { filename: 'Main.java', version: '15.0.2' },
  javascript: { filename: 'main.js', version: '18.15.0' },
};

function failed(stage) {
  return stage && (stage.status || stage.signal || (stage.code != null && stage.code !== 0));
}

function errorResponse(status, message, kind) {
  return Response.json(serviceError(message, kind), { status });
}

function cancelled() {
  return Response.json(stoppedExecution('remote'), { status: 499 });
}

// The compatibility API may fold compiler diagnostics into run.stderr.
function isSyntaxDiagnostic(stderr, language) {
  if (language === 'javascript') return /^SyntaxError:/m.test(stderr);
  return /\.(?:java|cpp|c):\d+(?::\d+)?:\s*(?:fatal )?error:|^collect2: error:|undefined reference to /m.test(stderr);
}

function executionResult({ compile, run, version, truncated }, language) {
  const compileFailed = failed(compile);
  const stage = compileFailed ? compile : run;
  if (!stage || (stage.code != null && !Number.isInteger(stage.code))
    || (stage.code == null && !stage.status && !stage.signal)
    || [version, compile?.stdout, compile?.stderr, run?.stdout, run?.stderr, stage.message, stage.signal, stage.status]
      .some(value => value != null && typeof value !== 'string')) {
    return serviceError('실행 서비스 응답이 올바르지 않습니다.');
  }

  let status = 'success';
  let errorKind;
  let message = stage.message || (stage.signal ? `종료 신호 ${stage.signal}` : undefined);
  if (stage.status === 'XX') return serviceError('원격 실행 서비스 내부 오류가 발생했습니다.');
  if (stage.status === 'TO') {
    status = 'timeout';
    errorKind = 'timeout';
    message = compileFailed ? '컴파일 제한 시간을 초과했습니다.' : '실행 제한 시간을 초과했습니다.';
  } else if (['OL', 'EL'].includes(stage.status) || stage.truncated === true || truncated === true
    || stage.signal === 'SIGXFSZ' || /(?:stdout|stderr) length exceeded|output limit exceeded/i.test(stage.message)) {
    status = compileFailed ? 'compile_error' : 'runtime_error';
    errorKind = 'output';
    message = '원격 출력 한도를 초과해 결과가 온전하지 않습니다.';
  } else if (failed(stage)) {
    const memory = ['ML', 'MLE', 'OOM'].includes(stage.status)
      || /out of memory|OutOfMemoryError|heap limit|std::bad_alloc|cannot allocate memory|memory limit exceeded/i
        .test([stage.message, stage.stderr].join('\n'));
    const compilation = compileFailed || (!memory && !compile && isSyntaxDiagnostic(stage.stderr, language));
    status = compilation ? 'compile_error' : 'runtime_error';
    errorKind = memory ? 'memory' : compilation ? 'compile' : 'runtime';
    if (memory) message = '원격 실행 중 메모리가 부족했습니다.';
  }

  return {
    status,
    errorKind,
    version,
    stdout: run?.stdout ?? '',
    stderr: run?.stderr ?? '',
    compilerOutput: [compile?.stdout, compile?.stderr].filter(Boolean).join('\n'),
    exitCode: stage.code ?? null,
    message,
  };
}

// Bound the JSON envelope (Piston can duplicate both streams in "output").
// This protects the API even when the provider has no known output cap.
async function readResult(response, language) {
  const reader = response.body?.getReader();
  if (!reader) return serviceError('실행 서비스 응답이 비어 있습니다.');
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024 * 1024) {
        void reader.cancel().catch(() => {});
        return serviceError('원격 응답이 1 MiB를 초과해 수신을 중단했습니다.', 'output');
      }
      json += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return executionResult(JSON.parse(json + decoder.decode()) ?? {}, language);
}

export async function POST(request) {
  if (request.signal.aborted) return cancelled();
  if (Number(request.headers.get('content-length')) > 450000) {
    return errorResponse(413, '실행 요청이 너무 큽니다.');
  }
  const { language, code, inputText = '' } = await request.json().catch(() => ({})) ?? {};
  const config = typeof language === 'string' && Object.hasOwn(languages, language) ? languages[language] : null;
  if (!config || typeof code !== 'string' || !code.trim() || typeof inputText !== 'string') {
    return errorResponse(400, '실행할 언어와 코드를 확인하세요.');
  }
  if (code.length > 100000 || inputText.length > 100000) {
    return errorResponse(413, '코드 또는 입력이 너무 깁니다.');
  }

  const onlineCompilerKey = process.env.ONLINECOMPILER_API_KEY;
  const pistonToken = process.env.PISTON_API_TOKEN;
  const url = onlineCompilerKey
    ? 'https://api.onlinecompiler.io/api/v2/piston/execute'
    : process.env.PISTON_EXECUTE_URL || (pistonToken && 'https://emkc.org/api/v2/piston/execute');
  if (!url) {
    return errorResponse(503, '이 서버에 원격 실행 서비스가 설정되지 않았습니다. Python은 브라우저에서 실행할 수 있습니다.');
  }

  try {
    const member = await getSessionUser(request);
    if (!member) {
      return errorResponse(401, '원격으로 실행하려면 solved.ac로 로그인해 주세요.');
    }
    if (!isSameOrigin(request)) {
      return errorResponse(403, '요청 출처를 확인할 수 없습니다.');
    }
    if (request.signal.aborted) return cancelled();
    await recordRemoteUsage(member.solved_ac_id);
  } catch {
    return errorResponse(503, '사용량을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  const content = language === 'javascript'
    ? code.replace(/require\(['"]fs['"]\)\.readFileSync\(['"]\/dev\/stdin['"]\)/g, "require('fs').readFileSync(0)")
    : code;
  const authorization = onlineCompilerKey || (pistonToken && `Bearer ${pistonToken}`);
  const version = onlineCompilerKey ? '*' : process.env[`PISTON_${language.toUpperCase()}_VERSION`] || config.version;
  const deadline = AbortSignal.timeout(providerTimeoutMs);
  const start = performance.now();
  let elapsedMs;
  let success = false;
  try {
    if (request.signal.aborted) return cancelled();
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
      signal: AbortSignal.any([request.signal, deadline]),
      redirect: 'error',
      body: JSON.stringify({
        language,
        version,
        files: [{ name: config.filename, content }],
        stdin: inputText,
        compile_timeout: compileTimeoutMs,
        run_timeout: executionLimits.remote.timeMs,
      }),
    });
    if (!response.ok) {
      if (onlineCompilerKey && response.status === 404) {
        const error = await response.json().catch(() => null);
        if (error?.message === 'Invalid or inactive API key') {
          return errorResponse(502, '원격 실행 서비스의 API 키가 유효하지 않거나 비활성 상태입니다.', 'provider_auth');
        }
      }
      if (!response.bodyUsed) await response.body?.cancel();
      return errorResponse(502, `실행 서비스가 요청을 처리하지 못했습니다 (HTTP ${response.status}).`);
    }
    const result = await readResult(response, language);
    elapsedMs = performance.now() - start;
    if (request.signal.aborted) return cancelled();
    success = result.status === 'success';
    return Response.json(result, { status: result.status === 'service_error' ? 502 : 200 });
  } catch (error) {
    if (request.signal.aborted) return cancelled();
    if (error instanceof SyntaxError) return errorResponse(502, '실행 서비스 응답이 올바르지 않습니다.');
    const timedOut = deadline.aborted || error.name === 'TimeoutError';
    return errorResponse(timedOut ? 504 : 502,
      timedOut ? '실행 서비스의 응답 시간이 초과되었습니다.' : '실행 서비스에 연결하지 못했습니다.', 'network');
  } finally {
    await recordEvent({
      feature: 'execution', language, provider: onlineCompilerKey ? 'onlinecompiler' : 'piston', guest: false,
      outcome: request.signal.aborted ? 'cancelled' : success ? 'success' : 'failed',
      elapsedMs: elapsedMs ?? performance.now() - start,
    });
  }
}
