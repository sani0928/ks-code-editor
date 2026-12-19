import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { actions, frameCount, frameMs, travel } from '../lib/petAnimation.js';
import { reaction } from '../lib/editorPet.js';

const hooks = registerHooks({
  resolve(name, context, next) {
    if (['./PixelEffects', './BabyDragon', '../../lib/petAnimation'].includes(name)) return next(name + '.js', context);
    return next(name, context);
  },
  load(url, context, next) {
    if (url.endsWith('/Pet.module.css')) return { format: 'module', source: 'export default {}', shortCircuit: true };
    if (!/\/Pet\/(Sprite|BabyDragon|PixelEffects)\.js$/.test(url)) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: Sprite } = await import('../components/Pet/Sprite.js');
hooks.deregister();

for (const skin of ['dragon', 'cat']) {
  test(skin + ' renders twelve distinct clips at every rank', () => {
    assert.equal(Object.keys(actions).length, 12);
    for (let rank = 1; rank <= 7; rank++) {
      const clips = new Set();
      for (const mood of Object.keys(actions)) {
        const frames = Array.from({ length: frameCount(mood) }, (_, frame) =>
          renderToStaticMarkup(createElement(Sprite, { skin, rank, mood, frame }))
            .replace(/ data-(mood|frame)="[^"]*"/g, ''));
        assert.ok(frames.length >= 4 && frames.length <= 12);
        assert.ok(new Set(frames).size >= 3, skin + ' ' + mood);
        assert.doesNotMatch(frames.join(''), /NaN|undefined|Infinity/);
        clips.add(frames.join(''));
      }
      assert.equal(clips.size, 12);
    }
  });
}

test('walking and dashing settle before a new trip', () => {
  assert.ok(1000 / frameMs >= 8 && 1000 / frameMs <= 12);
  assert.equal(travel('idle', () => 0).action, 'dash');
  assert.equal(travel('idle', () => .9).action, 'walk');
  for (const action of ['walk', 'dash']) assert.equal(travel(action).action, 'idle');
});

test('cancellation and unverified results never celebrate', () => {
  for (const status of ['cancelled', 'pending', 'unverified', 'running']) {
    assert.equal(reaction([{ status: 'passed' }, { status }]), 'idle');
  }
  assert.equal(reaction([{ status: 'failed' }, { status: 'cancelled' }]), 'idle');
});
