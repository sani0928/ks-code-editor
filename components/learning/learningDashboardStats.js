const dayMs = 86_400_000;
const kstOffset = 9 * 3_600_000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
const activityKinds = new Set(['test', 'review']);
const activityOutcomes = new Set(['passed', 'failed', 'unverified']);
const tagOrder = new Intl.Collator('ko');

const dateAt = day => new Date(day * dayMs).toISOString().slice(0, 10);
const dayInKst = time => Math.floor((time + kstOffset) / dayMs);

function calendarDay(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return null;
  const day = Date.parse(value) / dayMs;
  return Number.isFinite(day) && dateAt(day) === value ? day : null;
}

function recordTime(value) {
  if (typeof value !== 'string') return NaN;
  const day = calendarDay(value.slice(0, 10));
  if (day === null) return NaN;
  if (value.length === 10) return day * dayMs - kstOffset;
  return timePattern.test(value) ? Date.parse(value) : NaN;
}

function problemNumber(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const normalized = typeof value === 'string' ? value.trim() : value;
  if (typeof normalized === 'string' && !/^\d+$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number > 0 && number <= 999_999_999 ? String(number) : null;
}

function tagsOf(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(tag => typeof tag === 'string').map(tag => tag.trim()).filter(Boolean);
}

function solvedHistory(solves, now) {
  const history = new Map();
  for (const solve of solves) {
    const problemId = problemNumber(solve?.problemId);
    const time = recordTime(solve?.at);
    if (!problemId || !Number.isFinite(time) || time > now) continue;
    const existing = history.get(problemId);
    const firstSolve = Math.min(time, existing?.time ?? time);
    const tags = new Set([...(existing?.tags ?? []), ...tagsOf(solve.tags)]);
    history.set(problemId, { day: dayInKst(firstSolve), time: firstSolve, tags });
  }
  return history;
}

function editorHistory(activities, now) {
  const seen = new Set();
  const history = [];
  for (const activity of activities) {
    if (!activityKinds.has(activity?.kind) || !activityOutcomes.has(activity.outcome)) continue;
    const id = typeof activity.id === 'string' || Number.isSafeInteger(activity.id) ? String(activity.id).trim() : '';
    const time = recordTime(activity.at);
    if (!id || seen.has(id) || !Number.isFinite(time) || time > now) continue;
    seen.add(id);
    history.push({ ...activity, time, day: dayInKst(time), problemId: problemNumber(activity.problemId) });
  }
  return history;
}

function streaks(days, today) {
  let previous = null;
  let run = 0;
  let longest = 0;
  for (const day of [...days].sort((a, b) => a - b)) {
    run = previous !== null && day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current: previous !== null && previous >= today - 1 ? run : 0, longest };
}

function monthCoverage(coverage, firstDay, today, confirmedCount) {
  const from = calendarDay(coverage?.from);
  const to = calendarDay(coverage?.to);
  const overlaps = ['complete', 'partial'].includes(coverage?.status)
    && from !== null && to !== null && from <= to && to >= firstDay && from <= today;
  if (!overlaps) return { status: confirmedCount ? 'partial' : 'unavailable' };

  const complete = coverage.status === 'complete' && from <= firstDay && to >= today;
  return {
    status: complete ? 'complete' : 'partial',
    from: dateAt(Math.max(firstDay, from)),
    to: dateAt(Math.min(today, to)),
  };
}

function addTaggedProblem(byTag, problemId, tags, source) {
  for (const tag of tags) {
    if (!byTag.has(tag)) byTag.set(tag, { solved: new Set(), attempted: new Set() });
    byTag.get(tag)[source].add(problemId);
  }
}

export function summarizeLearningDashboard({ activities = [], solves = [], coverage } = {}, now = Date.now()) {
  const today = dayInKst(now);
  const todayDate = dateAt(today);
  const firstDay = calendarDay(`${todayDate.slice(0, 7)}-01`);
  const year = Number(todayDate.slice(0, 4));
  const month = Number(todayDate.slice(5, 7));
  const lastDay = Date.UTC(year, month, 0) / dayMs;
  const editor = editorHistory(activities, now);
  const solved = solvedHistory(solves, now);
  const studyDays = new Set(editor.map(event => event.day));
  const byTag = new Map();
  let solvedCount = 0;

  for (const [id, solve] of solved) {
    if (solve.day < firstDay) continue;
    solvedCount += 1;
    addTaggedProblem(byTag, id, solve.tags, 'solved');
  }

  const latestAttempt = new Map();
  for (const event of editor) {
    if (event.day < firstDay || !event.problemId) continue;
    addTaggedProblem(byTag, event.problemId, tagsOf(event.tags), 'attempted');
    const latest = latestAttempt.get(event.problemId);
    if (!latest || event.time > latest.time) latestAttempt.set(event.problemId, event);
  }

  const days = Array.from({ length: lastDay - firstDay + 1 }, (_, index) => {
    const day = firstDay + index;
    return { date: dateAt(day), active: studyDays.has(day), today: day === today, future: day > today };
  });

  return {
    period: { year, month, from: dateAt(firstDay), to: todayDate, firstWeekday: (firstDay + 3) % 7 },
    days,
    solvedCount,
    coverage: monthCoverage(coverage, firstDay, today, solvedCount),
    studyDayCount: days.filter(day => day.active).length,
    streaks: streaks(studyDays, today),
    tags: Array.from(byTag, ([tag, counts]) => ({ tag, solved: counts.solved.size, attempted: counts.attempted.size }))
      .sort((a, b) => b.solved + b.attempted - a.solved - a.attempted || tagOrder.compare(a.tag, b.tag)),
    recent: [...latestAttempt.values()].sort((a, b) => b.time - a.time).slice(0, 5)
      .map(({ problemId, day, kind, outcome }) => ({ problemId, date: dateAt(day), kind, outcome, solved: solved.has(problemId) })),
  };
}
