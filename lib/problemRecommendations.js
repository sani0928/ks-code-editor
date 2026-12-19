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

const comparable = row => row.tried >= 5 && row.solved <= row.tried;
const practiceRank = row => comparable(row) ? (row.solved < row.tried ? 0 : 2) : 1;

export function practiceTags(stats, catalog) {
  return stats.filter(row => (!catalog.size || catalog.has(row.key)) && (Number.isInteger(row.rating) || row.tried !== undefined))
    .sort((a, b) => practiceRank(a) - practiceRank(b)
      || (comparable(a) && comparable(b) ? a.solved / a.tried - b.solved / b.tried : 0)
      || a.solved - b.solved
      || (b.tried ?? 0) - (a.tried ?? 0) || (a.rating ?? Infinity) - (b.rating ?? Infinity) || a.key.localeCompare(b.key))
    .slice(0, 5);
}

const tierNames = ['브론즈|bronze', '실버|silver', '골드|gold', '플래티넘|platinum', '다이아몬드|다이아|diamond', '루비|ruby'];
const tierPattern = new RegExp('(' + tierNames.join('|') + ')\\s*(III|IV|II|I|V|[1-5])(?![A-Za-z0-9])', 'gi');
const tierIndex = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
const tierMention = new RegExp(tierNames.join('|') + '|\\b[bsgpdr][1-5]\\b|(?:난이도|레벨|level)\\s*\\d', 'i');
const alternativeTags = /(?:또는|혹은|둘 중 하나|\bor\b)/i;
const requiredTags = /(?:모두|둘 다|동시에|\band\b)/i;

function mentionedTags(question, catalog) {
  const text = question.toLowerCase();
  return [...catalog].filter(([key, name]) => validTag(key) && (
    new RegExp('\\b' + key + '\\b', 'i').test(text)
    || (name !== key && typeof name === 'string' && text.includes(name.toLowerCase()))
  )).map(([key]) => key);
}

