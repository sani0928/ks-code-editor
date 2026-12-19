import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorPreferences, sharedPreferences } from '../lib/completionPreferences.js';
import { vimPreferences } from '../lib/vimPreferences.js';
import { settingsAdapters } from '../lib/memberSettings.js';
import { validPresets, saveUserCodePreset, getUserCodePresets, deleteUserCodePreset } from '../lib/userCodePresets.js';

function storage(t) {
  const data = new Map();
  globalThis.window = Object.assign(new EventTarget(), { localStorage: {
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
  } });
  t.after(() => { delete globalThis.window; });
  return data;
}

test('회원 Vim만 자동 이전하고 공용 설정은 명시적으로 복사하며 복원 시 업로드하지 않는다', t => {
  const data = storage(t);
  data.set('ks-code-editor:vim:v1:member:1', 'on');
  data.set('ks-code-editor:completion:v1', JSON.stringify({ enabled: false, snippetsEnabled: true }));
  data.set('kscode_chatbot', JSON.stringify({ language: 'C++' }));
  assert.deepEqual(settingsAdapters(null), []);
  const [first] = settingsAdapters('1');
  const [second] = settingsAdapters('2');
  assert.equal(second.read(), null);
  const original = { enabled: true, snippetsEnabled: true, vim: true, language: '' };
  assert.deepEqual(first.read(), original);
  let edits = 0, views = 0;
  const stop = first.subscribe(() => edits++);
  const store = editorPreferences('1');
  const unsubscribe = store.subscribe(() => views++);
  store.save(sharedPreferences());
  assert.deepEqual(first.read(), { ...original, enabled: false, language: 'C++' });
  vimPreferences('1').save(false);
  assert.equal(first.read().vim, false);
  first.apply(original);
  assert.equal(vimPreferences('1').read().enabled, true);
  assert.equal(store.read().language, '');
  assert.equal(edits, 2);
  assert.equal(views, 3);
  assert.equal(second.read(), null);
  stop();
  unsubscribe();
  store.save({ language: 'Java' });
  assert.equal(edits, 2);
  assert.equal(views, 3);
});

test('프리셋 복원·직접 저장·마지막 항목 삭제를 구분하고 잘못된 값을 거부한다', t => {
  storage(t);
  const [, presets] = settingsAdapters('3');
  assert.equal(presets.read(), null);
  let edits = 0;
  const stop = presets.subscribe(() => edits++);
  const entry = { language: 'python', name: '예시', body: 'pass' };
  saveUserCodePreset('3', 'templates', entry);
  const saved = presets.read();
  deleteUserCodePreset('3', 'templates', saved.templates[0]);
  assert.deepEqual(presets.read(), { templates: [], snippets: [] });
  presets.apply(saved);
  assert.deepEqual(getUserCodePresets('3'), saved);
  assert.equal(settingsAdapters('4')[1].read(), null);
  assert.equal(edits, 2);
  stop();
  assert.equal(validPresets(saved), true);
  for (const invalid of [null, {}, { ...saved, extra: true }, { ...saved, snippets: [entry] },
    { ...saved, templates: [...saved.templates, { ...entry, id: 'other' }] }]) {
    assert.equal(validPresets(invalid), false);
  }
});
