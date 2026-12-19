import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchCollection } from '../lib/memberSync.js';
import { caseCodeKey, sharedCaseAdapter, problemCases, rememberCase, replayCase, sharedEvidence } from '../lib/sharedCases.js';

const problem = { problemId: '1000' };
const item = { input: '1 2', expected: '3', reason: '덧셈' };
const view = { accountId: '10', problem, codeKey: await caseCodeKey({ language: 'c', code: 'original' }) };

function device(t) {
  const data = new Map();
  for (const [key, value] of Object.entries({ window: new EventTarget(),
    localStorage: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  return data;
}

test('suggestions share one input per problem, but executions are scoped by code and language', async t => {
  device(t);
  const saved = rememberCase(view, item, 'evaluation', { status: 'unverified', actual: '2' });
  assert.deepEqual(rememberCase(view, { ...item, input: '1 2\r\n' }, 'search'), saved);
  const adapter = sharedCaseAdapter('10');
  assert.equal(sharedCaseAdapter('20').read(), null);
  assert.deepEqual(problemCases(adapter.read(), '1001', view.codeKey), []);
  const changed = await caseCodeKey({ language: 'c', code: 'changed' });
  assert.notEqual(view.codeKey, await caseCodeKey({ language: 'cpp', code: 'original' }));
  assert.equal(replayCase(saved, changed, problem, []), null);
  const revised = rememberCase({ ...view, codeKey: changed }, saved, saved.origin, { status: 'unverified', actual: '3' });
  assert.deepEqual(problemCases(adapter.read(), '1000', changed), [revised]);
  assert.deepEqual(problemCases(adapter.read(), '1000', view.codeKey), [saved]);
});

test('only independently verified results enter scoring and a real batch takes precedence', t => {
  device(t);
  const saved = rememberCase(view, item, 'search', { status: 'unverified', actual: '2' });
  const evidence = (refs, batch = []) => sharedEvidence([saved], view.codeKey, problem, refs, batch);
  const user = { ...item, source: 'user', verified: true };
  assert.deepEqual(evidence([]), []);
  assert.deepEqual(evidence([{ ...user, source: 'ai' }]), []);
  assert.deepEqual(evidence([{ ...user, expected: '4' }]), []);
  assert.equal(evidence([user])[0].status, 'failed');
  assert.deepEqual(evidence([user], [user]), []);
  assert.equal(replayCase(saved, view.codeKey, { ...problem, sampleInputs: ['1 2'], sampleOutputs: ['3'] }, []).status, 'failed');
  for (const status of ['cancelled', 'error', 'service_error', 'passed'])
    assert.equal(rememberCase(view, item, 'search', { status, actual: status === 'passed' ? 'x'.repeat(4001) : '3' }).actual, null);
});

test('recent 50 sync to another device without code or trust flags', async t => {
  const data = device(t);
  for (let i = 0; i < 51; i++) rememberCase(view, { ...item, input: String(i) }, 'search');
  const adapter = sharedCaseAdapter('10');
  const entries = adapter.read();
  assert.equal(entries.length, 50);
  assert.equal(entries.at(-1).input, '1');
  assert.ok(!JSON.stringify(entries).includes('original'));
  assert.throws(() => adapter.apply([{ ...entries[0], verified: true }]));
  data.clear();
  const restored = Promise.withResolvers();
  const service = watchCollection('10', adapter, row => {
    if (row.status === 'synced') restored.resolve();
    if (row.status === 'error') restored.reject(new Error(row.detail));
  }, async () => ({ revision: 2, value: entries }));
  try { await restored.promise; } finally { service.stop(); }
  assert.deepEqual(adapter.read(), entries);
});
