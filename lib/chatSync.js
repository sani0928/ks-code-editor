import { isHintStage, recentMessages } from './chatHints.js';
import { isProblemId } from './recommendationSearch.js';
import {
  readHintHistory, readRecommendationHistory, recommendationHistory, restoreHintHistory,
  restoreRecommendationHistory, saveRecommendationMessages, watchChat,
} from './storage.js';

// Reject unrecognized fields (including drafts) instead of saving a partially sanitized document.
function matches(value, normalized) {
  if (value === normalized) return true;
  if (!value || !normalized || typeof value !== 'object' || typeof normalized !== 'object') return false;
  if (Array.isArray(value) !== Array.isArray(normalized)) return false;
  const keys = Object.keys(value).filter(key => value[key] !== undefined);
  return keys.length === Object.keys(normalized).filter(key => normalized[key] !== undefined).length
    && keys.every(key => Object.hasOwn(normalized, key) && matches(value[key], normalized[key]));
}

export function validHints(value) {
  const ids = new Set();
  return Array.isArray(value) && value.every(thread => {
    if (!thread || Object.keys(thread).length !== 5) return false;
    const { id, messages, title, hintStage, updatedAt } = thread;
    if ((id !== 'general' && !isProblemId(id)) || ids.has(id)) return false;
    ids.add(id);
    return typeof title === 'string' && title.length <= 1000 && isHintStage(hintStage)
      && Number.isSafeInteger(updatedAt) && updatedAt >= 0 && Array.isArray(messages)
      && (messages.length > 0 || hintStage > 1) && messages.length <= 20 && matches(messages, recentMessages(messages));
  });
}

export function validRecommendations(value) {
  return Array.isArray(value) && value.length <= 40 && matches(value, recommendationHistory(value));
}

export function chatAdapters(memberId) {
  if (!memberId || memberId === 'guest') return [];
  function adapter(kind, read, valid, restore, summary) {
    return {
      kind, summary, read: () => read(memberId),
      apply(value) {
        if (!valid(value)) throw new Error('대화 형식을 확인해 주세요.');
        restore(memberId, value);
      },
      subscribe: listener => watchChat(memberId, kind, 'edit', listener),
    };
  }
  return [
    adapter('hints', readHintHistory, validHints, restoreHintHistory,
      rows => '대화 ' + rows.length + '개 · 메시지 ' + rows.reduce((sum, row) => sum + row.messages.length, 0) + '개'),
    {
      onDisabled: () => saveRecommendationMessages(memberId, [], true),
      ...adapter('recommendations', readRecommendationHistory, validRecommendations, restoreRecommendationHistory,
        rows => '메시지 ' + rows.length + '개 · 추천 문제 ' + rows.reduce((sum, row) => sum + row.problems.length, 0) + '개'),
    },
  ];
}
