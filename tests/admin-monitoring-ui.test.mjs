import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { emptyReport, readPricing } from '../lib/monitoring.js';
import { monitoringFixture } from './fixtures/phase4-monitoring.mjs';

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/AdminMonitoring.module.css')) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!url.endsWith('/Skeleton.js') && !url.endsWith('/AdminMonitoring.js')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: AdminMonitoring, MonitoringReport } = await import('../components/Editor/AdminMonitoring.js');
hooks.deregister();

function render(data = monitoringFixture) {
  return load(renderToStaticMarkup(createElement(MonitoringReport, { data })));
}

function metrics($, heading) {
  const card = $('h3, h4').filter((_, item) => $(item).text().startsWith(heading)).parent().first();
  return Object.fromEntries(card.find('dt').map((_, term) => [[$(term).text(), $(term).next('dd').text()]]).get());
}

test('monitoring starts loading at 7 days and offers 1, 7 and 30 days', () => {
  const $ = load(renderToStaticMarkup(createElement(AdminMonitoring)));
  assert.equal($('button[aria-pressed=true]').text(), '7일');
  assert.deepEqual($('button[aria-pressed]').map((_, button) => $(button).text()).get(), ['1일', '7일', '30일']);
  assert.match($('[role="status"] .sk-label').text(), /불러오는 중/);
  assert.equal($('[data-skeleton=report] [aria-hidden=true] .sk-cards').length, 1);
});

test('execution success rates exclude cancellation and preserve local, remote, and unknown latency', () => {
  const $ = render();
  assert.deepEqual(metrics($, 'C++'), { 성공률: '95%95건 / 완료 100건', 실패: '5건', 취소: '2건', '평균 지연': '184 ms' });
  assert.deepEqual(metrics($, 'Java원격'), { 성공률: '집계 없음0건 / 완료 0건', 실패: '0건', 취소: '4건', '평균 지연': '미확인' });
  assert.equal(metrics($, 'Python')['평균 지연'], '0 ms');
  assert.match($('body').text(), /브라우저 · Pyodide.*비회원 3건/s);
});

test('feature-level errors and USD estimates preserve unknown usage, missing rates, and price date', () => {
  const $ = render();
  assert.equal(metrics($, '옜다힌트')['오류율'], '10%오류 1건');
  assert.equal(metrics($, '옜다힌트')['캐시 읽기 토큰'], '200');
  assert.match(metrics($, '옜다힌트')['추정 비용'], /0\.0026/);
  assert.equal(metrics($, '옜다평가')['추정 비용'], '단가 미설정');
  assert.equal(metrics($, '옜다추천')['추정 비용'], '미확인');
  assert.match($('body').text(), /단가 기준일 2026-12-01/);
  assert.match($('body').text(), /캐시 읽기·캐시 쓰기/);

  const withoutPricing = render({ ...monitoringFixture, pricingAsOf: null, ai: [monitoringFixture.ai[2]] });
  assert.match(withoutPricing('body').text(), /단가 기준일 미설정/);
  assert.equal(metrics(withoutPricing, '옜다추천')['추정 비용'], '단가 미설정');
});

test('problem and visit rates keep their denominators and show KST scope', () => {
  const $ = render();
  assert.equal(metrics($, '문제 조회')['실패율'], '10%');
  assert.deepEqual(metrics($, '방문 활동'), { DAU: '12명일간 활성 사용자', WAU: '38명주간 활성 사용자', 재방문율: '37.5%15명 / 대상 40명' });
  assert.match($('body').text(), /2026-12-12 ~ 2026-12-18 · Asia\/Seoul/);
  assert.match($('body').text(), /관리자·비회원 제외.*직전 7일 방문자/s);
});

test('dependency health has distinct text for all four statuses and renders midnight in the report timezone', () => {
  const $ = render();
  assert.deepEqual($('[data-status]').map((_, cell) => $(cell).text()).get(), ['정상', '성능 저하', '장애', '미확인']);
  assert.match($('[data-status=ok]').next('small').text(), /12\. 18\. 00:00/);
  assert.equal($('[data-status=unknown]').next('small').text(), '지연 미확인 · 확인 미확인');
});

test('zero-activity reports render empty states while unavailable aggregates retain dependency health', () => {
  const { activity } = monitoringFixture;
  const emptyReport = { ...monitoringFixture, execution: [], ai: [], dependencies: [], notes: [],
    activity: { ...activity, dau: 0, wau: 0, returning: 0, eligible: 0 }, problems: { requests: 0, errors: 0, avgMs: null } };
  const empty = render(emptyReport);
  assert.equal(empty('[role=alert]').length, 0);
  assert.match(empty('body').text(), /점검 결과가 없습니다.*기록된 실행이 없습니다.*기록된 AI 요청이 없습니다/s);
  assert.equal(metrics(empty, '문제 조회')['실패율'], '집계 없음');
  assert.equal(metrics(empty, '문제 조회')['요청'], '0건');

  const unavailable = render({ ...emptyReport, dependencies: monitoringFixture.dependencies,
    activity: { ...activity, dau: null, wau: null, returning: null, eligible: null }, problems: { requests: null, errors: null, avgMs: null } });
  assert.match(unavailable('[role=alert]').text(), /집계를 확인할 수 없습니다/);
  assert.match(unavailable('body').text(), /실행 집계 미확인.*AI 요청 집계 미확인/s);
  assert.equal(unavailable('[data-status=error]').text(), '장애');
});

test('Luna pricing discloses the threshold and cache write rate', () => {
  const pricing = readPricing('2026-12-19', '');
  const { lunaPricing, pricingAsOf } = emptyReport(monitoringFixture.period, pricing);
  const $ = render({ ...monitoringFixture, lunaPricing, pricingAsOf });
  const details = $('details').text();
  assert.match(details, /272,000/);
  assert.match(details, /0.1 \/ 0.01 \/ 0.125 \/ 0.5/);
  assert.match(details, /0.2 \/ 0.02 \/ 0.25 \/ 0.75/);
});
