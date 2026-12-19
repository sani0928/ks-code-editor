'use client';

import Skeleton from '../UI/Skeleton.js';
import { useEffect, useId, useState } from 'react';
import { GoSync } from 'react-icons/go';
import styles from './AdminMonitoring.module.css';

const integer = new Intl.NumberFormat('ko-KR');
const decimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
const featureNames = { chatbot: '옜다힌트', recommendation: '옜다추천', evaluation: '옜다평가', counterexample: '옜다반례' };
const languageNames = { python: 'Python', javascript: 'JavaScript', c: 'C', cpp: 'C++', java: 'Java' };
const providerNames = { pyodide: '브라우저 · Pyodide', onlinecompiler: '원격 · OnlineCompiler', piston: '원격 · Piston' };
const dependencyStatuses = { ok: '정상', degraded: '성능 저하', error: '장애', unknown: '미확인' };

function count(value, unit = '') {
  return value == null ? '미확인' : `${integer.format(value)}${unit}`;
}

function latency(value) {
  return value == null ? '미확인' : `${decimal.format(value)} ms`;
}

function rate(numerator, denominator) {
  if (numerator == null || denominator == null) return '미확인';
  return denominator === 0 ? '집계 없음' : percent.format(numerator / denominator);
}

function dateLabel(value, timeZone) {
  if (!value) return '미확인';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone, hourCycle: 'h23' })
    .format(new Date(value));
}

function estimate(row, pricingAsOf) {
  if (row.estimatedUsd != null) {
    return row.estimatedUsd > 0 && row.estimatedUsd < 0.000001 ? `< ${usd.format(0.000001)}` : usd.format(row.estimatedUsd);
  }
  if (!pricingAsOf) return '단가 미설정';
  if (row.inputTokens == null || row.cachedTokens == null || row.outputTokens == null) return '미확인';
  return '단가 미설정';
}

function Metrics({ values }) {
  return <dl className={styles.metrics}>
    {values.map(([label, value, detail]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}{detail && <small>{detail}</small>}</dd>
      </div>
    ))}
  </dl>;
}

