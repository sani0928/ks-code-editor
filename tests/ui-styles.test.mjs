import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { themeTemplates } from '../constants/skeletonCode.js';
import { extractCSSVariables } from '../lib/theme.js';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('shared UI token references have a definition', () => {
  const declared = new Set();
  const used = new Set();
  for (const dir of ['app', 'components', 'styles']) {
    const root = new URL('../' + dir + '/', import.meta.url);
    for (const file of readdirSync(root, { recursive: true })) {
      if (!file.endsWith('.css')) continue;
      const css = source(dir + '/' + file.replaceAll('\\', '/'));
      for (const [, name] of css.matchAll(/(--ks-[\w-]+)\s*:/g)) declared.add(name);
      for (const [, name] of css.matchAll(/var\((--ks-[\w-]+)/g)) used.add(name);
    }
  }
  assert.deepEqual([...used].filter(key => !declared.has(key)), []);
});

function luminance(hex) {
  assert.match(hex, /^#[a-f0-9]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map(value => {
    const v = Number.parseInt(value, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const palette = source('styles/themes.css');
for (const [mode, template] of Object.entries(themeTemplates)) {
  test(mode + ' default text and status colors have sufficient contrast', () => {
    const values = extractCSSVariables(template);
    const selector = mode === 'light' ? 'html[data-ks-theme="light"]' : ':root';
    const block = palette.split(selector + ' {')[1].split('}')[0];
    function color(name) {
      const raw = block.split('--ks-' + name + ': ')[1].split(';')[0];
      return raw.startsWith('var(') ? values[raw.slice(6).split(',')[0]] : raw;
    }
    function check(a, b) {
      const [low, high] = [luminance(color(a)), luminance(color(b))].sort((x, y) => x - y);
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, a + ' on ' + b);
    }
    for (const surface of ['canvas', 'panel', 'raised']) {
      for (const key of ['ink','muted','primary','hint','recommend','evaluation','counterexample','success','warning','error']) check(key, surface);
    }
    check('on-primary', 'action');
    check('hint-icon', 'panel');
    check('recommend-icon', 'panel');
    if (mode === 'dark') {
      check('on-primary', 'evaluation-button');
      check('on-primary', 'counterexample-button');
    }
  });
}
