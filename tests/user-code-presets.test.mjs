import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteUserCodePreset, getUserCodePresets, saveUserCodePreset, subscribeUserCodePresets,
} from '../lib/userCodePresets.js';

function mockStorage(t) {
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  globalThis.window = Object.assign(new EventTarget(), { localStorage });
  t.after(() => { delete globalThis.window; });
  return { localStorage, values };
}

const body = '  # 한글 코드\r\n  print("$value", "\\\\n")  \r\n\r\n';
const template = { name: ' 빠른 입력 ', language: 'python', body };
const snippet = { ...template, prefix: '빠른_입력' };

test('프리셋은 비회원과 회원별로 복원하고 코드의 공백, 줄바꿈과 한글을 보존한다', async t => {
  mockStorage(t);
  saveUserCodePreset('guest', 'templates', template);
  saveUserCodePreset('member-a', 'templates', { ...template, body: '다른 코드' });
  saveUserCodePreset('member-a', 'snippets', snippet);
  assert.deepEqual(getUserCodePresets('member-b'), { templates: [], snippets: [] });
  assert.deepEqual(getUserCodePresets(undefined), { templates: [], snippets: [] });
  assert.equal(getUserCodePresets('guest').snippets.length, 0);
  const guestTemplate = getUserCodePresets('guest').templates[0];
  assert.deepEqual(guestTemplate, { id: guestTemplate.id, name: '빠른 입력', language: 'python', body });

  const reloaded = await import('../lib/userCodePresets.js?reloaded');
  assert.equal(reloaded.getUserCodePresets('guest').templates[0].body, body);
  assert.equal(reloaded.getUserCodePresets('member-a').templates[0].body, '다른 코드');
  assert.equal(reloaded.getUserCodePresets('member-a').snippets[0].prefix, '빠른_입력');
});

test('언어별 중복을 검사하고 편집과 삭제는 항목 ID로 처리한다', t => {
  mockStorage(t);
  saveUserCodePreset('guest', 'snippets', { ...snippet, name: 'Read', prefix: 'ReadInput' });
  const original = getUserCodePresets('guest').snippets[0];
  assert.throws(() => saveUserCodePreset('guest', 'snippets', { ...snippet, name: '  read' }), /같은 이름/);
  assert.throws(() => saveUserCodePreset('guest', 'snippets', { ...snippet, prefix: 'readinput' }), /같은 입력 키워드/);
  assert.throws(() => saveUserCodePreset('guest', 'snippets', { ...snippet, prefix: 'read input' }), /입력 키워드/);
  assert.throws(() => saveUserCodePreset('guest', 'templates', { ...template, body: ' \n\t' }), /코드를 입력/);
  saveUserCodePreset('guest', 'snippets', { ...original, language: 'cpp' });
  saveUserCodePreset('guest', 'snippets', { ...original, name: 'Read again' }, original);
  const edited = getUserCodePresets('guest').snippets[0];
  assert.equal(edited.id, original.id);
  assert.equal(edited.name, 'Read again');
  assert.equal(edited.body, body);
  assert.throws(() => deleteUserCodePreset('guest', 'snippets', original), /다른 탭/);
  deleteUserCodePreset('guest', 'snippets', edited);
  assert.deepEqual(getUserCodePresets('guest').snippets.map(entry => entry.language), ['cpp']);
});

test('탭 변경을 구독하고 쓰기 실패 뒤 저장된 항목을 유지한다', t => {
  const { localStorage, values } = mockStorage(t);
  let guestChanges = 0;
  let memberChanges = 0;
  const stopGuest = subscribeUserCodePresets('guest', () => guestChanges++);
  const stopMember = subscribeUserCodePresets('member-a', () => memberChanges++);
  saveUserCodePreset('guest', 'templates', template);
  const saved = getUserCodePresets('guest');
  assert.strictEqual(getUserCodePresets('guest'), saved);
  const [key] = values.keys();
  assert.equal(guestChanges, 1);
  assert.equal(memberChanges, 0);

  const [original] = saved.templates;
  values.set(key, JSON.stringify({ templates: [{ ...original, body: '다른 탭 편집' }], snippets: [] }));
  window.dispatchEvent(Object.assign(new Event('storage'), { key }));
  assert.equal(guestChanges, 2);
  assert.throws(() => saveUserCodePreset('guest', 'templates', original, original), /다른 탭/);

  localStorage.setItem = () => { throw new Error('quota'); };
  const [edited] = getUserCodePresets('guest').templates;
  assert.throws(() => deleteUserCodePreset('guest', 'templates', edited), /브라우저에 저장/);
  assert.equal(getUserCodePresets('guest').templates[0].body, '다른 탭 편집');
  values.set(key, 'invalid JSON');
  assert.deepEqual(getUserCodePresets('guest'), { templates: [], snippets: [] });
  stopGuest();
  stopMember();
});
