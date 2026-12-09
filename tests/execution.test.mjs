import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { POST } from '../app/api/execute-code/route.js';
import { runPythonCode } from '../lib/codeRunner.js';

test('execution separates stage failures, warnings, timeouts, and provider availability', async (t) => {
  const auth = {
    DATABASE_URL: 'postgres://localhost/fixture', SOLVED_AC_CLIENT_ID: 'fixture-id',
    SOLVED_AC_CLIENT_SECRET: 'fixture-secret', SOLVED_AC_REDIRECT_URI: 'http://localhost/api/auth/solved-ac/callback',
  };
  for (const [name, value] of Object.entries(auth)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  let recorded = 0;
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.includes('INSERT INTO member_daily_usage')) {
      assert.deepEqual(values, ['1']);
      assert.match(sql, /SET remote_count = usage\.remote_count \+ 1/);
      assert.doesNotMatch(sql, /daily_limit|chatbot_count/);
      recorded++;
      return { rows: [] };
    }
    assert.match(sql, /s\.expires_at > now\(\)/);
    return { rows: [{ solved_ac_id: '1', daily_limit: 0 }] };
  });
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.PISTON_EXECUTE_URL;
  const originalToken = process.env.PISTON_API_TOKEN;
  const originalOnlineCompilerKey = process.env.ONLINECOMPILER_API_KEY;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.PISTON_EXECUTE_URL;
    else process.env.PISTON_EXECUTE_URL = originalUrl;
    if (originalToken === undefined) delete process.env.PISTON_API_TOKEN;
    else process.env.PISTON_API_TOKEN = originalToken;
    if (originalOnlineCompilerKey === undefined) delete process.env.ONLINECOMPILER_API_KEY;
    else process.env.ONLINECOMPILER_API_KEY = originalOnlineCompilerKey;
  });

  const execute = (language = 'cpp', code = 'int main() {}', signedIn = true) => POST(new Request('http://localhost/api/execute-code', {
    method: 'POST',
    headers: signedIn ? { origin: 'http://localhost', cookie: `ksc-session=${'a'.repeat(43)}` } : {},
    body: JSON.stringify({ language, code, inputText: 'A\n\nB' }),
  }));

  delete process.env.PISTON_EXECUTE_URL;
  delete process.env.PISTON_API_TOKEN;
  delete process.env.ONLINECOMPILER_API_KEY;
  assert.equal((await execute()).status, 503);
  process.env.PISTON_EXECUTE_URL = 'https://runner.example/execute';
  assert.equal((await execute(undefined, undefined, false)).status, 401);
  assert.equal(recorded, 0);
  const cases = [
    [{ compile: { code: 1, stderr: 'syntax error' } }, 'compile_error', 1],
    [{ run: { code: 2 } }, 'runtime_error', 2],
    [{ compile: { code: 0, stderr: 'warning' }, run: { code: 0, stdout: '3' } }, 'success', 0],
    [{ run: { code: null, status: 'TO' } }, 'timeout', null],
    [{ run: { code: null, signal: 'SIGKILL' } }, 'runtime_error', null],
  ];
  for (const [fixture, expectedStatus, exitCode] of cases) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, process.env.PISTON_EXECUTE_URL);
      assert.equal(JSON.parse(options.body).stdin, 'A\n\nB');
      return Response.json(fixture);
    };
    const response = await execute();
    assert.equal(response.status, 200);
    assert.deepEqual(pick(await response.json()), { status: expectedStatus, exitCode });
  }
  assert.equal(recorded, cases.length);

  await t.test('OnlineCompiler runs all remote languages with its own key and keeps error output', async () => {
    process.env.ONLINECOMPILER_API_KEY = 'onlinecompiler-test-key';
    process.env.PISTON_API_TOKEN = 'piston-test-key';
    const languages = { javascript: 'main.js', c: 'main.c', cpp: 'main.cpp', java: 'Main.java' };
    for (const [language, filename] of Object.entries(languages)) {
      const code = language === 'javascript' ? 'require("fs").readFileSync("/dev/stdin")' : 'source';
      globalThis.fetch = async (url, options) => {
        assert.equal(url, 'https://api.onlinecompiler.io/api/v2/piston/execute');
        assert.equal(options.headers.Authorization, 'onlinecompiler-test-key');
        const body = JSON.parse(options.body);
        assert.equal(body.language, language);
        assert.equal(body.version, '*');
        assert.equal(body.stdin, 'A\n\nB');
        const content = language === 'javascript' ? "require('fs').readFileSync(0)" : code;
        assert.deepEqual(body.files, [{ name: filename, content }]);
        return Response.json({ version: '25', run: { code: 0, stdout: 'A\n\nB' } });
      };
      const response = await execute(language, code);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.status, 'success');
      assert.equal(result.stdout, 'A\n\nB');
    }

    globalThis.fetch = async () => Response.json({ run: { status: 'RE', code: 1, stderr: 'compiler diagnostic' } });
    const failure = await (await execute()).json();
    assert.equal(failure.status, 'runtime_error');
    assert.equal(failure.stderr, 'compiler diagnostic');
  });
});

function pick({ status, exitCode }) {
  return { status, exitCode };
}

test('each Python worker run sends one count event without sending code or depending on the count response', async t => {
  let worker;
  class TestWorker extends EventTarget {
    constructor(path) {
      super();
      assert.equal(path, '/python-runner.js');
      worker = this;
    }
    postMessage() {}
    terminate() {}
  }
  const previousWorker = globalThis.Worker;
  globalThis.Worker = TestWorker;
  t.after(() => {
    if (previousWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = previousWorker;
  });
  const tracking = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('test count request failed');
  });
  const first = new AbortController();
  const output = runPythonCode('print(1)', '', { signal: first.signal, onReady() {} });
  worker.dispatchEvent(new MessageEvent('message', { data: { type: 'result', result: { status: 'success', stdout: '1' } } }));
  assert.deepEqual(await output, { status: 'success', stdout: '1' });
  const second = new AbortController();
  const stopped = runPythonCode('print(2)', '', { signal: second.signal, onReady() {} });
  second.abort();
  await assert.rejects(stopped, { name: 'AbortError' });
  await assert.rejects(runPythonCode('print(3)', '', { signal: second.signal, onReady() {} }), { name: 'AbortError' });
  assert.equal(tracking.mock.callCount(), 2);
  for (const { arguments: args } of tracking.mock.calls) {
    assert.deepEqual(args, ['/api/usage/execution', { method: 'POST', keepalive: true }]);
  }
});
