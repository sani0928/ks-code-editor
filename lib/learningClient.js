import { learningVersion } from './learning.js';

export async function requestLearning(memberId, write, source = '') {
  const options = { cache: 'no-store', signal: AbortSignal.timeout(14000) };
  if (write) {
    options.method = 'PUT';
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify({ ...write, memberId, version: learningVersion });
  }
  const response = await fetch('/api/learning' + source, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || '학습 기록을 확인하지 못했습니다.'), { status: response.status });
  if (data.memberId !== memberId) throw Object.assign(new Error('로그인 계정이 바뀌었습니다.'), { status: 403 });
  if ((!source || source === '/goals') && !write && data.version !== learningVersion) throw new Error('학습 기록 버전을 확인해 주세요.');
  return data;
}

export function withActivity(data, event) {
  if (!data || data.activities.some(item => item.id === event.id)) return data;
  return { ...data, activities: [...data.activities, event] };
}

export function withDocument(data, write, result) {
  const key = write.kind === 'plan' ? 'plan' : result.value.problemId;
  const revisions = { ...data.revisions, [key]: result.revision };
  if (key === 'plan') return { ...data, revisions, plan: result.value, planHistory: result.planHistory ?? data.planHistory };
  const reviews = data.reviews.filter(item => item.problemId !== key);
  return { ...data, revisions, reviews: [...reviews, result.value] };
}

export function readRecovery(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}

export function storeRecovery(key, value) {
  try {
    if (value == null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