function explicitBounds(question) {
  const matches = [...question.matchAll(tierPattern)];
  const toLevel = ([, name, division]) => {
    const league = tierNames.findIndex(names => names.split('|').includes(name.toLowerCase()));
    return 6 + league * 5 - (tierIndex[division.toUpperCase()] ?? Number(division));
  };
  if (matches.length === 2) {
    const between = question.slice(matches[0].index + matches[0][0].length, matches[1].index);
    if (/^(?:부터|에서|이상|[~～–-]|to)\s*$/i.test(between.trim())) {
      const levels = matches.map(toLevel);
      return { min: Math.min(...levels), max: Math.max(...levels) };
    }
  }
  if (matches.length !== 1) return null;
  const [mention] = matches[0];
  const level = toLevel(matches[0]);
  const suffix = question.slice(matches[0].index + mention.length).trimStart();
  if (/^(이하|이내|까지)/.test(suffix)) return { min: 1, max: level };
  if (/^이상/.test(suffix)) return { min: level, max: 30 };
  if (/^(미만|보다\s*쉬)/.test(suffix)) return { min: 1, max: level - 1 };
  if (/^(초과|보다\s*어려)/.test(suffix)) return { min: level + 1, max: 30 };
  if (/^(정도|전후|쯤|근처)/.test(suffix)) return { min: Math.max(1, level - 1), max: Math.min(30, level + 1) };
  return /^(?:난이도|등급|문제|으로|로|추천|$)/.test(suffix) ? { min: level, max: level } : null;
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
  const currentTags = mentionedTags(question ?? '', knownTags);
  const previousTags = excludePrevious && !currentTags.length ? mentionedTags(previousQuestion, knownTags) : [];
  const explicitPair = currentTags.length === 2 && (requiredTags.test(question ?? '') || alternativeTags.test(question ?? ''));
  const tags = explicitPair || !requestedTags.length && currentTags.length ? currentTags
    : requestedTags.length ? requestedTags : previousTags;
  if ((input?.tags?.length && requestedTags.length !== input.tags.length) || new Set(tags).size > 2) action = 'clarify';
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
    tagMatch: requiredTags.test(question ?? '') ? 'all'
      : input?.tagMatch === 'any' || alternativeTags.test(question ?? '')
        || (previousTags.length > 0 && alternativeTags.test(previousQuestion)) ? 'any' : 'all',
    practice: weakerTags[0] ?? null,
    number: Number.isInteger(input?.count) ? Math.min(5, Math.max(1, input.count)) : 3,
    status: ['tried', 'unsolved', 'any'].includes(input?.status) ? input.status : 'auto',
    reference: validNumber(input?.reference) ? input.reference : null,
    omit: question === undefined ? omit : previous,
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
  const keys = Array.isArray(problem.tags) ? problem.tags.filter(tag => tag && !tag.isMeta && validTag(tag.key)).map(tag => tag.key) : [];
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

export async function recentSolves(handle, signal) {
  try {
    const response = await fetchSolvedAc(`users/${encodeURIComponent(handle)}/activity/feed?limit=25`, signal);
    if (!response?.ok) return null;
    const feed = await response.json();
    if (!Array.isArray(feed?.events)) return null;
    const recent = new Map();
    for (const event of feed.events.slice(0, 25)) {
      const id = event?.type === 'solved' && getBojProblemNumber(event.problem);
      if (id && !recent.has(id)) recent.set(id, event.problem);
    }
    return recent;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

export function recommendationContext(tier, recent, stats, catalog) {
  const levels = [...(recent?.values() ?? [])].map(item => item.level).filter(boundedLevel).sort((a, b) => a - b);
  const baseline = tier > 0 && tier <= 31 ? Math.min(30, tier) : levels[Math.floor(levels.length / 2)] ?? 5;
  const basis = tier > 0 && tier <= 31 ? `내 티어 ${convertTierLevel(tier)}`
    : levels.length ? `최근 해결 난이도 기준 ${convertTierLevel(baseline)}` : '티어 미확인 · Bronze I 기준';
  const reviews = new Map();
  for (const [id, item] of recent ?? []) {
    for (const tag of Array.isArray(item.tags) ? item.tags : []) {
      if (tag && !tag.isMeta && validTag(tag.key) && !reviews.has(tag.key)) reviews.set(tag.key, id);
    }
  }
  return { baseline, basis, reviews, recent, practice: practiceTags(stats, catalog) };
}

function describeCard(card, tags, context, catalog) {
  const group = card.level < context.baseline ? '쉬움' : card.level > context.baseline ? '도전' : '적정';
  const relevant = tags.length ? tags.filter(key => card.keys.includes(key)) : card.keys;
  const review = relevant.find(key => context.reviews.has(key) && context.reviews.get(key) !== card.id);
  const row = context.practice.find(item => relevant.includes(item.key));
  const label = key => catalog.get(key) ?? key;
  let reason;
  if (review) reason = `최근 푼 ${context.reviews.get(review)}번과 같은 ${label(review)} 유형을 복습해요.`;
  else if (row && comparable(row) && row.solved < row.tried) {
    reason = `${label(row.key)} · 시도 ${row.tried}문제, 해결 ${row.solved}문제. 한 번 더 연습해요.`;
  } else if (row && !comparable(row) && row.solved < 5) {
    reason = `${label(row.key)} · ${row.solved}문제 해결. 연습량이 적은 유형이에요.`;
  } else {
    const goal = { 쉬움: '낮은 난이도로 복습해요', 적정: '같은 난이도로 연습해요', 도전: '높은 난이도에 도전해요' };
    const topic = relevant.slice(0, tags.length || 1).map(label).join(' + ');
    reason = `${topic ? topic + ' · ' : ''}${goal[group]}.`;
  }
  return { ...card, group, reason, priority: review || (row && practiceRank(row) === 0) ? 0 : row ? 1 : 2 };
}

// Interleave the available bands within a page without expanding the user's bounds.
function balanced(cards, selected, target) {
  const groups = new Map(['적정', '쉬움', '도전'].map(key => [key, []]));
  for (const card of cards) groups.get(card.group).push(card);
  const result = [];
  const order = [...groups.keys()].sort((a, b) =>
    Number(selected.some(card => card.group === a)) - Number(selected.some(card => card.group === b)));
  while (result.length < target && result.length < cards.length) {
    for (const key of order) {
      const card = groups.get(key).shift();
      if (card) result.push(card);
      if (result.length === target) break;
    }
  }
  return result;
}

export async function checkedProblem(id, token, signal) {
  try {
    const response = await fetchSolvedAc(`problems/${id}`, signal, { accessToken: token });
    if (response?.status === 401 || response?.status === 403) return { revoked: true };
    if (!response?.ok) return null;
    const detail = await response.json();
    return getBojProblemNumber(detail) === id && [null, 'solved', 'partial', 'tried'].includes(detail.userStatus)
      ? detail : null;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

export async function findRecommendations(plan, catalog, { token, handle }, signal,
  context = recommendationContext(0, null, [], catalog)) {
  const filterStatus = plan.status !== 'any';
  const statusTerms = filterStatus && /^[a-z0-9_]{1,64}$/i.test(handle) ? [`-@${handle}`] : [];
  if (statusTerms.length && plan.status === 'tried') statusTerms.unshift(`t@${handle}`);
  const tags = [...plan.tags];
  if (plan.reference && !tags.length && !plan.resumed) {
    const original = await getBojProblem(plan.reference, signal);
    const key = original?.tags?.find(tag => !tag.isMeta && validTag(tag.key) && (!catalog.size || catalog.has(tag.key)))?.key;
    if (!key) return { referenceUnavailable: true, problems: [] };
    tags.push(key);
  }
  if (!tags.length && plan.practice) tags.push(plan.practice.key);
  const levels = `*${levelCode(plan.min)}..${levelCode(plan.max)}`;
  const matchAnyTag = plan.tagMatch === 'any' && tags.length > 1;
  const tagGroups = matchAnyTag ? tags.map(key => [key]) : [tags];
  const matches = card => card && card.level >= plan.min && card.level <= plan.max
    && (matchAnyTag ? tags.some(key => card.keys.includes(key)) : tags.every(key => card.keys.includes(key)));
  const rejected = new Set([plan.reference, ...plan.omit, ...(plan.skipped ?? [])]);
  const problems = [];
  let incomplete = false;
  let remainingChecks = solveCheckLimit;
  const start = plan.page ?? 1;
  let end = start;
  let next = 0;
  let skipped = [];
  for (let page = start; page < start + searchPageLimit; page++) {
    end = page;
    const lists = await Promise.all(tagGroups.map(async group => {
      const terms = [levels, ...group.map(key => `#${key}`)];
      const result = await searchProblems([...terms, ...statusTerms], page, signal);
      if (!hasQueryProblem(result)) return result;
      if (statusTerms.length) {
        const fallback = await searchProblems(terms, page, signal);
        if (!hasQueryProblem(fallback)) return fallback;
      }
      throw new Error('solved.ac rejected the problem search query');
    }));

    const candidates = [];
    for (const item of lists.flatMap(list => list.problems)) {
      const card = problemCard(item, catalog);
      if (!matches(card) || rejected.has(card.id) || (filterStatus && (context.recent?.has(card.id) || context.solved?.has(card.id)))) continue;
      rejected.add(card.id);
      candidates.push(describeCard(card, tags, context, catalog));
    }
    candidates.sort((a, b) => a.priority - b.priority || (b.solvedCount ?? -1) - (a.solvedCount ?? -1));
    const queue = balanced(candidates, problems, candidates.length);
    skipped = page === start ? [...(plan.skipped ?? [])] : [];
    if (!filterStatus) {
      problems.push(...queue.splice(0, plan.number - problems.length));
    } else {
      while (queue.length && remainingChecks && problems.length < plan.number) {
        const batch = queue.splice(0, Math.min(remainingChecks, solveCheckBatchSize));
        remainingChecks -= batch.length;
        const started = Date.now();
        const details = await Promise.all(batch.map(card => checkedProblem(card.id, token, signal)));
        if (details.some(detail => detail?.revoked)) return { revoked: true, problems: [] };
        await context.remember?.(details.flatMap((item, i) => item
          ? [{ id: batch[i].id, status: item.userStatus ?? 'none' }] : []), started);
        const eligible = [];
        for (const [index, detail] of details.entries()) {
          if (!detail) incomplete = true;
          const card = problemCard(detail, catalog);
          if (!matches(card) || detail.userStatus === 'solved'
            || (plan.status === 'tried' && !['partial', 'tried'].includes(detail.userStatus))) {
            skipped.push(batch[index].id);
            continue;
          }
          eligible.push(describeCard({ ...card, status: detail.userStatus }, tags, context, catalog));
        }
        const chosen = balanced(eligible, problems, plan.number - problems.length);
        problems.push(...chosen);
        // Unused verified candidates stay on this page for the next request.
        if (eligible.length > chosen.length) queue.push(...eligible.filter(card => !chosen.includes(card)));
      }
    }
    const morePages = lists.some(({ total, pageSize, problems: items }) =>
      nonnegative(total) && Number.isInteger(pageSize) && pageSize > 0 ? page * pageSize < total : items.length >= 50);
    next = queue.length ? page : morePages ? page + 1 : 0;
    if (next !== page) skipped = [];
    if (!next || !remainingChecks || problems.length >= plan.number) break;
  }
  problems.sort((a, b) => a.level - b.level);
  const search = {
    min: plan.min, max: plan.max, tags, tagMatch: plan.tagMatch ?? 'all', status: plan.status,
    reference: plan.reference ?? null, number: plan.number, page: next, skipped,
  };
  const range = [...new Set([plan.min, plan.max])].map(convertTierLevel).join(' ~ ');
  const algorithms = tags.map(key => catalog.get(key) ?? key).join(matchAnyTag ? ' 또는 ' : ' + ');
  const status = { unsolved: '푼 문제 제외', tried: '시도한 미해결 문제', any: '푼 문제 포함' }[plan.status];
  const scope = [range, algorithms, status, `${start === end ? start : start + '–' + end}페이지`].filter(Boolean).join(' · ');
  return { problems, incomplete, tags, search, scope };
}
