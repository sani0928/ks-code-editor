import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../app/api/execute-code/route.js';

test('execution separates stage failures, warnings, timeouts, and provider availability', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.PISTON_EXECUTE_URL;
  const originalToken = process.env.PISTON_API_TOKEN;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.PISTON_EXECUTE_URL;
    else process.env.PISTON_EXECUTE_URL = originalUrl;
    if (originalToken === undefined) delete process.env.PISTON_API_TOKEN;
    else process.env.PISTON_API_TOKEN = originalToken;
  });

  const execute = () => POST(new Request('http://localhost/api/execute-code', {
    method: 'POST',
    body: JSON.stringify({ language: 'cpp', code: 'int main() {}', inputText: 'A\n\nB' }),
  }));

  delete process.env.PISTON_EXECUTE_URL;
  delete process.env.PISTON_API_TOKEN;
  assert.equal((await execute()).status, 503);
  process.env.PISTON_EXECUTE_URL = 'https://runner.example/execute';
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
});

function pick({ status, exitCode }) {
  return { status, exitCode };
}
