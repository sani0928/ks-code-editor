import { addDays, kstDate } from './curriculum.js';
import { validInstant } from './learning.js';

export const defaultGoals = Object.freeze({
  enabled: false, weeklyTarget: 3, showWidget: false, notificationsEnabled: false,
});

export function normalizeGoals(value) {
  const { enabled, weeklyTarget, showWidget, notificationsEnabled } = value ?? {};
  if (![enabled, showWidget, notificationsEnabled].every(item => typeof item === 'boolean')
    || !Number.isInteger(weeklyTarget) || weeklyTarget < 1 || weeklyTarget > 100) return null;
  return { enabled, weeklyTarget, showWidget: enabled && showWidget, notificationsEnabled: enabled && notificationsEnabled };
}

export function goalWeek(now = Date.now()) {
  const today = kstDate(now);
  const weekStart = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  return { today, weekStart, weekEnd: addDays(weekStart, 6) };
}

const validId = id => ['number', 'string'].includes(typeof id) && /^[1-9]\d{0,8}$/.test(id);

export function goalProgress(settings, { activities = [], reviews = [] } = {}, external, now = Date.now()) {
  const { weekStart, weekEnd, today } = goalWeek(now);
  const start = Date.parse(weekStart + 'T00:00:00+09:00');
  const source = external?.coverage;
  const available = ['complete', 'partial'].includes(source?.status) && Array.isArray(external.solves)
    && source.from <= source.to && source.to >= weekStart && source.from <= today;
  const coverage = !available ? 'unavailable'
    : source.status === 'complete' && source.from <= weekStart && source.to >= today ? 'complete' : 'partial';

  const solved = new Map();
  const tags = new Map();
  const passed = new Map();
  function remember(map, id, time) {
    map.set(id, Math.min(time, map.get(id) ?? time));
  }
  for (const item of available ? external.solves : []) {
    if (!validId(item?.problemId) || !validInstant(item.at)) continue;
    const time = Date.parse(item.at);
    if (time < start || time > now || kstDate(time) < source.from || kstDate(time) > source.to) continue;
    remember(solved, String(item.problemId), time);
    for (const tag of Array.isArray(item.tags) ? item.tags : []) {
      if (typeof tag === 'string' && tag.trim()) remember(tags, tag.trim(), time);
    }
  }

  // A run records an activity even if the user never saves the retry. A saved
  // attempt may arrive before that activity, with a different ID and timestamp.
  function review(id, item) {
    if (!validId(id) || item?.outcome !== 'passed' || !validInstant(item.at)) return;
    const time = Date.parse(item.at);
    if (time >= start && time <= now) remember(passed, String(id), time);
  }
  for (const item of activities) if (item.kind === 'review') review(item.problemId, item);
  let pendingReview = false;
  for (const note of reviews) {
    const attempts = note.attempts ?? [];
    for (const attempt of attempts.slice(1)) review(note.problemId, attempt);
    const latest = attempts.at(-1);
    if (latest && note.dueDate <= today && !passed.has(String(note.problemId))
      && (latest.outcome !== 'passed' || kstDate(Date.parse(latest.at)) < note.dueDate)) pendingReview = true;
  }

  const solvedCount = solved.size || coverage === 'complete' ? solved.size : null;
  const milestones = [];
  function add(key, title, description, time) {
    milestones.push({ id: weekStart + ':' + key, title, description, date: kstDate(time) });
  }
  if (settings.enabled) {
    if (solved.size >= settings.weeklyTarget) {
      const times = [...solved.values()].sort((a, b) => a - b);
      add('target', '주간 목표 달성', 'solved.ac에서 이번 주 ' + settings.weeklyTarget + '문제 해결을 확인했어요.', times[settings.weeklyTarget - 1]);
    }
    if (passed.size) {
      add('review', '복습 완료', '이번 주 에디터 재도전에서 ' + passed.size + '문제를 통과했어요.', Math.min(...passed.values()));
    }
    for (const [tag, time] of [...tags].sort(([a], [b]) => a.localeCompare(b, 'ko'))) {
      add('tag:' + tag, tag + ' 해결', coverage === 'complete'
        ? '이번 주 solved.ac에서 확인한 이 유형의 가장 이른 해결 기록이에요.'
        : '이번 주 solved.ac에서 이 유형의 해결을 확인했어요. 일부 기록만 조회됐어요.', time);
    }
  }
  const nextAction = pendingReview ? { kind: 'review', label: '오답노트에서 한 문제 복습하기' }
    : coverage === 'unavailable' ? { kind: 'practice', label: '에디터에서 한 문제 연습하기' }
      : { kind: 'recommend', label: '한 문제 추천받기' };
  return { weekStart, weekEnd, solvedCount, reviewCount: passed.size, coverage, milestones, nextAction, notice: null };
}
