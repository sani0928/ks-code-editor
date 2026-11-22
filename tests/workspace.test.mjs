import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareExample } from '../lib/exampleComparison.js';
import { getBojLevel } from '../lib/solvedAc.js';

test('example comparison preserves significant whitespace and checks matched input only', () => {
  const problem = { problemId: 1000, sampleInputs: ['1 2', 'A\n\nB'], sampleOutputs: ['3', 'ok'] };
  assert.equal(compareExample(problem, '1 2\r\n', '3\n').matches, true);
  assert.equal(compareExample(problem, '1 2', '3 \n').matches, false);
  assert.equal(compareExample(problem, 'A\r\n\r\nB', 'ok').number, 2);
  assert.equal(compareExample(problem, 'A\r\nB', 'ok'), null);
});

test('solved.ac v4 uses app credentials and trusts only a matching BOJ reference', async (t) => {
  const snapshot = { ...process.env };
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    for (const name of ['SOLVED_AC_CLIENT_ID', 'SOLVED_AC_CLIENT_SECRET']) {
      if (snapshot[name] === undefined) delete process.env[name];
      else process.env[name] = snapshot[name];
    }
  });

  const { signal } = new AbortController();
  delete process.env.SOLVED_AC_CLIENT_ID;
  delete process.env.SOLVED_AC_CLIENT_SECRET;
  globalThis.fetch = () => assert.fail('missing credentials should skip the optional lookup');
  assert.equal(await getBojLevel('1000', signal), null);
  process.env.SOLVED_AC_CLIENT_ID = 'fixture-client';
  process.env.SOLVED_AC_CLIENT_SECRET = 'fixture-secret';
  let judgeIds = [{ ojId: 'boj', problemId: '1000' }];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://solved.ac/api/v4/problems/1000');
    assert.equal(options.headers['x-client-id'], 'fixture-client');
    assert.equal(options.headers['x-client-secret'], 'fixture-secret');
    return Response.json({ level: 3, judgeIds });
  };
  assert.equal(await getBojLevel('1000', signal), 3);
  judgeIds = [{ ojId: 'different-judge', problemId: '1000' }];
  assert.equal(await getBojLevel('1000', signal), null);
});
