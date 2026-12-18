import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { watchSession } from '../lib/sessionActivity.js';

const day = 86400000;

function browser(t, hidden = false) {
  let now = Date.parse('2026-12-19T03:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const listeners = new Map();
  const calls = [];
  let timer;
  let channel;
  function addEventListener(name, listener, { signal }) {
    listeners.set(name, listener);
    signal.addEventListener('abort', () => listeners.delete(name));
  }
  const win = {
    user: { id: '1', expiresAt: new Date(now + 30 * day).toISOString() },
    document: { hidden, addEventListener }, navigator: { onLine: true }, addEventListener,
    BroadcastChannel: class {
      constructor() { channel = this; }
      postMessage() {}
      close() { channel = null; }
    },
    setTimeout(callback, delay) {
      assert.ok(delay <= 2147483647 && delay >= 0);
      timer = { callback, delay };
    },
    clearTimeout() { timer = null; },
    async fetch(path, options) {
      assert.equal(path, '/api/auth/session');
      calls.push(options);
      return Response.json({ user: win.user, serverNow: new Date(now) });
    },
    advance(ms) { now += ms; },
    tick() {
      const { callback, delay } = timer;
      now += delay;
      timer = null;
      callback();
      return setImmediate();
    },
    event(type, isTrusted = true) {
      listeners.get(type)?.({ isTrusted });
      return setImmediate();
    },
    change() { channel.onmessage(); return setImmediate(); },
    get delay() { return timer?.delay; },
    calls, expired: 0,
    start() { return watchSession(win.user, 0, () => win.expired++, win); },
  };
  return win;
}

test('30 days split safely, an idle deadline revalidates the same user before deciding expiry', async t => {
  const win = browser(t);
  win.start();
  await setImmediate();
  const first = win.delay;
  assert.ok(first > 24 * day);
  await win.tick();
  assert.equal(win.delay + first, 30 * day);
  assert.equal(win.calls.length, 1);
  win.user = { id: '1', expiresAt: new Date(Date.now() + win.delay + day) };
  await win.tick();
  assert.equal(win.delay, day);
  assert.equal(win.expired, 0);
  win.user = null;
  await win.tick();
  assert.equal(win.expired, 1);
  assert.deepEqual(win.calls.map(call => call.method), ['POST', 'GET', 'GET']);
});

test('only visible visits and trusted input post, offline events are not replayed and tabs verify by GET', async t => {
  const win = browser(t, true);
  win.start();
  await win.event('keydown');
  assert.equal(win.calls.length, 0);
  win.document.hidden = false;
  await win.event('visibilitychange');
  await win.event('keydown');
  assert.equal(win.calls.length, 1);
  assert.deepEqual(win.calls[0].headers, { 'X-Member-Id': '1' });
  assert.equal(win.calls[0].body, undefined);
  win.advance(300000);
  await win.event('keydown', false);
  assert.equal(win.calls.length, 1);
  for (const type of ['keydown', 'touchstart', 'wheel', 'pointerdown']) {
    await win.event(type);
    win.advance(300000);
  }
  assert.equal(win.calls.length, 5);
  win.navigator.onLine = false;
  await win.event('pointermove');
  win.navigator.onLine = true;
  await win.event('online');
  win.user = { id: '1', expiresAt: new Date(Date.now() + day) };
  await win.change();
  assert.equal(win.delay, day);
  win.user = { id: '2', expiresAt: new Date(Date.now() + 30 * day) };
  await win.change();
  assert.equal(win.expired, 1);
  await win.event('pageshow');
  assert.deepEqual(win.calls.map(call => call.method), [...Array(5).fill('POST'), 'GET', 'GET', 'GET']);
});

test('a delayed POST cannot reinstall a timer after logout', async t => {
  const win = browser(t);
  const { promise, resolve } = Promise.withResolvers();
  win.fetch = () => promise;
  const stop = win.start();
  stop();
  resolve(Response.json({ user: win.user }));
  await setImmediate();
  assert.equal(win.delay, undefined);
  assert.equal(win.expired, 0);
});

test('a replaced cookie during a POST is verified without extending a different session', async t => {
  const win = browser(t);
  const fetch = win.fetch;
  win.fetch = (path, options) => {
    if (options.method === 'POST') return Response.json({ user: null });
    win.user = { id: '1', expiresAt: new Date(Date.now() + day) };
    return fetch(path, options);
  };
  const stop = win.start();
  await setImmediate();
  assert.equal(win.expired, 0);
  assert.equal(win.delay, day);
  assert.equal(win.calls[0].method, 'GET');
  stop();
});
