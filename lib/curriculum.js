export const WEEK_COUNT = 4;

export function weekProgress(week, statuses, activities = [], reviews = [], now = Date.now()) {
  const states = week.tasks.map(task => {
    if (task.kind === 'problem') return statuses[task.problemId] ?? null;
    const since = Date.parse(task.assignedAt ?? week.start + 'T00:00:00+09:00');
    const passed = item => item.outcome === 'passed' && Date.parse(item.at) >= since && Date.parse(item.at) <= now;
    return activities.some(item => item.kind === 'review' && String(item.problemId) === task.problemId && passed(item))
      || reviews.some(note => String(note.problemId) === task.problemId && note.attempts.slice(1).some(passed));
  });
  const count = states.filter(Boolean).length;
  return { states, count, total: states.length, ready: count === states.length, unknown: states.includes(null) };
}

export function reopenLastWeek(plan) {
  const last = plan.weeks.findLastIndex(week => week.done);
  if (last < 0) return null;
  return { ...plan, weeks: plan.weeks.map((week, i) => i === last ? { ...week, done: false } : week) };
}
export const PROBLEM_MINUTES = 30;
const REVIEW_MINUTES = 15;
const validId = id => /^[1-9]\d{0,8}$/.test(id);
const dayMs = 86400000;

export function kstDate(time = Date.now()) {
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}

export function addDays(date, days) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

// The shared store accepts opaque JSON. Do not let an unreadable plan break
// the other learning tabs or silently replace a plan from a newer version.
export function isCurriculum(plan) {
  return plan?.version === 1 && Number.isInteger(plan.goal) && plan.goal >= 1 && plan.goal <= 30
    && Number.isInteger(plan.minutes) && plan.minutes > 0 && plan.minutes <= 10080 && typeof plan.basis === 'string'
    && Array.isArray(plan.weeks) && plan.weeks.length === WEEK_COUNT && plan.weeks.every((week, index) =>
      typeof week?.done === 'boolean' && (!week.done || !index || plan.weeks[index - 1].done)
      && typeof week.start === 'string' && /^\d{4}-\d\d-\d\d$/.test(week.start)
      && Number.isFinite(Date.parse(week.start)) && addDays(week.start, 0) === week.start
      && (!index || week.start >= addDays(plan.weeks[index - 1].start, 7))
      && typeof week.topic === 'string' && typeof week.reason === 'string'
      && Array.isArray(week.tasks) && week.tasks.every(task =>
        typeof task?.problemId === 'string' && validId(task.problemId) && typeof task.topic === 'string'
        && (task.kind === 'review' && task.minutes === REVIEW_MINUTES
          || task.kind === 'problem' && task.minutes === PROBLEM_MINUTES
            && typeof task.title === 'string' && typeof task.tier === 'string')));
}

// Keep raw notes, attempts and problem labels in the editor. Count the last
// 28 KST dates once per problem, even when both sources reflect a retry.
export function learningSummary({ activities = [], solves = [], reviews = [], coverage }, now = Date.now()) {
  const today = kstDate(now);
  const firstDay = addDays(today, -27);
  const from = Date.parse(firstDay + 'T00:00:00+09:00');
  const recent = item => validId(item.problemId) && Date.parse(item.at) >= from && Date.parse(item.at) <= now;
  const solved = new Set(solves.filter(recent).map(item => String(item.problemId)));
  const tried = new Set();
  const failures = new Map();
  const results = new Map();
  function observe(id, attempt, review, source) {
    const at = Date.parse(attempt.at);
    if (!validId(id) || !(at >= from && at <= now)) return;
    tried.add(id);
    if (!['failed', 'passed'].includes(attempt.outcome)) return;
    if (review && !(results.get(id)?.at > at)) results.set(id, { at, outcome: attempt.outcome });
    const row = failures.get(id) ?? { note: [], activity: [], passed: 0 };
    if (attempt.outcome === 'failed') row[source].push(at);
    else row.passed = Math.max(row.passed, at);
    failures.set(id, row);
  }
  for (const item of activities) observe(String(item.problemId), item, item.kind === 'review', 'activity');
  for (const note of reviews) {
    for (const [index, attempt] of note.attempts.entries()) {
      observe(String(note.problemId), attempt, index > 0, 'note');
    }
  }
  const repeated = new Set();
  for (const [id, row] of failures) {
    if (!solved.has(id) && [row.note, row.activity].some(times => times.filter(at => at > row.passed).length >= 2)) {
      repeated.add(id);
    }
  }
  const outcomes = [...results.values()];
  const coversWindow = coverage?.from <= firstDay && coverage?.to >= today;
  const counts = {
    solved: solved.size, attempted: tried.size, repeated: repeated.size,
    reviewPassed: outcomes.filter(item => item.outcome === 'passed').length,
    reviewFailed: outcomes.filter(item => item.outcome === 'failed').length,
    coverage: coverage?.status === 'complete' && coversWindow ? 'complete'
      : ['partial', 'complete'].includes(coverage?.status) ? 'partial' : 'unavailable',
  };
  const solveFrom = coverage?.from > firstDay ? coverage.from : firstDay;
  const solveTo = coverage?.to < today ? coverage.to : today;
  return { counts, solved, repeated, solveFrom, solveTo };
}

export function pace(counts) {
  if (counts.repeated || counts.reviewFailed) {
    return { shift: -1, limit: 2, reason: counts.repeated
      ? '반복 실패를 반영해 쉬운 문제부터 주 2개까지 연습해요.'
      : '최근 복습에서 실패해 쉬운 문제부터 다시 연습해요.' };
  }
  if (counts.solved >= 3 || counts.reviewPassed >= 2) {
    return { shift: 1, limit: 4, reason: counts.solved >= 3
      ? '최근 3문제 이상 해결해 목표에 가까운 문제로 진도를 높여요.'
      : '복습을 2문제 이상 통과해 새 문제 비중을 늘려요.' };
  }
  return { shift: 0, limit: 3, reason: counts.attempted || counts.solved
    ? '최근 학습량을 고려해 현재 수준부터 단계적으로 연습해요.'
    : '최근 기록이 적어 기준 난이도부터 시작해요.' };
}

