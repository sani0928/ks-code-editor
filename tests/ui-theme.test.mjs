import test from 'node:test';
import assert from 'node:assert/strict';
import { previousPalette, themeTemplates } from '../constants/skeletonCode.js';
import { legacyOverrides, previewOverrides } from '../lib/legacyTheme.js';
import { applyCSSVariables, editableTheme, editorTypography, themeForSwitch, detectThemeMode, extractCSSVariables, resolveTheme } from '../lib/theme.js';

const css = values => ':root {' + Object.entries(values).map(([name,value]) => '--' + name + ':' + value + ';').join('') + '}';

for (const [mode, template] of Object.entries(themeTemplates)) {
  test(mode + ' recognizes current and legacy defaults without rewriting custom declarations', () => {
    const current = extractCSSVariables(template);
    assert.equal(Object.keys(current).length, 41);
    assert.equal(detectThemeMode(template), mode);
    assert.equal(detectThemeMode(css(previousPalette[mode])), mode);
    assert.equal(editableTheme(css(previousPalette[mode]), mode), template);
    assert.equal(current['color-tab-drag-indicator-width'], undefined);
    const preview = css({ ...previousPalette[mode], ...previewOverrides[mode] });
    assert.equal(detectThemeMode(preview), mode);
    assert.deepEqual(resolveTheme(preview).variables, current);
    const old = { ...previousPalette[mode], ...legacyOverrides[mode] };
    for (const key of Object.keys(old)) if (key.startsWith('color-button-solved-ac-')) delete old[key];
    assert.equal(detectThemeMode(css(old)), mode);
    assert.deepEqual(resolveTheme(css(old)).variables, current);
    const custom = css({ ...old, 'color-text-editor': '#123456' });
    assert.equal(detectThemeMode(custom), 'custom');
    const migrated = editableTheme(custom);
    const updated = extractCSSVariables(migrated);
    assert.deepEqual(Object.keys(updated).slice(0, 41), Object.keys(current));
    for (const [key, value] of Object.entries(extractCSSVariables(custom))) assert.equal(updated[key], value);
    assert.equal(updated['editor-cursor-color'], current['editor-cursor-color']);
    assert.equal(editableTheme(migrated), migrated);
    assert.equal(resolveTheme(migrated).mode, mode);
    assert.equal(resolveTheme(custom).mode, mode);
    assert.equal(resolveTheme(custom).variables['color-text-editor'], '#123456');
  });
}

test('changing workspaces removes only previous theme declarations and updates Monaco', t => {
  const vars = new Map([['--mobile-height','640px']]);
  const root = { dataset: {}, style: { setProperty: (k,v) => vars.set(k,v), removeProperty: k => vars.delete(k) } };
  let editor;
  globalThis.document = { documentElement: root };
  globalThis.window = { monaco: { editor: { defineTheme: (_, value) => { editor = value; }, setTheme() {} } } };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  applyCSSVariables(':root {--color-bg-main: #ffffff; --custom-status: pink;}');
  assert.equal(editor.base, 'vs');
  assert.equal(vars.get('--custom-status'), 'pink');
  applyCSSVariables(themeTemplates.dark);
  assert.equal(editor.base, 'vs-dark');
  assert.equal(root.dataset.ksTheme, 'dark');
  assert.equal(vars.has('--custom-status'), false);
  assert.equal(vars.get('--mobile-height'), '640px');
  assert.equal(editor.colors['editor.background'], vars.get('--color-bg-editor'));
});

test('invalid values fall back individually and editor dimensions stay usable', () => {
  const result = resolveTheme(css({ 'color-bg-main': '#fff', 'editor-font-size': '999px',
    'editor-line-height': '1px', 'editor-font-family': 'url(image)', 'color-bg-header': 'rgb(12, 34, 56)',
    'color-bg-output': '#aBC', 'editor-selection-bg': 'rgb(256, 2, 1)', 'color-error': 'bad' }));
  const light = extractCSSVariables(themeTemplates.light);
  assert.equal(result.mode, 'light');
  assert.equal(result.variables['color-bg-header'], '#0c2238');
  assert.equal(result.variables['color-bg-output'], '#aabbcc');
  assert.equal(result.variables['editor-selection-bg'], light['editor-selection-bg']);
  assert.equal(result.variables['color-error'], light['color-error']);
  assert.deepEqual(editorTypography(result.variables), { fontSize: 32, lineHeight: 34, fontFamily: light['editor-font-family'] });
  assert.equal(resolveTheme(themeTemplates.dark.replace('14px;', 'invalid;')).variables['editor-font-size'], '14px');
});

test('custom source survives both presets, stays scoped and storage failures block replacement', t => {
  const values = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const source = '/* 나의 설정 */\n:root { --color-bg-header: #123; --color-tab-close-hover-bg: #456; }';
  const dark = themeForSwitch(source, 'dark', 1);
  const light = themeForSwitch(dark, 'light', 1);
  const restored = themeForSwitch(light, 'custom', 1);
  assert.equal(restored, editableTheme(source));
  assert.ok(restored.includes('/* 나의 설정 */'));
  assert.equal(extractCSSVariables(restored)['color-bg-header'], '#123');
  assert.equal(resolveTheme(source).variables['color-tab-close-hover-bg'], '#445566');
  for (const other of [2, undefined]) {
    const draft = themeForSwitch(light, 'custom', other);
    assert.deepEqual(extractCSSVariables(draft), extractCSSVariables(light));
    assert.equal(draft, light.replace('· Light', '· Custom (Light)'));
    assert.equal(detectThemeMode(draft), 'custom');
    assert.equal(resolveTheme(draft).mode, 'light');
  }
  localStorage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => themeForSwitch(source, 'dark', 1), /quota/);
});

test('old Custom marker is replaced by a title, with identical fields and comments', () => {
  for (const [mode, template] of Object.entries(themeTemplates)) {
    const old = template.replace(':root {', ':root {\n  --custom-theme: 1;');
    const upgraded = editableTheme(old);
    assert.equal(upgraded, template.replace(/· (Dark|Light)/, '· Custom ($1)'));
    assert.equal(detectThemeMode(upgraded), 'custom');
    assert.equal(resolveTheme(upgraded).mode, mode);
    assert.equal(editableTheme(upgraded), upgraded);
  }
});

test('a partial theme keeps extra variables and is stable through repeat loads', () => {
  const source = ':root { --color-bg-main: #fff; --editor-font-size: 20px; --custom-note: #123; }';
  const formatted = editableTheme(source);
  const fields = extractCSSVariables(formatted);
  assert.equal(fields['color-bg-main'], '#fff');
  assert.equal(fields['editor-font-size'], '20px');
  assert.equal(fields['color-bg-dialog'], extractCSSVariables(themeTemplates.light)['color-bg-dialog']);
  assert.equal(fields['custom-note'], '#123');
  assert.equal(editableTheme(formatted), formatted);
  assert.equal(editableTheme(':root { --color-bg-main: '), ':root { --color-bg-main: ');
});
