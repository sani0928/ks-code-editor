import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interruptTurn, recentMessages, resumeHintThread, visibleHistory } from '../lib/chatHints.js';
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
  const card = { id: '1000', title: 'A+B', tier: 'Bronze V', reason: '수학', status: 'tried', group: '쉬움' };
  const search = { min: 1, max: 11, number: 3, status: 'unsolved', tags: ['math'], tagMatch: 'all',
    page: 2, reference: null, skipped: ['1002'] };
  saveRecommendationMessages('1', [
    ...Array.from({ length: 41 }, (_, index) => ({ role: 'user', text: `질문 ${index}` })),
    { role: 'assistant', text: '추천입니다.', problems: [card], search, seen: ['999', 'bad'] },
  ]);
  const restored = loadRecommendationMessages('1');
  assert.equal(restored.length, 40);
  assert.deepEqual(restored.at(-1).problems, [card]);
  assert.deepEqual(restored.at(-1).search, search);
  assert.deepEqual(restored.at(-1).seen, ['999']);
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

test('a stage can be resumed before the first turn, independently of other problems and members', t => {
  useBrowserStorage(t);
  saveChatbotThread('1', '2178', { messages: [], draft: '', hintStage: 3 });
  saveChatbotThread('1', '1000', { messages: [], draft: '예제', hintStage: 2 });
  assert.equal(loadChatbotThread('1', '2178').hintStage, 3);
  assert.equal(loadChatbotThread('2', '2178').hintStage, 1);
  assert.deepEqual(listChatbotThreads('1').map(entry => entry.id), ['1000']);
  assert.equal(loadChatbotThread('1', '1000').draftStage, 2);
  saveChatbotThread('1', '2178', { messages: [], draft: '', hintStage: 1 });
  assert.equal(loadChatbotThread('1', '2178').hintStage, 1);
});

test('re-entry locks a previously revealed answer without losing its draft or recommendation exclusions', t => {
  useBrowserStorage(t);
  const messages = [
    { role: 'assistant', content: '큐를 이용해요.', hintStage: 3 },
    { role: 'assistant', content: '완성 코드', hintStage: 5 },
  ];
  saveRecommendationMessages('1', [{ role: 'assistant', text: '추천', seen: ['1000', '2178'] }]);
  saveChatbotThread('1', '2178', { messages, hintStage: 5, draft: '코드에 관한 질문' });
  saveChatbotThread('1', '1000', { messages: [messages[0]], hintStage: 3, draft: '' });
  saveChatbotThread('2', '2178', { messages: [], hintStage: 2, draft: '다른 회원' });
  const resumed = resumeHintThread(loadChatbotThread('1', '2178'));
  assert.equal(resumed.locked, true);
  assert.equal(resumed.hintStage, 1);
  assert.ok(resumed.draftStage > resumed.hintStage);
  assert.deepEqual(visibleHistory(resumed.messages, resumed.hintStage), []);
  assert.deepEqual(visibleHistory(resumed.messages, 4), [messages[0]]);
  assert.deepEqual(visibleHistory(resumed.messages, 5), messages);
  assert.equal(loadChatbotThread('1', '2178').hintStage, 5);
  assert.equal(resumeHintThread(loadChatbotThread('1', '1000')).hintStage, 3);
  const other = resumeHintThread(loadChatbotThread('2', '2178'));
  assert.deepEqual([other.hintStage, other.messages, other.draft], [2, [], '다른 회원']);
  saveChatbotThread('1', '2178', { messages: [], draft: '' });
  assert.deepEqual(loadRecommendationMessages('1')[0].seen, ['1000', '2178']);
  saveRecommendationMessages('1', []);
  assert.equal(loadChatbotThread('1', '1000').hintStage, 3);
});

test('interruption keeps a draft or partial answer at its original stage, including legacy history', t => {
  useBrowserStorage(t);
  const legacy = { role: 'assistant', content: '예전 정답' };
  const question = { role: 'user', content: '풀이를 보여줘', hintStage: 5 };
  const thread = { messages: [legacy], draft: question.content, hintStage: 5, draftStage: 5 };
  const waiting = { controller: new AbortController(), thread, question, answer: '' };
  const stopped = interruptTurn(waiting);
  assert.equal(stopped.draft, question.content);
  assert.ok(waiting.controller.signal.aborted);
  const partial = interruptTurn({ ...waiting, controller: new AbortController(), answer: '코드 일부' });
  saveChatbotThread('1', '2178', { ...partial, hintStage: 2 });
  const saved = loadChatbotThread('1', '2178');
  assert.equal(saved.draft, '');
  assert.equal(saved.hintStage, 2);
  const messages = recentMessages(saved.messages);
  assert.deepEqual(visibleHistory(messages, 4), []);
  assert.deepEqual(visibleHistory(messages, 5), [
    { ...legacy, hintStage: 5 }, question, { role: 'assistant', content: '코드 일부', hintStage: 5, interrupted: true },
  ]);
  const finished = interruptTurn({ ...waiting, controller: new AbortController(), answer: '일부', completedAnswer: '전체' });
  assert.equal(finished.messages.at(-1).content, '전체');
  assert.ok(!finished.messages.at(-1).interrupted);
});
