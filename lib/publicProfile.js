import { validInstant } from './learning.js';
import { getBojProblemNumber } from './solvedAc.js';

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const text = value => typeof value === 'string' ? value.trim() || null : null;

function publicImage(url) {
  if (typeof url !== 'string' || !URL.canParse(url)) return null;
  const image = new URL(url);
  return image.protocol === 'https:' && !image.username && !image.password
    && (image.hostname === 'solved.ac' || image.hostname.endsWith('.solved.ac')) ? image.href : null;
}

function recentProblems(feed) {
  if (!Array.isArray(feed?.events)) return null;
  const latest = new Map();
  for (const event of feed.events) {
    if (!['solved', 'unsolved'].includes(event?.type) || !validInstant(event.occurredAt)) continue;
    const problem = event.problem;
    if (!Array.isArray(problem?.judgeIds) || problem.judgeIds.some(id => typeof id?.ojId !== 'string')) continue;
    const id = getBojProblemNumber(problem);
    if (!id) continue;
    const time = Date.parse(event.occurredAt);
    const previous = latest.get(id);
    if (previous && (previous.time > time || (previous.time === time && previous.type === 'unsolved'))) continue;
    latest.set(id, { time, type: event.type, problem });
  }
  return [...latest].filter(([, event]) => event.type === 'solved')
    .sort((a, b) => b[1].time - a[1].time).slice(0, 5).map(([id, { time, problem }]) => {
      const titles = Array.isArray(problem.titles) ? problem.titles : [];
      const title = text(titles.find(item => item?.language === 'ko')?.title) ?? text(titles[0]?.title);
      return { id, title, day: new Date(time + 9 * 3600000).toISOString().slice(0, 10) };
    });
}

// Only forward fields used by the member's learning screen. A missing day is
// unknown, even if the response includes counts for other days in the range.
export function publicProfile(user, dates, activity, feed) {
  const days = Array.isArray(activity?.days) ? new Map(activity.days.map(d => [d?.day, count(d?.solvedCount)])) : null;
  return {
    handle: user.handle, bio: text(user.bio), profileImageUrl: publicImage(user.profileImageUrl),
    badge: text(user.badge?.name) ? { name: text(user.badge.name), imageUrl: publicImage(user.badge.imageUrl) } : null,
    class: user.class <= 10 ? count(user.class) : null,
    classPlus: user.classPlus === true,
    rating: count(user.rating), solvedCount: count(user.solvedCount),
    currentStreak: count(user.currentStreak), maxStreak: count(user.maxStreak),
    ratingByProblemsSum: count(user.ratingByProblemsSum), ratingByClass: count(user.ratingByClass),
    ratingBySolvedCount: count(user.ratingBySolvedCount),
    activity: days && dates.map(day => ({ day, count: days.get(day) ?? null })),
    recent: recentProblems(feed),
  };
}
