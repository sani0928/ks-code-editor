import { invokeWithProgress, withProgress } from '../../../lib/aiProgressServer.js';
import { ChatOpenAI } from '@langchain/openai';
import { assignCandidates, isCurriculum, readPlanRequest, targetLevels } from '../../../lib/curriculum.js';
import { getDb } from '../../../lib/db.js';
import { getAuthConfig, getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { aiMeasurement } from '../../../lib/monitoringEvents.js';
import { findRecommendations, recentSolves, recommendationContext, tagProgress } from '../../../lib/problemRecommendations.js';
import { solveStatuses, cachedSolved, storeStatuses } from '../../../lib/solveCache.js';
import { readJson } from '../../../lib/requestJson.js';
import { fetchSolvedAc, getSolvedAcTags } from '../../../lib/solvedAc.js';
import { getSolvesAccess, invalidateSolvesGrant } from '../../../lib/solvesGrant.js';
import { quotaMessage, recordAiTokens, reserveAiUsage } from '../../../lib/usage.js';

const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
const connect = () => json({ code: 'SOLVES_REQUIRED', error: '다시 로그인하고 풀이 기록 조회를 허용해 주세요.' }, 403);
const instructions = '백준 학습 계획을 위해 후보를 주차별 목표 난이도와 연습할 유형에 맞춰 정렬한다. '
  + '최근 28일 집계에서 반복 실패가 있으면 기초를 먼저, 해결이 많으면 도전 문제를 우선한다. '
  + '각 주에 한 문제씩 순서대로 배정하고 다음 순회에서 각 주에 한 문제씩 추가한다. '
  + '모든 후보의 0부터 시작하는 인덱스를 한 번씩 담은 JSON 객체 {"order":[0,1]}만 반환한다.';
let inFlight = 0;

// Only look up the signed-in member's saved assignments. No AI request or quota.
export async function GET(request) {
  try {
    const config = getAuthConfig();
    const member = await getSessionUser(request, config);
    if (!member) return json({}, 401);
    const memberId = member.solved_ac_id;
    const { rows: [row] } = await getDb().query(
      "SELECT content FROM learning_documents WHERE solved_ac_id = $1 AND document_key = 'plan'", [memberId]);
    if (!isCurriculum(row?.content)) return json({ memberId, statuses: {} });
    const ids = [...new Set(row.content.weeks.flatMap(week =>
      week.tasks.filter(task => task.kind === 'problem').map(task => task.problemId)))].slice(0, 16);
    const statuses = {};
    if (!ids.length) return json({ memberId, statuses });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const access = await getSolvesAccess(memberId, config, signal);
    if (!access) return connect();
    const result = await solveStatuses(memberId, access, ids, signal,
      new URL(request.url).searchParams.get('refresh') === '1' ? 'force' : 'auto');
    if (!result) return connect();
    for (const [id, status] of Object.entries(result.statuses)) statuses[id] = status === 'solved';
    return json({ memberId, statuses });
  } catch {
    return json({}, 503);
  }
}

export function POST(request) {
  return withProgress(request, handlePost);
}

async function handlePost(request, publish) {
  const config = getAuthConfig();
  if (!isSameOrigin(request, config)) return json({ error: '요청 출처를 확인할 수 없습니다.' }, 403);
  let member;
  try {
    member = await getSessionUser(request, config);
  } catch {
    return json({ error: '로그인 상태를 확인하지 못했어요.' }, 503);
  }
  if (!member) return json({ error: '다시 로그인해 주세요.' }, 401);
  const { status, value } = await readJson(request, 10000);
  if (status) return json({ error: status === 413 ? '요청이 너무 커요.' : '요청을 읽을 수 없어요.' }, status);
  const input = readPlanRequest(value);
  if (!input) return json({ error: '목표와 주당 학습 시간을 확인해 주세요.' }, 400);
  if (value.memberId !== member.solved_ac_id) return json({ error: '로그인 계정이 바뀌었어요. 새로고침해 주세요.' }, 403);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_CHAT_MODEL?.trim();
  if (!apiKey || !model) return json({ error: '현재 AI 계획을 만들 수 없어요.' }, 503);
  if (inFlight >= 8) return json({ error: '요청이 많아요. 잠시 후 다시 시도해 주세요.' }, 429);

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45000)]);
  const metric = aiMeasurement('recommendation', model);
  const memberId = member.solved_ac_id;
  let quota, usage;
  let success = false;
  inFlight++;
  try {
    const access = await getSolvesAccess(memberId, config, signal);
    if (!access) return connect();
    const progress = await fetchSolvedAc('me/tag-progress', signal, { accessToken: access.token });
    if ([401, 403].includes(progress?.status)) {
      await invalidateSolvesGrant(memberId, access);
      return connect();
    }
    if (!progress?.ok) throw new Error();

    quota = await reserveAiUsage(memberId, 'recommendation');
    if (!quota.allowed) return json({ code: 'DAILY_LIMIT', error: quotaMessage(quota.daily_limit),
      quota: { limit: quota.daily_limit, resetsAt: quota.resetsAt } }, 429);
    const [profileResponse, catalog, recent] = await Promise.all([
      fetchSolvedAc('users/' + encodeURIComponent(member.handle) + '?lang=ko', signal),
      getSolvedAcTags(), recentSolves(member.handle, signal),
    ]);
    const profile = profileResponse?.ok && await profileResponse.json();
    if (String(profile?.id) !== String(memberId)) throw new Error();
    const stats = tagProgress(profile, await progress.json());
    const context = recommendationContext(Number.isInteger(profile.tier) ? profile.tier : 0, recent, stats, catalog);
    const levels = targetLevels(input, context.baseline);
    context.solved = await cachedSolved(memberId);
    context.remember = (entries, time) => storeStatuses(memberId, access, entries, time);
    const { slots, goal, minutes, counts, omit } = input;
    const result = await findRecommendations({
      min: Math.max(1, levels[0] - 2), max: Math.min(goal, levels.at(-1) + 1),
      tags: [], status: 'unsolved', omit, number: slots.reduce((sum, n) => sum + n, 0) + 4,
    }, catalog, { token: access.token, handle: member.handle }, signal, context);
    if (result.revoked) {
      await invalidateSolvesGrant(memberId, access);
      return connect();
    }

    const cards = result.problems;
    let order = [];
    let notice = result.incomplete ? '풀이 상태를 확인할 수 없는 후보는 뺐어요.' : '';
    if (cards.length) {
      // Only send counts and public classification keys. Never forward the
      // request, handles, titles, BOJ numbers, dates or individual attempts.
      const data = {
        baseline: context.baseline, goal, minutes, counts, slots, levels,
        practice: context.practice.map(item => item.key),
        candidates: cards.map(({ level, keys }) => ({ level, tags: keys.slice(0, 4) })),
      };
      const chat = new ChatOpenAI({ apiKey, model, maxRetries: 0, ...(model === 'gpt-6-luna'
        ? { modelKwargs: { max_completion_tokens: 500, reasoning_effort: 'low' } } : { maxTokens: 500 }) });
      const response = await metric.measure(() => invokeWithProgress(chat, publish, [
        { role: 'system', content: instructions }, { role: 'user', content: JSON.stringify(data) },
      ], { signal, response_format: { type: 'json_object' } }));
      usage = response.usage_metadata;
      metric.observe(usage, response.response_metadata);
      try {
        order = JSON.parse(response.content)?.order;
      } catch {
        order = null;
      }
      success = Array.isArray(order) && new Set(order).size === cards.length && order.length === cards.length
        && order.every(i => Number.isInteger(i) && cards[i]);
      if (!success) {
        order = [];
        notice = 'AI 순서를 확인하지 못해 후보를 난이도순으로 배정했어요.';
      }
    } else {
      success = true;
      notice = '조건에 맞는 미해결 문제를 확인하지 못했어요.';
    }
    return json({ basis: context.basis, groups: assignCandidates(cards, slots, levels, order), notice });
  } catch {
    return json({ error: signal.aborted ? '응답 시간이 초과됐어요. 다시 시도해 주세요.'
      : '계획을 만들지 못했어요. 잠시 후 다시 시도해 주세요.' }, signal.aborted ? 504 : 502);
  } finally {
    inFlight--;
    if (quota?.allowed) {
      await metric.finish(success, request.signal.aborted);
      if (usage) {
        try {
          await recordAiTokens(memberId, 'recommendation', quota.usageDate, model, usage);
        } catch {
          console.error('Curriculum token usage could not be recorded');
        }
      }
    }
  }
}