export function MonitoringReport({ data }) {
  const { period, execution, ai, pricingAsOf, lunaPricing, problems, activity, dependencies, notes } = data;
  const headings = useId();
  const { timeZone } = period;
  const unavailable = !execution.length && !ai.length && problems.requests == null
    && activity.dau == null && activity.wau == null;

  return (
    <>
      <p className={styles.range}>집계 기간 {dateLabel(period.from, timeZone)} ~ {dateLabel(period.to, timeZone)} · {timeZone}</p>
      {unavailable && <p className={styles.empty} role="alert">이 기간의 지표 집계를 확인할 수 없습니다.</p>}
      <div className={styles.overview}>
        <section className={styles.panel} aria-labelledby={`${headings}-activity`}>
          <h3 id={`${headings}-activity`}>방문 활동</h3>
          <Metrics values={[
            ['DAU', count(activity.dau, '명'), '일간 활성 사용자'],
            ['WAU', count(activity.wau, '명'), '주간 활성 사용자'],
            ['재방문율', rate(activity.returning, activity.eligible), `${count(activity.returning, '명')} / 대상 ${count(activity.eligible, '명')}`],
          ]} />
          <p className={styles.note}>집계 대상 {activity.scope || '미확인'}</p>
          {activity.definition && <p className={styles.note}>{activity.definition}</p>}
        </section>
        <section className={styles.panel} aria-labelledby={`${headings}-problems`}>
          <h3 id={`${headings}-problems`}>문제 조회</h3>
          <Metrics values={[
            ['실패율', rate(problems.errors, problems.requests)], ['요청', count(problems.requests, '건')],
            ['실패', count(problems.errors, '건')], ['평균 지연', latency(problems.avgMs)],
          ]} />
          <p className={styles.note}>실패율은 전체 조회 요청에서 실패가 차지하는 비율입니다.</p>
        </section>
      </div>

      <section className={styles.panel} aria-labelledby={`${headings}-dependencies`}>
        <h3 id={`${headings}-dependencies`}>의존 서비스 상태</h3>
        {dependencies.length ? (
          <ul className={styles.dependencies}>
            {dependencies.map(({ name, status, latencyMs, checkedAt }) => (
              <li key={name}>
                <h4>{name}</h4>
                <span className={styles.status} data-status={status}>{dependencyStatuses[status] ?? dependencyStatuses.unknown}</span>
                <small>지연 {latency(latencyMs)} · 확인 {dateLabel(checkedAt, timeZone)}</small>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>의존 서비스 점검 결과가 없습니다.</p>}
      </section>

      <section className={styles.panel} aria-labelledby={`${headings}-execution`}>
        <h3 id={`${headings}-execution`}>코드 실행</h3>
        <p className={styles.note}>성공률은 완료된 성공·실패 실행을 기준으로 계산합니다. 사용자 취소는 별도로 집계합니다.</p>
        {execution.length ? (
          <ul className={styles.breakdown}>
            {execution.map(row => {
              const completed = row.success == null || row.failed == null ? null : row.success + row.failed;
              return (
                <li key={JSON.stringify([row.language, row.provider])}>
                  <h4>{languageNames[row.language] ?? row.language}<small>{providerNames[row.provider] ?? row.provider}</small></h4>
                  <Metrics values={[
                    ['성공률', rate(row.success, completed), `${count(row.success, '건')} / 완료 ${count(completed, '건')}`],
                    ['실패', count(row.failed, '건')], ['취소', count(row.cancelled, '건')], ['평균 지연', latency(row.avgMs)],
                  ]} />
                </li>
              );
            })}
          </ul>
        ) : <p className={styles.empty}>{unavailable ? '실행 집계 미확인' : '이 기간에 기록된 실행이 없습니다.'}</p>}
      </section>

      <section className={styles.panel} aria-labelledby={`${headings}-ai`}>
        <h3 id={`${headings}-ai`}>서비스 AI 요청·오류율</h3>
        <p className={styles.note}>
          오류율은 오류 건수를 전체 요청으로 나눈 값입니다. 캐시된 입력은 입력 토큰에 포함됩니다.
          비용은 입력·캐시 읽기·캐시 쓰기·출력 토큰을 구분해 계산한 USD 추정치입니다.
        </p>
        <p className={styles.note}>단가 기준일 {pricingAsOf ? dateLabel(pricingAsOf, timeZone) : '미설정'}</p>
        {lunaPricing && (
          <details className={styles.note}>
            <summary>GPT-6 Luna 단가와 계산 기준</summary>
            <p>100만 토큰당 USD · 입력 / 캐시 읽기 / 캐시 쓰기 / 출력 순서</p>
            {[lunaPricing, lunaPricing.long].map((price, index) => (
              <p key={index}>
                {index ? '긴 입력' : '기본'} · {[price.input, price.cached, price.write, price.output].join(' / ')}
              </p>
            ))}
            <p>호출당 입력이 {count(lunaPricing.threshold)}토큰을 넘으면 해당 호출 전체에 긴 입력 단가를 적용합니다.
              과거 기록은 요청 단위로 추정하며, 별도로 보고되지 않은 캐시 쓰기는 일반 입력으로 계산합니다.</p>
          </details>
        )}
        {ai.length ? (
          <ul className={styles.breakdown}>
            {ai.map(row => (
              <li key={row.feature}>
                <h4>{featureNames[row.feature] ?? row.feature}</h4>
                <Metrics values={[
                  ['요청', count(row.requests, '건')], ['오류율', rate(row.errors, row.requests), `오류 ${count(row.errors, '건')}`],
                  ['평균 지연', latency(row.avgMs)], ['입력 토큰', count(row.inputTokens)],
                  ['캐시 읽기 토큰', count(row.cachedTokens)], ['출력 토큰', count(row.outputTokens)],
                  ['추정 비용', estimate(row, pricingAsOf)],
                ]} />
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{unavailable ? 'AI 요청 집계 미확인' : '이 기간에 기록된 AI 요청이 없습니다.'}</p>}
      </section>

      {notes.length > 0 && (
        <section className={styles.panel} aria-labelledby={`${headings}-notes`}>
          <h3 id={`${headings}-notes`}>집계 기준</h3>
          <ul className={styles.notes}>{notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
        </section>
      )}
    </>
  );
}

export default function AdminMonitoring({ onAccessDenied, active = true }) {
  const heading = useId();
  const [query, setQuery] = useState({ days: 7 });
  const [response, setResponse] = useState(null);
  const current = response?.query === query ? response : null;
  const previous = !current && response?.query.days === query.days ? response.data : null;
  const periodLabel = `최근 ${query.days}일`;
  const refreshLabel = `서비스 지표 ${periodLabel} 새로고침`;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();

    async function load() {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
      try {
        const result = await fetch(`/api/admin/monitoring?days=${query.days}`, { signal });
        if (controller.signal.aborted) return;
        if (result.status === 401 || result.status === 403) {
          setResponse({ query, error: '서비스 모니터링을 조회할 권한이 없습니다.' });
          onAccessDenied(result.status);
          return;
        }
        if (!result.ok) throw new Error('Monitoring request failed');
        const data = await result.json();
        if (!controller.signal.aborted) setResponse({ query, data });
      } catch {
        if (!controller.signal.aborted) {
          setResponse({ query, error: '서비스 모니터링을 불러오지 못했습니다. 다시 시도해 주세요.' });
        }
      }
    }

    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60_000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [active, onAccessDenied, query]);

  return (
    <section className={styles.monitoring} aria-labelledby={heading}>
      <header className={`admin-header ${styles.header}`}>
        <h2 id={heading}>서비스 모니터링 · {periodLabel}</h2>
        <div className="admin-view-controls">
          <div className="admin-periods" role="group" aria-label="모니터링 집계 기간">
            {[1, 7, 30].map(days => (
              <button key={days} type="button" aria-pressed={query.days === days} aria-label={`최근 ${days}일`} title={`최근 ${days}일`}
                onClick={() => { if (query.days !== days) setQuery({ days }); }}>{days}일</button>
            ))}
          </div>
          <button className="admin-icon-button" type="button" aria-label={refreshLabel} title={refreshLabel} aria-busy={Boolean(previous)}
            onClick={() => setQuery({ days: query.days })}>
            <GoSync aria-hidden="true" />
          </button>
        </div>
      </header>
      {!current && !previous && <Skeleton variant="report" label="모니터링 지표를 불러오는 중" />}
      {current?.error && <p className={styles.empty} role="alert">{current.error}</p>}
      {(current?.data || previous) && <MonitoringReport data={current?.data || previous} />}
    </section>
  );
}
