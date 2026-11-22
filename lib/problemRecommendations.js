import { fetchSolvedAc, getBojProblem, getBojProblemNumber } from './solvedAc.js';
import { convertTierLevel } from './utils.js';

const validTag = key => typeof key === 'string' && /^[a-z0-9_]{1,40}$/.test(key);
const validNumber = value => typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value);
const boundedLevel = value => Number.isInteger(value) && value >= 1 && value <= 30;
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;

export function tagProgress(profile, progress) {
  const rows = new Map();
  for (const { key, rating, solvedCount } of Array.isArray(profile?.tagRatings) ? profile.tagRatings : []) {
    if (validTag(key) && nonnegative(solvedCount)) {
      rows.set(key, { key, solved: solvedCount, ...(nonnegative(rating) && { rating }) });
    }
  }
  for (const { key, solved, tried } of Array.isArray(progress?.items) ? progress.items : []) {
    if (validTag(key) && nonnegative(solved) && nonnegative(tried)) {
      rows.set(key, { ...rows.get(key), key, solved, tried });
    }
  }
  return [...rows.values()];
}

export function practiceTags(stats, catalog) {
  return stats.filter(row => Number.isInteger(row.rating) && (!catalog.size || catalog.has(row.key)))
    .sort((a, b) => a.solved - b.solved || a.rating - b.rating || a.key.localeCompare(b.key))
    .slice(0, 5);
}

export function recommendationPlan(input, stats, catalog, tier) {
  let action = ['search', 'profile', 'clarify'].includes(input?.action) ? input.action : 'clarify';
  const knownTags = catalog.size ? catalog : new Map(stats.map(row => [row.key, row.key]));
  const requestedTags = Array.isArray(input?.tags) ? input.tags.filter(key => validTag(key) && knownTags.has(key)) : [];
  if (input?.tags?.length && !requestedTags.length) action = 'clarify';
  const weakerTags = input?.focus === 'practice' && !requestedTags.length ? practiceTags(stats, catalog) : [];
  const target = tier > 0 ? Math.min(tier, 30) : 5;
  const hasMin = boundedLevel(input?.minLevel);
  const hasMax = boundedLevel(input?.maxLevel);
  const min = hasMin ? input.minLevel : Math.max(1, Math.min(target - 2, hasMax ? input.maxLevel - 2 : 30));
  const max = hasMax ? input.maxLevel : Math.min(30, Math.max(target + 1, min + 2));
  if (min > max) action = 'clarify';
  return {
    action, min, max,
    tags: [...new Set(requestedTags)].slice(0, 2),
    practice: weakerTags[0] ?? null,
    number: Number.isInteger(input?.count) ? Math.min(5, Math.max(1, input.count)) : 3,
    status: ['tried', 'unsolved', 'any'].includes(input?.status) ? input.status : 'auto',
    reference: validNumber(input?.reference) ? input.reference : null,
    omit: Array.isArray(input?.omit) ? input.omit.filter(validNumber).slice(0, 10) : [],
  };
}

function levelCode(level) {
  return `${'bsgpdr'[Math.floor((level - 1) / 5)]}${5 - ((level - 1) % 5)}`;
}

function problemCard(problem, catalog) {
  const id = getBojProblemNumber(problem);
  const titles = Array.isArray(problem?.titles) ? problem.titles : [];
  const title = titles.find(item => item?.language === 'ko')?.title ?? titles.find(item => item?.isOriginal)?.title ?? titles[0]?.title;
  if (!id || !boundedLevel(problem.level) || typeof title !== 'string' || !title.trim()) return null;
  const keys = Array.isArray(problem.tags) ? problem.tags.filter(tag => !tag.isMeta && validTag(tag.key)).map(tag => tag.key) : [];
  return {
    id, title: title.slice(0, 180), level: problem.level, tier: convertTierLevel(problem.level), keys,
    tags: keys.slice(0, 4).map(key => catalog.get(key) ?? key),
    solvedCount: nonnegative(problem.solvedUserCount) ? problem.solvedUserCount : null,
  };
}

export async function findRecommendations(plan, catalog, access, signal) {
  if (['unsolved', 'tried'].includes(plan.status) && !access) return { needsConnection: true, problems: [] };
  const filterStatus = access && plan.status !== 'any';
  const tags = [...plan.tags];
  if (plan.reference && !tags.length) {
    const original = await getBojProblem(plan.reference, signal);
    const key = original?.tags?.find(tag => !tag.isMeta && validTag(tag.key) && (!catalog.size || catalog.has(tag.key)))?.key;
    if (!key) return { referenceUnavailable: true, problems: [] };
    tags.push(key);
  }
  if (!tags.length && plan.practice) tags.push(plan.practice.key);
  const levels = `*${levelCode(plan.min)}..${levelCode(plan.max)}`;
  const query = [levels, ...tags.map(key => `#${key}`)].join(' ');
  const rejected = new Set([plan.reference, ...plan.omit]);
  const problems = [];
  let incomplete = false;
  for (let page = 1; page <= (filterStatus ? 2 : 1) && problems.length < plan.number; page++) {
    const params = new URLSearchParams({ q: query, sort: 'solved', direction: 'desc', page: String(page) });
    const response = await fetchSolvedAc(`problems?${params}`, signal);
    if (!response?.ok) throw new Error('solved.ac problem search failed');
    const result = await response.json();
    if (!Array.isArray(result.problems)) throw new Error('Invalid solved.ac problem list');

    const candidates = [];
    for (const item of result.problems) {
      const card = problemCard(item, catalog);
      if (!card || rejected.has(card.id) || card.level < plan.min || card.level > plan.max
        || !tags.every(key => card.keys.includes(key))) continue;
      rejected.add(card.id);
      candidates.push(card);
    }
    if (!filterStatus) {
      problems.push(...candidates.slice(0, plan.number));
      break;
    }
    const limit = Math.min(candidates.length, 12);
    for (let i = 0; i < limit && problems.length < plan.number; i += 6) {
      const checked = await Promise.all(candidates.slice(i, Math.min(limit, i + 6)).map(async card => {
        const detail = await getBojProblem(card.id, signal, access.token);
        if (!detail || ![null, 'solved', 'partial', 'tried'].includes(detail.userStatus)) {
          incomplete = true;
          return null;
        }
        if (plan.status === 'tried' ? !['partial', 'tried'].includes(detail.userStatus) : detail.userStatus === 'solved') return null;
        return { ...card, status: detail.userStatus };
      }));
      problems.push(...checked.filter(Boolean).slice(0, plan.number - problems.length));
    }
    if (result.problems.length < 50) break;
  }
  return { problems, incomplete, tags, filtered: Boolean(filterStatus) };
}