export function changeStart(weeks, index, start) {
  return weeks.map((week, i) => week.done || i < index ? week : { ...week, start: addDays(start, 7 * (i - index)) });
}

export function preparePlan({ goal, minutes, weeks, reviews, summary }) {
  const { counts, solved, repeated } = summary;
  const pending = reviews.filter(note => {
    const latest = note.attempts.at(-1);
    return validId(note.problemId) && latest && (latest.outcome !== 'passed'
      || kstDate(Date.parse(latest.at)) < note.dueDate);
  })
    .sort((a, b) => Number(repeated.has(String(b.problemId))) - Number(repeated.has(String(a.problemId)))
      || a.dueDate.localeCompare(b.dueDate));
  const used = new Set();
  const slots = [];
  const draft = weeks.map(week => {
    if (week.done) return week;
    const end = addDays(week.start, 6);
    const tasks = [];
    for (const note of pending) {
      const problemId = String(note.problemId);
      if (tasks.length >= 2 || (tasks.length + 1) * REVIEW_MINUTES > minutes) break;
      if (used.has(problemId) || note.dueDate > end && !repeated.has(problemId)) continue;
      used.add(problemId);
      tasks.push({ kind: 'review', problemId, minutes: REVIEW_MINUTES,
        topic: note.tags[0] || '오답', repeated: repeated.has(problemId) });
    }
    const available = minutes - tasks.length * REVIEW_MINUTES;
    slots.push(Math.min(pace(counts).limit, Math.floor(available / PROBLEM_MINUTES)));
    return { start: week.start, done: false, tasks };
  });
  const omit = new Set([...draft.flatMap(week => week.tasks.map(task => String(task.problemId))), ...solved]);
  return { draft, request: { goal, minutes, counts, slots, omit: [...omit].slice(0, 500) } };
}

export function assemblePlan({ draft, request }, { groups = [], basis = '' } = {}) {
  const { goal, minutes, counts, slots } = request;
  let index = 0;
  const weeks = draft.map(week => {
    if (week.done) return week;
    const problems = groups[index] ?? [];
    const tasks = [...week.tasks.map(task => ({ ...task, assignedAt: new Date().toISOString() })), ...problems];
    const topics = [...new Set(tasks.map(task => task.topic))];
    const reason = [
      week.tasks.some(task => task.repeated) ? (index === 0 && slots[index] ? '' : '반복 오답을 먼저 복습해요.')
        : week.tasks.length ? '복습일에 맞춰 오답을 먼저 풀어요.' : '',
      index === 0 && slots[index] ? pace(counts).reason : '',
      !slots[index] ? '남은 시간이 30분 미만이라 새 문제를 넣지 않았어요.'
        : problems.length < slots[index] ? '확인된 후보가 부족해 일부만 배정했어요.' : '',
    ].filter(Boolean).join(' ');
    index++;
    return { ...week, tasks, topic: topics.join(' · ') || '미배정', reason };
  });
  return { version: 1, goal, minutes, basis, weeks };
}

export function readPlanRequest(body) {
  if (!body || typeof body !== 'object') return null;
  const { goal, minutes, slots, omit, counts } = body;
  const within = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  if (!within(goal, 1, 30) || !within(minutes, 1, 10080)
    || !Array.isArray(omit) || omit.length > 500 || !omit.every(id => typeof id === 'string' && validId(id))
    || !['complete', 'partial', 'unavailable'].includes(counts?.coverage)) return null;
  const summary = { coverage: counts.coverage };
  for (const key of ['solved', 'attempted', 'repeated', 'reviewPassed', 'reviewFailed']) {
    if (!within(counts[key], 0, 1000000)) return null;
    summary[key] = counts[key];
  }
  if (!Array.isArray(slots) || !within(slots.length, 1, WEEK_COUNT) || !slots.some(Boolean)
    || !slots.every(n => within(n, 0, pace(summary).limit) && n * PROBLEM_MINUTES <= minutes)) return null;
  return { goal, minutes, slots, omit, counts: summary };
}

export function targetLevels({ goal, counts, slots }, baseline) {
  const start = Math.max(1, Math.min(goal, baseline + pace(counts).shift));
  return slots.map((_, i) => Math.min(goal, start + i));
}

// Model output is an ordering hint only. Keep the identity and labels from
// verified Phase 3 details, distributing scarce candidates across the weeks.
export function assignCandidates(cards, slots, levels, order) {
  const ranked = Array.isArray(order) ? order.filter(i => Number.isInteger(i) && cards[i]) : [];
  const pool = [...new Set([...ranked, ...cards.keys()])].map(i => cards[i]);
  const groups = slots.map(() => []);
  for (let round = 0; round < Math.max(...slots); round++) {
    for (const [index, capacity] of slots.entries()) {
      if (round >= capacity || !pool.length) continue;
      const score = (item, position) => Math.abs(item.level - levels[index]) * 3 + position;
      const best = pool.reduce((at, item, i) => score(item, i) < score(pool[at], at) ? i : at, 0);
      const [card] = pool.splice(best, 1);
      groups[index].push({ kind: 'problem', problemId: card.id, title: card.title,
        tier: card.tier, topic: card.tags[0] || '종합 연습', minutes: PROBLEM_MINUTES });
    }
  }
  return groups;
}
