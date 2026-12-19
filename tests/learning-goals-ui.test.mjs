import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { activeSettings, goalProgress, initialSettings } from './fixtures/learning-goals.mjs';

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/LearningGoals.module.css')) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!url.endsWith('/Skeleton.js') && !url.endsWith('/LearningGoals.js')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: LearningGoals, GoalWidget } = await import('../components/learning/LearningGoals.js');
hooks.deregister();

const render = (progress, settings = activeSettings, busy = false) => load(renderToStaticMarkup(
  createElement(LearningGoals, { settings, progress, busy, onSave: async () => {}, onAction() {} }),
));
const widget = (progress, settings = activeSettings) => load(renderToStaticMarkup(
  createElement(GoalWidget, { settings, progress, onOpen() {} }),
));

test('new accounts leave the goal, widget and notices off and can always reach settings', () => {
  const $ = render(goalProgress.sunday, initialSettings);
  assert.match($('body').text(), /주간 목표가 꺼져 있어요/);
  assert.equal($('input[checked]').length, 0);
  assert.equal($('fieldset[disabled] input').length, 3);
  assert.equal($('input[type=number]').attr('min'), '1');
  assert.equal($('input[type=number]').attr('max'), '100');
  assert.equal($('input[type=number]').attr('step'), '1');
  assert.ok($(`label[for="${$('input[type=number]').attr('id')}"]`).length);
  assert.match($('button').first().text(), /목표 설정으로 이동/);
  assert.equal($('h2[tabindex="-1"]').text(), '목표 설정');
  assert.equal(widget(goalProgress.sunday, initialSettings)('button').length, 0);
  assert.equal(widget(goalProgress.sunday, { ...activeSettings, enabled: false })('button').length, 0);
});

test('the supplied KST Sunday and Monday snapshots retain their dates across the year boundary', () => {
  const sunday = render(goalProgress.sunday);
  const monday = render(goalProgress.monday);
  assert.deepEqual(sunday('time').slice(0, 2).map((_, node) => sunday(node).attr('datetime')).get(), ['2026-12-21', '2026-12-27']);
  assert.deepEqual(monday('time').map((_, node) => monday(node).attr('datetime')).get(), ['2026-12-28', '2027-01-03']);
  assert.match(monday('body').text(), /2026-12-28 \(월\) ~ 2027-01-03 \(일\)한국 시간/);
  assert.match(monday('body').text(), /이번 주 첫 문제를 풀어 보세요/);
  assert.equal(sunday('meter').attr('value'), '2');
  assert.equal(monday('meter').attr('value'), '0');
});

test('weekly counts show their sources, outstanding work, the next step and dated milestones', () => {
  const $ = render(goalProgress.sunday);
  assert.match($('body').text(), /solved\.ac 해결 기록2\/ 목표 3문제.*목표까지 1문제 남았어요.*에디터 학습 기록1건 완료오답 복습/s);
  assert.equal($('meter').attr('aria-label'), '확인된 해결 문제 수 기준 주간 목표 진행률');
  assert.match($('button').text(), /저장한 오답 한 문제 복습하기/);
  assert.deepEqual($('li strong').map((_, node) => $(node).text()).get(), ['그래프 유형 첫 해결', '오답 복습 완료']);
  assert.deepEqual($('li time').map((_, node) => $(node).attr('datetime')).get(), ['2026-12-24', '2026-12-26']);
});

test('partial coverage gives a verified lower bound while unknown coverage keeps the review count', () => {
  const partial = render(goalProgress.partial);
  assert.match(partial('body').text(), /조회된 기록만 반영했어요/);
  assert.doesNotMatch(partial('body').text(), /문제 남았어요/);
  assert.equal(partial('meter').attr('value'), '1');
  assert.match(widget(goalProgress.partial)('button').text(), /일부 확인 1 \/ 3문제/);
  for (const progress of [goalProgress.partialUnknown, goalProgress.unavailable]) {
    const $ = render(progress);
    assert.match($('body').text(), /미확인\/ 목표 3문제/);
    assert.equal($('meter').length, 0);
    assert.match(widget(progress)('button').text(), /해결 수 미확인/);
  }
  assert.match(render(goalProgress.unavailable)('body').text(), /에디터 학습 기록2건 완료/);
});

test('achieved counts remain visible above target while the meter caps at the target', () => {
  const $ = render(goalProgress.reached);
  assert.match($('body').text(), /목표 달성.*5\/ 목표 3문제/s);
  assert.equal($('meter').attr('value'), '3');
  assert.equal($('meter').attr('max'), '3');
  assert.match(widget(goalProgress.reached)('button').text(), /5 \/ 3문제/);
});

test('widget and in-app notices have independent opt-ins and settings stay available', () => {
  const hiddenWidget = { ...activeSettings, showWidget: false };
  const mutedNotice = { ...activeSettings, notificationsEnabled: false };
  assert.equal(widget(goalProgress.sunday, hiddenWidget)('button').length, 0);
  assert.match(render(goalProgress.sunday, hiddenWidget)('[role=status]').text(), /저장한 오답 한 문제부터/);
  assert.equal(widget(goalProgress.sunday, mutedNotice)('button').length, 1);
  assert.equal(render(goalProgress.sunday, mutedNotice)('[role=status]').text(), '');
  assert.match(render(goalProgress.sunday, hiddenWidget)('button').text(), /목표 설정으로 이동/);
});

test('an account with no loaded progress keeps settings and exposes the loading state', () => {
  const $ = render(null, activeSettings, true);
  assert.match($('[role=status] .sk-label').text(), /학습 기록을 불러오는 중/);
  assert.equal($('[data-skeleton=lines] [aria-hidden=true] .sk-lines').length, 1);
  assert.equal($('meter').length, 0);
  assert.ok($('fieldset').first().is('[disabled]'));
  assert.equal($('button[type=submit]').attr('aria-disabled'), 'true');
});
