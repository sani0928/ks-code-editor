import { fetchSolvedAc, getBojProblem, getBojProblemNumber } from './solvedAc.js';
import { convertTierLevel } from './utils.js';

const validTag = key => typeof key === 'string' && /^[a-z0-9_]{1,40}$/.test(key);
const validNumber = value => typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value);
const boundedLevel = value => Number.isInteger(value) && value >= 1 && value <= 30;
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const searchPageLimit = 3;
const solveCheckLimit = 36;
const solveCheckBatchSize = 6;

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
  return stats.filter(row => (!catalog.size || catalog.has(row.key)) && (Number.isInteger(row.rating) || row.tried !== undefined))
    .sort((a, b) => a.solved - b.solved || Number(b.tried >= 5) - Number(a.tried >= 5)
      || (b.tried ?? 0) - (a.tried ?? 0) || (a.rating ?? Infinity) - (b.rating ?? Infinity) || a.key.localeCompare(b.key))
    .slice(0, 5);
}

const tierNames = ['브론즈|bronze', '실버|silver', '골드|gold', '플래티넘|platinum', '다이아몬드|다이아|diamond', '루비|ruby'];
const tierPattern = new RegExp('(' + tierNames.join('|') + ')\\s*(III|IV|II|I|V|[1-5])(?![A-Za-z0-9])', 'gi');
const tierIndex = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
const tierMention = new RegExp(tierNames.join('|') + '|\\b[bsgpdr][1-5]\\b|(?:난이도|레벨|level)\\s*\\d', 'i');
const alternativeTags = /(?:또는|혹은|둘 중 하나|\bor\b)/i;

function mentionedTags(question, catalog) {
  const text = question.toLowerCase();
  return [...catalog].filter(([key, name]) => validTag(key) && (
    new RegExp('\\b' + key + '\\b', 'i').test(text)
    || (name !== key && typeof name === 'string' && text.includes(name.toLowerCase()))
  )).map(([key]) => key);
}

function explicitBounds(question) {
  const matches = [...question.matchAll(tierPattern)];
  if (matches.length !== 1) return null;
  const [mention, name, division] = matches[0];
  const league = tierNames.findIndex(names => names.split('|').includes(name.toLowerCase()));
  const level = 6 + league * 5 - (tierIndex[division.toUpperCase()] ?? Number(division));
  const suffix = question.slice(matches[0].index + mention.length).trimStart();
  if (/^(이하|이내|까지)/.test(suffix)) return { min: 1, max: level };
  if (/^이상/.test(suffix)) return { min: level, max: 30 };
  if (/^(미만|보다\s*쉬)/.test(suffix)) return { min: 1, max: level - 1 };
  if (/^(초과|보다\s*어려)/.test(suffix)) return { min: level + 1, max: 30 };
  if (/^(정도|전후|쯤|근처)/.test(suffix)) return { min: Math.max(1, level - 1), max: Math.min(30, level + 1) };
  return /^\s*(난이도|등급|문제|인\b)/.test(suffix) ? { min: level, max: level } : null;
}

