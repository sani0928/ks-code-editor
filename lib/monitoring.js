import { modelHash } from './monitoringEvents.js';

const dayMs = 86400000;
const dateAt = ms => new Date(ms).toISOString().slice(0, 10);

export function monitoringPeriod(days, now = Date.now()) {
  const kst = Number(now) + 9 * 3600000;
  return { days, timeZone: 'Asia/Seoul', from: dateAt(kst - (days - 1) * dayMs), to: dateAt(kst) };
}

export function readPricing(today, raw = process.env.MONITORING_AI_PRICING) {
  if (!raw) return null;
  try {
    const { asOf, source, models } = JSON.parse(raw);
    if (!/^\d{4}-\d\d-\d\d$/.test(asOf) || dateAt(Date.parse(asOf)) !== asOf || asOf > today
      || new URL(source).protocol !== 'https:') return null;
    const rates = new Map();
    for (const [name, prices] of Object.entries(models)) {
      if (!name.trim() || ![prices.input, prices.cached, prices.output].every(n => Number.isFinite(n) && n >= 0)) continue;
      rates.set(modelHash(name), prices);
    }
    return rates.size ? { asOf, rates } : null;
  } catch {
    return null;
  }
}

const eventSql = `
  SELECT feature, language, provider, model_hash,
    COUNT(*) FILTER (WHERE outcome = 'success')::int AS success,
    COUNT(*) FILTER (WHERE outcome = 'failed')::int AS failed,
    COUNT(*) FILTER (WHERE outcome = 'cancelled')::int AS cancelled,
    COUNT(*) FILTER (WHERE guest)::int AS guests,
    COUNT(elapsed_ms) FILTER (WHERE outcome <> 'cancelled')::int AS timed,
    SUM(elapsed_ms) FILTER (WHERE outcome <> 'cancelled')::float8 AS elapsed,
    CASE WHEN COUNT(input_tokens) = COUNT(*) THEN SUM(input_tokens)::float8 END AS input,
    CASE WHEN COUNT(cached_tokens) = COUNT(*) THEN SUM(cached_tokens)::float8 END AS cached,
    CASE WHEN COUNT(output_tokens) = COUNT(*) THEN SUM(output_tokens)::float8 END AS output
  FROM monitoring_events
  WHERE event_date BETWEEN $1::date AND $2::date
  GROUP BY feature, language, provider, model_hash
  ORDER BY feature, language, provider, model_hash`;

const activitySql = `
  WITH members_by_period AS (
    SELECT solved_ac_id,
      bool_or(visit_date = $2::date) AS today,
      bool_or(visit_date >= $2::date - 6) AS week,
      bool_or(visit_date >= $1::date) AS current_period,
      bool_or(visit_date BETWEEN $1::date - $3::int AND $1::date - 1) AS previous_period
    FROM monitoring_visits
    WHERE visit_date BETWEEN least($1::date - $3::int, $2::date - 6) AND $2::date
    GROUP BY solved_ac_id
  )
  SELECT COUNT(*) FILTER (WHERE today)::int AS dau, COUNT(*) FILTER (WHERE week)::int AS wau,
    COUNT(*) FILTER (WHERE previous_period AND current_period)::int AS returning,
    COUNT(*) FILTER (WHERE previous_period)::int AS eligible
  FROM members_by_period`;

const average = ({ elapsed, timed }) => timed ? Math.round(elapsed / timed) : null;
const add = (a, b) => a == null || b == null ? null : a + b;

function aiRows(rows, pricing) {
  const features = new Map();
  for (const row of rows) {
    const { feature, input, cached, output, model_hash: hash } = row;
    const totals = features.get(feature) ?? {
      feature, requests: 0, errors: 0, timed: 0, elapsed: 0,
      inputTokens: 0, cachedTokens: 0, outputTokens: 0, estimatedUsd: 0,
    };
    totals.requests += row.success + row.failed;
    totals.errors += row.failed;
    totals.timed += row.timed;
    totals.elapsed += row.elapsed ?? 0;
    totals.inputTokens = add(totals.inputTokens, input);
    totals.cachedTokens = add(totals.cachedTokens, cached);
    totals.outputTokens = add(totals.outputTokens, output);
    const rate = pricing?.rates.get(hash);
    const usd = rate && input != null && cached != null && output != null
      ? ((input - cached) * rate.input + cached * rate.cached + output * rate.output) / 1e6 : null;
    totals.estimatedUsd = add(totals.estimatedUsd, usd);
    features.set(feature, totals);
  }
  return Array.from(features.values(), ({ elapsed, timed, ...row }) => ({ ...row, avgMs: average({ elapsed, timed }) }));
}

export function emptyReport(period, pricing) {
  return {
    period, execution: [], ai: [], pricingAsOf: pricing?.asOf ?? null,
    problems: { requests: null, errors: null, avgMs: null },
    activity: {
      dau: null, wau: null, returning: null, eligible: null,
      scope: '세션을 확인한 로그인 회원만 포함 (관리자·비회원 제외)',
      definition: `DAU는 오늘, WAU는 오늘 포함 최근 7일의 고유 회원 수입니다. 직전 ${period.days}일 방문자 중 이번 ${period.days}일에도 방문한 비율입니다.`,
    },
    notes: [],
  };
}

export async function readMonitoring(db, period, pricing) {
  const report = emptyReport(period, pricing);
  const { from, to, days } = period;
  const [{ rows }, visits] = await Promise.all([
    db.query(eventSql, [from, to]), db.query(activitySql, [from, to, days]),
  ]);
  Object.assign(report.activity, visits.rows[0]);
  const runs = rows.filter(row => row.feature === 'execution');
  report.execution = runs.map(row => ({
    language: row.language, provider: row.provider, success: row.success, failed: row.failed,
    cancelled: row.cancelled, avgMs: average(row),
  }));
  const problems = rows.find(row => row.feature === 'problem');
  report.problems = problems
    ? { requests: problems.success + problems.failed, errors: problems.failed, avgMs: average(problems) }
    : { requests: 0, errors: 0, avgMs: null };
  const ai = rows.filter(row => ['chatbot', 'evaluation', 'recommendation'].includes(row.feature));
  report.ai = aiRows(ai, pricing);
  report.notes.push(
    `실행 성공률은 성공 ÷ (성공 + 실패)입니다. Python에는 비회원 ${runs.reduce((sum, row) => sum + row.guests, 0)}건이 포함됩니다(취소 포함).`,
    '평균 지연과 오류율에서 취소를 제외합니다. 원격은 제공자 응답 수신까지, Python은 준비부터 종료까지, AI는 요청별 모델 호출 시간 합계입니다.',
    `AI 취소 ${ai.reduce((sum, row) => sum + row.cancelled, 0)}건, 문제 조회 취소 ${problems?.cancelled ?? 0}건은 요청 수에서 제외합니다. 토큰과 비용에는 취소분도 포함합니다.`,
  );
  if (!pricing || report.ai.some(row => row.estimatedUsd == null)) {
    report.notes.push('단가·기준일 또는 토큰 사용량을 확인할 수 없는 비용은 표시하지 않습니다.');
  }
  return report;
}
