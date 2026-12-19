import { fetchSolvedAc, getBojProblemNumber, getSolvedAcTags } from './solvedAc.js';
import { unavailableCoverage, validInstant } from './learning.js';
import { goalWeek } from './learningGoals.js';

const kstDay = time => new Date(time + 9 * 3600000).toISOString().slice(0, 10);

async function lookup(path, signal) {
  try {
    const response = await fetchSolvedAc(path, signal);
    return response?.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function attachTags(solves, signal) {
  if (!solves.length) return true;
  const catalog = await getSolvedAcTags();
  const pending = new Map(solves.map(solve => [solve.problemId, solve]));
  // The feed contains judge IDs but no tags. Match each search result back to
  // its BOJ ID, never infer tags from a neighboring problem or the user profile.
  // App-only solved.ac searches accept at most eight query clauses, even on a 50-result page.
  const batchSize = 8;
  for (let i = 0; i < Math.min(200, solves.length) && !signal.aborted; i += batchSize) {
    const q = solves.slice(i, i + batchSize).map(({ problemId }) => 'id:' + problemId).join(' | ');
    const page = await lookup('problems?' + new URLSearchParams({ q }), signal);
    if (!Array.isArray(page?.problems)) break;
    for (const problem of page.problems) {
      const id = getBojProblemNumber(problem);
      if (!pending.has(id) || !Array.isArray(problem.tags)) continue;
      const tags = problem.tags.filter(item => !item?.isMeta && typeof item?.key === 'string')
        .map(item => catalog.get(item.key) ?? item.key);
      pending.get(id).tags = [...new Set(tags)];
      pending.delete(id);
    }
  }
  return !pending.size;
}

export async function readSolves(member, requestSignal, now = Date.now(), includeWeek = false, includePrevious = false, withdrawn = []) {
  const empty = { solves: [], coverage: unavailableCoverage(now) };
  const { weekStart } = goalWeek(now);
  if (includeWeek && weekStart < empty.coverage.from) empty.coverage.from = weekStart;
  const previous = kstDay(Date.parse(weekStart) - 7 * 86400000);
  if (includePrevious && previous < empty.coverage.from) empty.coverage.from = previous;
  const { from, to } = empty.coverage;
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(9500)]);
  const path = 'users/' + encodeURIComponent(member.handle);
  const profile = await lookup(path, signal);
  if (String(profile?.id) !== member.solved_ac_id || profile?.handle?.toLowerCase() !== member.handle.toLowerCase()) return empty;
  const query = new URLSearchParams({ from, to, limit: '500' });
  const latest = new Map();
  let partial = false;
  let received = false;
  for (let page = 0; page < 3; page++) {
    const feed = await lookup(path + '/activity/feed?' + query, signal);
    if (!Array.isArray(feed?.events)) {
      if (!received) return empty;
      partial = true;
      break;
    }
    received = true;
    for (const event of feed.events) {
      if (!event?.type) partial = true;
      if (event?.type !== 'solved' && event?.type !== 'unsolved') continue;
      const problemId = getBojProblemNumber(event.problem);
      if (!problemId || !validInstant(event.occurredAt)) {
        partial = true;
        continue;
      }
      const time = Date.parse(event.occurredAt);
      if (kstDay(time) < from || time > now) continue;
      // Newest event wins, including a later withdrawal of a solve.
      const previous = latest.get(problemId);
      if (!previous || time > previous.time || (time === previous.time && event.type === 'unsolved')) {
        latest.set(problemId, { time, type: event.type });
      }
    }
    if (feed.nextCursor === null) break;
    if (!feed.nextCursor || page === 2 || query.get('before') === feed.nextCursor) {
      partial = true;
      break;
    }
    query.set('before', feed.nextCursor);
  }
  const solves = [];
  for (const [problemId, { type, time }] of latest) {
    if (type === 'solved') solves.push({ problemId, at: new Date(time).toISOString(), tags: [] });
    else withdrawn.push(problemId);
  }
  if (!await attachTags(solves, signal)) partial = true;
  return { solves, coverage: { from, to, status: partial ? 'partial' : 'complete' } };
}
