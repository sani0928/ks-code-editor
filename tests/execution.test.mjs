import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';
import { POST } from '../app/api/execute-code/route.js';
import { disposePythonWorker, runPythonCode, runRemoteCode } from '../lib/codeRunner.js';
import { executionLimits, executionNotice, stoppedExecution } from '../lib/execution.js';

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

  const execute = (language = 'cpp', code = 'int main() {}', signedIn = true, signal) => POST(new Request('http://localhost/api/execute-code', {
    signal,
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
        assert.equal(body.compile_timeout, 10000);
        assert.equal(body.run_timeout, 5000);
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
    globalThis.fetch = async () => Response.json({ message: 'Invalid or inactive API key' }, { status: 404 });
    const rejected = await execute();
    assert.equal(rejected.status, 502);
    assert.deepEqual(pickError(await rejected.json()), ['service_error', 'provider_auth']);
    globalThis.fetch = async () => new Response('Not found', { status: 404 });
    assert.match((await (await execute()).json()).message, /HTTP 404/);
  });

  await t.test('remote diagnostics, resource limits and outages stay distinct across languages', async () => {
    const diagnostics = {
      javascript: 'main.js:2\nSyntaxError: Unexpected token',
      c: 'main.c:3:4: error: expected expression',
      cpp: 'main.cpp:12:3: error: expected declaration',
      java: 'Main.java:10: error: cannot find symbol',
    };
    for (const [language, stderr] of Object.entries(diagnostics)) {
      for (const [run, kind] of [
        [{ code: 1, status: 'RE', stderr }, 'compile'],
        [{ code: 1, status: 'RE', stderr: 'exception' }, 'runtime'],
        [{ signal: 'SIGKILL' }, 'runtime'],
        [{ status: 'TO', signal: 'SIGKILL' }, 'timeout'],
        [{ code: 1, stderr: 'java.lang.OutOfMemoryError' }, 'memory'],
        [{ status: 'MLE' }, 'memory'],
        [{ status: 'OL', signal: 'SIGKILL' }, 'output'],
        [{ status: 'EL' }, 'output'],
        [{ code: 0, truncated: true }, 'output'],
        [{ status: 'XX' }, 'provider'],
        [{ code: 0, stdout: {} }, 'provider'],
      ]) {
        globalThis.fetch = async () => Response.json({ run });
        const response = await execute(language);
        const result = await response.json();
        assert.equal(result.errorKind, kind, language);
        assert.equal(response.status, kind === 'provider' ? 502 : 200);
        if (kind === 'compile') assert.equal(result.stderr, stderr);
      }
    }
    globalThis.fetch = async () => Response.json({ compile: { status: 'TO' } });
    assert.match((await (await execute()).json()).message, /컴파일/);
    globalThis.fetch = async () => Response.json({ run: { code: 0, stdout: '가'.repeat(360000) } });
    assert.equal((await (await execute()).json()).errorKind, 'output');
    for (const [fetch, kind, status] of [
      [async () => new Response('not JSON'), 'provider', 502],
      [async () => new Response(null, { status: 503 }), 'provider', 502],
      [async () => { throw new TypeError('offline'); }, 'network', 502],
      [async () => { throw new DOMException('deadline', 'TimeoutError'); }, 'network', 504],
    ]) {
      globalThis.fetch = fetch;
      const response = await execute();
      assert.equal(response.status, status);
      assert.deepEqual(pickError(await response.json()), ['service_error', kind]);
    }
  });

  await t.test('API abort propagates to fetch without claiming provider termination', async () => {
    const controller = new AbortController();
    let calls = 0;
    globalThis.fetch = async (_, { signal }) => {
      calls++;
      controller.abort();
      signal.throwIfAborted();
    };
    for (let i = 0; i < 2; i++) {
      const response = await execute('c', 'source', true, controller.signal);
      assert.equal(response.status, 499);
      assert.deepEqual(await response.json(), stoppedExecution('remote'));
    }
    assert.equal(calls, 1);
  });
});

function pickError({ status, errorKind }) {
  return [status, errorKind];
}

test('remote client rejects late results after stop and distinguishes network from provider errors', async t => {
  const remote = signal => runRemoteCode('java', 'source', 'input', signal);
  const stopped = new AbortController();
  const next = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'success', stdout: 'new' }));
  const late = Promise.withResolvers();
  fetch.mock.mockImplementationOnce(() => late.promise);
  const old = remote(stopped.signal);
  stopped.abort();
  assert.equal((await remote(next.signal)).stdout, 'new');
  late.resolve(Response.json({ status: 'success', stdout: 'old' }));
  await assert.rejects(old, { name: 'AbortError' });
  fetch.mock.mockImplementationOnce(async () => { throw new DOMException('timeout', 'TimeoutError'); });
  assert.deepEqual(pickError(await remote(next.signal)), ['service_error', 'network']);
  fetch.mock.mockImplementationOnce(async () => new Response('oops', { status: 502 }));
  assert.deepEqual(pickError(await remote(next.signal)), ['service_error', 'provider']);
});

