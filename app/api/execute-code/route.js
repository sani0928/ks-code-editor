import { getSessionUser, isSameOrigin } from '../../../lib/memberAuth.js';
import { quotaMessage, reserveUsage } from '../../../lib/usage.js';

const languages = {
  cpp: { filename: 'main.cpp', version: '10.2.0' },
  c: { filename: 'main.c', version: '10.2.0' },
  java: { filename: 'Main.java', version: '15.0.2' },
  javascript: { filename: 'main.js', version: '18.15.0' },
};

function failed(stage) {
  return stage && (stage.status || stage.signal || (stage.code != null && stage.code !== 0));
}

function executionResult({ compile, run, version }) {
  const compileFailed = failed(compile);
  const stage = compileFailed ? compile : run;
  if (!stage || (!Number.isInteger(stage.code) && !stage.status && !stage.signal)) {
    return { status: 'service_error', message: '실행 서비스 응답이 올바르지 않습니다.' };
  }

  let status = 'success';
  if (stage.status === 'TO') status = 'timeout';
  else if (stage.status === 'XX') status = 'service_error';
  else if (compileFailed) status = 'compile_error';
  else if (failed(run)) status = 'runtime_error';

  return {
    status,
    version,
    stdout: run?.stdout ?? '',
    stderr: run?.stderr ?? '',
    compilerOutput: [compile?.stdout, compile?.stderr].filter(Boolean).join('\n'),
    exitCode: stage.code ?? null,
    message: stage.message || (stage.signal ? `종료 신호 ${stage.signal}` : undefined),
  };
}

export async function POST(request) {
  if (Number(request.headers.get('content-length')) > 450000) {
    return Response.json({ status: 'service_error', message: '실행 요청이 너무 큽니다.' }, { status: 413 });
  }
  const { language, code, inputText = '' } = await request.json().catch(() => ({})) ?? {};
  const config = typeof language === 'string' && Object.hasOwn(languages, language) ? languages[language] : null;
  if (!config || typeof code !== 'string' || !code.trim() || typeof inputText !== 'string') {
    return Response.json({ status: 'service_error', message: '실행할 언어와 코드를 확인하세요.' }, { status: 400 });
  }
  if (code.length > 100000 || inputText.length > 100000) {
    return Response.json({ status: 'service_error', message: '코드 또는 입력이 너무 깁니다.' }, { status: 413 });
  }

  const onlineCompilerKey = process.env.ONLINECOMPILER_API_KEY;
  const pistonToken = process.env.PISTON_API_TOKEN;
  const url = onlineCompilerKey
    ? 'https://api.onlinecompiler.io/api/v2/piston/execute'
    : process.env.PISTON_EXECUTE_URL || (pistonToken && 'https://emkc.org/api/v2/piston/execute');
  if (!url) {
    return Response.json({
      status: 'service_error',
      message: '이 서버에 원격 실행 서비스가 설정되지 않았습니다. Python은 브라우저에서 실행할 수 있습니다.',
    }, { status: 503 });
  }

  try {
    const member = await getSessionUser(request);
    if (!member) {
      return Response.json({ status: 'service_error', message: '원격으로 실행하려면 solved.ac로 로그인해 주세요.' }, { status: 401 });
    }
    if (!isSameOrigin(request)) {
      return Response.json({ status: 'service_error', message: '요청 출처를 확인할 수 없습니다.' }, { status: 403 });
    }
    const quota = await reserveUsage(member.solved_ac_id, 'remote');
    if (!quota.allowed) {
      return Response.json({ status: 'service_error', message: quotaMessage(quota.daily_limit), code: 'DAILY_LIMIT' }, { status: 429 });
    }
  } catch {
    return Response.json({ status: 'service_error', message: '사용량을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503 });
  }

  const content = language === 'javascript'
    ? code.replace(/require\(['"]fs['"]\)\.readFileSync\(['"]\/dev\/stdin['"]\)/g, "require('fs').readFileSync(0)")
    : code;
  const authorization = onlineCompilerKey || (pistonToken && `Bearer ${pistonToken}`);
  const version = onlineCompilerKey ? '*' : process.env[`PISTON_${language.toUpperCase()}_VERSION`] || config.version;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(18000)]),
      redirect: 'error',
      body: JSON.stringify({
        language,
        version,
        files: [{ name: config.filename, content }],
        stdin: inputText,
        compile_timeout: 10000,
        run_timeout: 5000,
      }),
    });
    if (!response.ok) {
      return Response.json({ status: 'service_error', message: `실행 서비스가 요청을 처리하지 못했습니다 (HTTP ${response.status}).` }, { status: 502 });
    }
    const result = executionResult(await response.json());
    return Response.json(result, { status: result.status === 'service_error' ? 502 : 200 });
  } catch (error) {
    const timedOut = error.name === 'TimeoutError';
    return Response.json({
      status: 'service_error',
      message: timedOut ? '실행 서비스의 응답 시간이 초과되었습니다.' : '실행 서비스에 연결하지 못했습니다.',
    }, { status: timedOut ? 504 : 502 });
  }
}