export function recommendationPlan(input, stats, catalog, tier, { question, previous = [], previousQuestion = '' } = {}) {
  let action = ['search', 'profile', 'clarify'].includes(input?.action) ? input.action : 'clarify';
  const knownTags = catalog.size ? catalog : new Map(stats.map(row => [row.key, row.key]));
  const requestedTags = Array.isArray(input?.tags) ? input.tags.filter(key => validTag(key) && knownTags.has(key)) : [];
  const target = tier > 0 ? Math.min(tier, 30) : 5;
  const omit = Array.isArray(input?.omit) ? input.omit.filter(validNumber).slice(0, 10) : [];
  const verifiedOmit = omit.filter(id => previous.includes(id));
  const excludePrevious = previous.length > 0 && (input?.excludePrevious === true
    || /(?:방금|이전|직전|아까|같은 조건).*(?:제외|빼|다른|더)|(?:다른|더)\s*문제/.test(question ?? '')
    || verifiedOmit.length > 0);
  const previousTags = excludePrevious && !mentionedTags(question ?? '', knownTags).length
    ? mentionedTags(previousQuestion, knownTags) : [];
  const tags = requestedTags.length ? requestedTags : previousTags;
  if (input?.tags?.length && !tags.length) action = 'clarify';
  const weakerTags = input?.focus === 'practice' && !tags.length ? practiceTags(stats, catalog) : [];
  const reuseDifficulty = excludePrevious && !tierMention.test(question ?? '');
  const bounds = typeof question === 'string' && (explicitBounds(question) || (reuseDifficulty && explicitBounds(previousQuestion)));
  const canUseModelBounds = question === undefined || (input?.difficulty === 'explicit'
    && tierMention.test(reuseDifficulty ? previousQuestion : question));
  const hasMin = canUseModelBounds && boundedLevel(input?.minLevel);
  const hasMax = canUseModelBounds && boundedLevel(input?.maxLevel);
  const min = bounds ? bounds.min : hasMin ? input.minLevel : hasMax ? 1 : Math.max(1, target - 2);
  const max = bounds ? bounds.max : hasMax ? input.maxLevel : hasMin ? 30 : Math.min(30, target + 1);
  if (min > max) action = 'clarify';
  return {
    action, min, max,
    tags: [...new Set(tags)].slice(0, 2),
    tagMatch: input?.tagMatch === 'any' || alternativeTags.test(question ?? '')
      || (previousTags.length > 0 && alternativeTags.test(previousQuestion)) ? 'any' : 'all',
    practice: weakerTags[0] ?? null,
    number: Number.isInteger(input?.count) ? Math.min(5, Math.max(1, input.count)) : 3,
    status: ['tried', 'unsolved', 'any'].includes(input?.status) ? input.status : 'auto',
    reference: validNumber(input?.reference) ? input.reference : null,
    omit: question === undefined ? omit : excludePrevious ? (verifiedOmit.length ? verifiedOmit : previous) : [],
    profileMetric: input?.profileMetric === 'rating' ? 'rating' : null,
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

async function searchProblems(terms, page, signal) {
  const params = new URLSearchParams({ q: terms.join(' '), sort: 'solved', direction: 'desc', page: String(page) });
  const response = await fetchSolvedAc(`problems?${params}`, signal);
  if (!response?.ok) throw new Error('solved.ac problem search failed');
  const result = await response.json();
  if (!Array.isArray(result.problems)) throw new Error('Invalid solved.ac problem list');
  return result;
}

function hasQueryProblem(result) {
  return result.diagnostics?.some(issue => issue.severity === 'error' ||
    ['unknown-handle', 'me-without-viewer', 'unimplemented-filter'].includes(issue.code));
}

export async function findRecommendations(plan, catalog, { token, handle }, signal) {
  const filterStatus = plan.status !== 'any';
  const statusTerms = filterStatus && /^[a-z0-9_]{1,64}$/i.test(handle) ? [`-@${handle}`] : [];
  if (statusTerms.length && plan.status === 'tried') statusTerms.unshift(`t@${handle}`);
  const tags = [...plan.tags];
  if (plan.reference && !tags.length) {
    const original = await getBojProblem(plan.reference, signal);
    const key = original?.tags?.find(tag => !tag.isMeta && validTag(tag.key) && (!catalog.size || catalog.has(tag.key)))?.key;
    if (!key) return { referenceUnavailable: true, problems: [] };
    tags.push(key);
  }
  if (!tags.length && plan.practice) tags.push(plan.practice.key);
  const levels = `*${levelCode(plan.min)}..${levelCode(plan.max)}`;
  const matchAnyTag = plan.tagMatch === 'any' && tags.length > 1;
  const tagGroups = matchAnyTag ? tags.map(key => [key]) : [tags];
  const rejected = new Set([plan.reference, ...plan.omit]);
  const problems = [];
  let incomplete = false;
  let remainingChecks = solveCheckLimit;
  for (let page = 1; page <= searchPageLimit && problems.length < plan.number; page++) {
    const lists = await Promise.all(tagGroups.map(async group => {
      const terms = [levels, ...group.map(key => `#${key}`)];
      const result = await searchProblems([...terms, ...statusTerms], page, signal);
      if (!hasQueryProblem(result)) return result;
      // A public handle filter may be unavailable. The signed problem details still verify eligibility.
      if (statusTerms.length) {
        const fallback = await searchProblems(terms, page, signal);
        if (!hasQueryProblem(fallback)) return fallback;
      }
      throw new Error('solved.ac rejected the problem search query');
    }));

    const candidates = [];
    for (const item of lists.flatMap(list => list.problems)) {
      const card = problemCard(item, catalog);
      if (!card || rejected.has(card.id) || card.level < plan.min || card.level > plan.max) continue;
      if (matchAnyTag ? !tags.some(key => card.keys.includes(key)) : !tags.every(key => card.keys.includes(key))) continue;
      rejected.add(card.id);
      candidates.push(card);
    }
    if (matchAnyTag) candidates.sort((a, b) => (b.solvedCount ?? -1) - (a.solvedCount ?? -1));
    if (!filterStatus) {
      problems.push(...candidates.slice(0, plan.number - problems.length));
    } else {
      const limit = Math.min(candidates.length, remainingChecks);
      for (let i = 0; i < limit && problems.length < plan.number; i += solveCheckBatchSize) {
        const batch = candidates.slice(i, Math.min(limit, i + solveCheckBatchSize));
        remainingChecks -= batch.length;
        const checked = await Promise.all(batch.map(async card => {
          const detail = await getBojProblem(card.id, signal, token);
          if (!detail || ![null, 'solved', 'partial', 'tried'].includes(detail.userStatus)) {
            incomplete = true;
            return null;
          }
          if (plan.status === 'tried' ? !['partial', 'tried'].includes(detail.userStatus) : detail.userStatus === 'solved') return null;
          return { ...card, status: detail.userStatus };
        }));
        problems.push(...checked.filter(Boolean).slice(0, plan.number - problems.length));
      }
      if (!remainingChecks) break;
    }
    if (lists.every(({ total, pageSize, problems: items }) =>
      nonnegative(total) && Number.isInteger(pageSize) && pageSize > 0 ? page * pageSize >= total : items.length < 50)) break;
  }
  return { problems, incomplete, tags };
}
