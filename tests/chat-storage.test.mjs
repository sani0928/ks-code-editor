import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  listChatbotThreads, loadChatbotThread, loadRecommendationMessages, saveChatbotThread, saveRecommendationMessages,
} from '../lib/storage.js';

function useBrowserStorage(t) {
  const entries = new Map();
  const storage = {
    get length() { return entries.size; },
    key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  return storage;
}

test('recommendation conversations restore cards for the same account and can be cleared', t => {
  useBrowserStorage(t);
  const card = { id: '1000', title: 'A+B', tier: 'Bronze V', reason: '수학', status: 'tried' };
  saveRecommendationMessages('1', [
    ...Array.from({ length: 41 }, (_, index) => ({ role: 'user', text: `질문 ${index}` })),
    { role: 'assistant', text: '추천입니다.', problems: [card] },
  ]);
  const restored = loadRecommendationMessages('1');
  assert.equal(restored.length, 40);
  assert.deepEqual(restored.at(-1).problems, [card]);
  assert.deepEqual(loadRecommendationMessages('2'), []);
  saveRecommendationMessages('1', []);
  assert.deepEqual(loadRecommendationMessages('1'), []);
});

test('problem conversations preserve older records, drafts and interrupted replies per account', t => {
  const storage = useBrowserStorage(t);
  const legacy = [{ role: 'user', content: '이전 질문' }];
  storage.setItem('kscode_chatbot_messages:member:1:1000', JSON.stringify(legacy));
  storage.setItem('kscode_chatbot_messages:member:1:3000', '{');
  storage.setItem('kscode_chatbot_messages:member:2:1000', JSON.stringify(legacy));
  assert.deepEqual(loadChatbotThread('1', '1000').messages, legacy);

  const partial = [{ role: 'assistant', content: '답변 일부', interrupted: true }];
  saveChatbotThread('1', '1741', { messages: partial, draft: '작성 중', title: '반 나누기' });
  assert.deepEqual(listChatbotThreads('1').map(thread => thread.id), ['1741', '1000']);
  assert.deepEqual(listChatbotThreads('2').map(thread => thread.id), ['1000']);
  const restored = loadChatbotThread('1', '1741');
  assert.deepEqual(restored.messages, partial);
  assert.equal(restored.draft, '작성 중');
  assert.equal(restored.title, '반 나누기');

  saveChatbotThread('1', '1741', { messages: [], draft: '', title: '반 나누기' });
  assert.deepEqual(listChatbotThreads('1').map(thread => thread.id), ['1000']);
});