test('notice preserves Python traceback and distinguishes a request abort from worker termination', () => {
  const stderr = 'File "<editor>", line 2\nIndexError: list index out of range';
  const notice = executionNotice('python', null, { status: 'runtime_error', errorKind: 'runtime', stderr });
  assert.equal(notice.message, stderr);
  assert.equal(notice.status, 'error');
  assert.deepEqual(executionLimits.remote, { timeMs: 5000, memoryBytes: null, outputBytes: null });
  assert.equal(executionNotice('remote', null, stoppedExecution('remote')).status, 'stopped');
  assert.match(stoppedExecution('remote').message, /확인할 수 없습니다/);
  assert.match(stoppedExecution('python').message, /워커를 종료/);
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

test('Python preparation, execution, abort and overflow each retire the worker before retry', async t => {
  const previousWorker = globalThis.Worker;
  let worker;
  globalThis.Worker = class extends EventTarget {
    postMessage(data) {
      assert.equal(data.outputBytes, 65536);
      worker = this;
    }
    send(type, result) {
      this.dispatchEvent(new MessageEvent('message', { data: { type, result } }));
    }
    terminate() { this.terminated = true; }
  };
  t.after(() => {
    if (previousWorker === undefined) delete globalThis.Worker;
    else globalThis.Worker = previousWorker;
  });
  t.mock.method(globalThis, 'fetch', async () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const action of ['abortPreparing', 'abortRunning', 'loadingTimeout', 'timeout', 'output', 'memory']) {
    const controller = new AbortController();
    const ready = t.mock.fn();
    const pending = runPythonCode('source', 'input', { signal: controller.signal, onReady: ready });
    const original = worker;
    t.mock.timers.tick(44000);
    assert.equal(ready.mock.callCount(), 0);
    if (!['abortPreparing', 'loadingTimeout'].includes(action)) {
      worker.send('ready');
      assert.equal(ready.mock.callCount(), 1);
      t.mock.timers.tick(4999);
      assert.ok(!original.terminated);
    }
    if (action.startsWith('abort')) {
      controller.abort();
      await assert.rejects(pending, { name: 'AbortError' });
    } else {
      if (action === 'output') worker.send('output');
      else if (action === 'memory') worker.send('result', { status: 'runtime_error', errorKind: 'memory' });
      else t.mock.timers.tick(1000);
      assert.equal((await pending).errorKind, action === 'loadingTimeout' ? 'network' : action);
    }
    assert.equal(original.terminated, true);
    const retry = runPythonCode('new', '', { signal: new AbortController().signal });
    assert.notEqual(worker, original);
    original.send('result', { status: 'success', stdout: 'stale' });
    worker.send('result', { status: 'success', stdout: 'new' });
    assert.equal((await retry).stdout, 'new');
  }
  const last = new AbortController();
  const cleanup = runPythonCode('source', '', { signal: last.signal });
  last.abort();
  await assert.rejects(cleanup, { name: 'AbortError' });
});

test('disposing a workspace terminates its idle Python runtime before the next account runs', async t => {
  const previous = globalThis.Worker;
  let worker;
  globalThis.Worker = class extends EventTarget {
    postMessage() {
      worker = this;
      this.dispatchEvent(new MessageEvent('message', { data: { type: 'result', result: { status: 'success' } } }));
    }
    terminate() { this.terminated = true; }
  };
  t.after(() => {
    disposePythonWorker();
    if (previous === undefined) delete globalThis.Worker;
    else globalThis.Worker = previous;
  });
  t.mock.method(globalThis, 'fetch', async () => {});
  const run = () => runPythonCode('print(1)', '', { signal: new AbortController().signal });
  await run();
  const member = worker;
  await run();
  assert.equal(worker, member);
  disposePythonWorker();
  assert.equal(member.terminated, true);
  await run();
  assert.notEqual(worker, member);
});

test('Python output includes seek gaps and UTF-8 replacement bytes across both streams', t => {
  const python = ['python3', 'python'].find(command => spawnSync(command, ['--version']).status === 0);
  if (!python) return t.skip('Python 3 is required to run the worker payload locally');
  const source = readFileSync(new URL('../public/python-runner.js', import.meta.url), 'utf8');
  const payload = source.split('const pythonCode = `')[1].split('run(code, inputText)')[0];
  const check = `
outputBytes = 65536
def onOverflow():
    raise OverflowError()
def check(program, overflow):
    try:
        result = json.loads(run(program, ""))
    except OverflowError:
        assert overflow
    else:
        assert not overflow and result["status"] == "success"
        assert len(result["stdout"].encode()) + len(result["stderr"].encode()) == 65536
for offset in (32767, 32768, 65536):
    check(f"import sys\\nfor f in (sys.stdout, sys.stderr):\\n f.buffer.seek({offset})\\n f.buffer.write(b'x')", offset > 32767)
check("import sys; sys.stdout.buffer.write(bytes([255]) * 22000)", True)
`;
  const result = spawnSync(python, ['-'], { input: payload + check, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
