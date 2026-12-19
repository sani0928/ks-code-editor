import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dismissDialog } from '../lib/dialogMotion.js';

function fixture(animations) {
  const attributes = new Set();
  const dialog = {
    open: true, isConnected: true,
    hasAttribute: key => attributes.has(key),
    setAttribute: key => attributes.add(key),
    removeAttribute: key => attributes.delete(key),
    getAnimations: () => animations,
    close() { this.open = false; },
  };
  const event = { currentTarget: { closest: () => dialog }, preventDefault() { this.prevented = true; } };
  return { dialog, event };
}

test('close immediately without a fade, including reduced motion', () => {
  const { dialog, event } = fixture([]);
  dismissDialog(event);
  assert.equal(dialog.open, false);
  assert.equal(event.prevented, true);
  assert.equal(dialog.hasAttribute('data-closing'), false);
});

test('repeated dismissals complete once, even when the fade is canceled', async () => {
  const { promise, reject } = Promise.withResolvers();
  const { dialog, event } = fixture([{ transitionProperty: 'opacity', finished: promise }]);
  let calls = 0;
  dismissDialog(event, () => calls++);
  dismissDialog(event, () => calls++);
  assert.equal(dialog.open, true);
  reject(new Error('motion preference changed'));
  await Promise.resolve();
  assert.equal(dialog.open, false);
  assert.equal(calls, 1);
});

test('an unmounted dialog cannot close a replacement', async () => {
  const { dialog, event } = fixture([{ transitionProperty: 'opacity', finished: Promise.resolve() }]);
  dismissDialog(event, () => assert.fail('stale close'));
  dialog.isConnected = false;
  await Promise.resolve();
  assert.equal(dialog.open, true);
});
