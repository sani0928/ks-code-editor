import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchCollection } from '../lib/memberSync.js';

test('offline changes, fresh browser, concurrent edits and lost responses', async t => {
  let remote = null, revision = 0, lose = false;
  const cache = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value),
  } });
  t.after(() => { delete globalThis.localStorage; });
  async function request(memberId, kind, base, value) {
    if (value !== undefined) {
      assert.equal(base, revision);
      remote = value;
      revision++;
      if (lose) throw new Error('lost');
    }
    return { memberId, revision, value: remote, unchanged: base === revision };
  }
  let local = { vim: true };
  const adapter = { kind: 'preferences', read: () => local, apply: value => { local = value; }, subscribe: () => () => {} };
  let state;
  async function open() {
    const ready = Promise.withResolvers();
    const service = watchCollection('1', adapter, row => {
      state = row.status;
      if (!['checking', 'saving'].includes(state)) ready.resolve();
    }, request);
    await ready.promise;
    return service;
  }
  const service = await open();
  assert.equal(revision, 1);
  local = { vim: false };
  lose = true;
  await service.run();
  assert.equal(state, 'error');
  lose = false;
  await service.run();
  assert.equal(revision, 2);
  assert.equal(state, 'synced');
  local = { other: true };
  remote = { changed: true };
  revision++;
  await service.run();
  assert.equal(state, 'conflict');
  await service.run('remote');
  assert.deepEqual(local, remote);
  service.stop();
  cache.clear();
  local = null;
  const fresh = await open();
  assert.deepEqual(local, remote);
  fresh.stop();
});
