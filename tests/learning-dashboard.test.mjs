import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { summarizeLearningDashboard } from '../components/learning/learningDashboardStats.js';

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/LearningDashboard.module.css')) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!url.endsWith('/LearningDashboard.js')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: LearningDashboard } = await import('../components/learning/LearningDashboard.js');
hooks.deregister();

const now = Date.parse('2026-12-05T02:00:00Z');
const fullMonth = { status: 'complete', from: '2026-12-01', to: '2026-12-05' };
const makeActivity = (id, at, fields) => ({ id, problemId: '1000', at, tags: ['수학'], kind: 'test', outcome: 'passed', ...fields });
const makeSolve = (problemId, at, tags = []) => ({ problemId, at, tags });
const summarize = (data, time = now) => summarizeLearningDashboard(data, time);
const renderDashboard = props => load(renderToStaticMarkup(createElement(LearningDashboard, props)));

test('KST midnight changes the month, includes explicit offsets, and keeps a cross-month streak', () => {
  const records = {
    solves: [
      makeSolve('1000', '2026-11-30T14:59:59.999Z'),
      makeSolve('1001', '2026-11-30T15:00:00Z'),
      makeSolve('1002', '2026-12-01T00:01:00+09:00'),
      makeSolve('1003', '2026-12-02'),
    ],
    activities: [
      makeActivity('before', '2026-11-30T14:59:59.999Z'),
      makeActivity('after', '2026-11-30T15:00:00Z'),
    ],
    coverage: { status: 'complete', from: '2026-11-01', to: '2026-12-05' },
  };
  const before = summarize(records, Date.parse('2026-11-30T14:59:59.999Z'));
  const atMidnight = summarize(records, Date.parse('2026-11-30T15:00:00Z'));
  assert.deepEqual(before.period, { year: 2026, month: 11, from: '2026-11-01', to: '2026-11-30', firstWeekday: 6 });
  assert.deepEqual(atMidnight.period, { year: 2026, month: 12, from: '2026-12-01', to: '2026-12-01', firstWeekday: 1 });
  assert.equal(before.solvedCount, 1);
  assert.equal(atMidnight.solvedCount, 1);
  assert.equal(summarize(records).solvedCount, 3);
  assert.equal(atMidnight.studyDayCount, 1);
  assert.deepEqual(atMidnight.streaks, { current: 2, longest: 2 });
  assert.deepEqual(atMidnight.days.slice(0, 2), [
    { date: '2026-12-01', active: true, today: true, future: false },
    { date: '2026-12-02', active: false, today: false, future: true },
  ]);
});

test('streak carries through yesterday, clears after a gap, and restarts without losing the record', () => {
  const activities = [1, 2, 3, 6].map(day => makeActivity(`day-${day}`, `2026-12-0${day}`));
  const endOf = date => Date.parse(`2026-12-0${date}T14:59:59Z`);
  assert.deepEqual(summarize({ activities }, endOf(4)).streaks, { current: 3, longest: 3 });
  assert.deepEqual(summarize({ activities }, endOf(5)).streaks, { current: 0, longest: 3 });
  assert.deepEqual(summarize({ activities }, endOf(6)).streaks, { current: 1, longest: 3 });
  assert.equal(summarize({ activities }, endOf(6)).studyDayCount, 4);
});

test('duplicate IDs, same-day activity, repeated problems and multi-tag problems use independent deduplication', () => {
  const activities = [
    makeActivity('one', '2026-12-01', { tags: ['BFS', ' BFS ', '그래프'] }),
    makeActivity('one', '2026-12-02', { problemId: '8000', tags: ['중복'] }),
    makeActivity('two', '2026-12-01', { problemId: 1000, tags: ['그래프'], kind: 'review', outcome: 'failed' }),
    makeActivity('three', '2026-12-03', { problemId: '01000', tags: ['BFS'], outcome: 'unverified' }),
    makeActivity('four', '2026-12-03', { problemId: '1001', tags: ['BFS'] }),
  ];
  const solves = [
    makeSolve('1000', '2026-12-04', ['BFS', '그래프']),
    makeSolve(1000, '2026-12-01', ['BFS', 'BFS']),
    makeSolve('1001', '2026-11-28', ['BFS']),
    makeSolve('1001', '2026-12-05', ['BFS']),
  ];
  const data = summarize({ activities, solves });
  assert.equal(data.solvedCount, 1);
  assert.equal(data.studyDayCount, 2);
  assert.deepEqual(data.tags, [
    { tag: 'BFS', solved: 1, attempted: 2 }, { tag: '그래프', solved: 1, attempted: 1 },
  ]);
  assert.deepEqual(data.recent, [
    { problemId: '1000', date: '2026-12-03', kind: 'test', outcome: 'unverified', solved: true },
    { problemId: '1001', date: '2026-12-03', kind: 'test', outcome: 'passed', solved: true },
  ]);
});

test('editor test success counts as study and remains independent from external confirmation', () => {
  const activities = [
    makeActivity('pass', '2026-12-01'),
    makeActivity('review', '2026-12-02', { problemId: '1001', kind: 'review', outcome: 'unverified' }),
    makeActivity('untied', '2026-12-03', { problemId: null }),
    makeActivity('plain-run', '2026-12-04', { kind: 'run' }),
  ];
  const data = summarize({ activities, coverage: fullMonth });
  assert.equal(data.solvedCount, 0);
  assert.equal(data.studyDayCount, 3);
  assert.deepEqual(data.tags, [{ tag: '수학', solved: 0, attempted: 2 }]);
  assert.deepEqual(data.recent.map(event => [event.problemId, event.solved]), [['1001', false], ['1000', false]]);
});

test('coverage describes only the observed portion of the current month and keeps verified records', () => {
  assert.deepEqual(summarize({ coverage: fullMonth }).coverage, fullMonth);
  assert.deepEqual(summarize({ coverage: { ...fullMonth, from: '2026-12-03' } }).coverage, {
    status: 'partial', from: '2026-12-03', to: '2026-12-05',
  });
  assert.deepEqual(summarize({ coverage: { ...fullMonth, status: 'partial', from: '2026-11-20', to: '2026-12-31' } }).coverage, {
    status: 'partial', from: '2026-12-01', to: '2026-12-05',
  });
  assert.deepEqual(summarize({ coverage: { ...fullMonth, from: '2026-11-01', to: '2026-11-30' } }).coverage, { status: 'unavailable' });
  assert.deepEqual(summarize({ coverage: { ...fullMonth, from: '2026-11-31' } }).coverage, { status: 'unavailable' });
  assert.deepEqual(summarize({ coverage: { status: 'unavailable' } }).coverage, { status: 'unavailable' });
  const someConfirmed = summarize({ solves: [makeSolve(1000, '2026-12-02')] });
  assert.equal(someConfirmed.solvedCount, 1);
  assert.deepEqual(someConfirmed.coverage, { status: 'partial' });
});

test('missing and ambiguous dates, invalid records, and events in the future do not inflate statistics', () => {
  const badDates = [null, '', '2026-11-31', '2026-12-01T08:10:00', '2026-12-05T02:00:01Z'];
  const activities = badDates.map((date, index) => makeActivity(`invalid-${index}`, date));
  const solves = badDates.map((date, index) => makeSolve(index + 1, date));
  const data = summarize({ activities, solves: [...solves, makeSolve(true, '2026-12-01')] });
  assert.equal(data.solvedCount, 0);
  assert.equal(data.studyDayCount, 0);
  assert.deepEqual(data.streaks, { current: 0, longest: 0 });
  assert.deepEqual(data.recent, []);
  assert.deepEqual(data.tags, []);
});

test('new account, partial coverage and missing permissions have distinct dashboards', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now });
  const member = { id: 'new', handle: 'learner' };
  const empty = renderDashboard({ member, coverage: fullMonth });
  assert.match(empty.text(), /아직 해결한 문제가 없어요/);
  assert.deepEqual(empty('dd').map((_, node) => empty(node).text()).get(), ['0 문제']);
  assert.match(empty.text(), /아직 이번 달 학습 기록이 없어요.*예제를 모두 실행/);
  assert.equal(empty('h1').text(), '2026년 12월 기록');
  assert.match(empty.text(), /이번 달에 알고리즘 태그가 있는 기록이 없어요/);
  const partial = renderDashboard({ member, coverage: { ...fullMonth, status: 'partial' } });
  assert.equal(partial('dd').first().text(), '미확인');
  assert.match(partial.text(), /일부 기록만 확인됐어요/);
  const unavailable = renderDashboard({ member, coverage: { status: 'unavailable' } });
  assert.equal(unavailable('dd').first().text(), '미확인');
  assert.match(unavailable.text(), /이번 달 해결 기록을 확인할 수 없어요/);
});

test('dashboard markup labels calendar days, tag columns, and the two independent outcomes', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now });
  const $ = renderDashboard({
    member: { id: 'one', handle: 'learner' },
    activities: [makeActivity('a', '2026-12-02'), makeActivity('b', '2026-12-05', { problemId: 1001, tags: ['BFS'] })],
    solves: [makeSolve('1000', '2026-11-28', ['수학']), makeSolve('1002', '2026-12-05', ['DP'])],
    coverage: { ...fullMonth, status: 'partial' },
    onOpenProblem() {},
  });
  assert.match($('h2').first().text(), /solved\.ac 해결 기록/);
  assert.equal($('dd').first().text(), '1 문제');
  assert.equal($('ol li[aria-current="date"]').attr('data-active'), 'true');
  assert.match($('ol li[aria-current="date"]').text(), /12월 5일, 학습함/);
  assert.deepEqual($('th[scope="col"]').map((_, node) => $(node).text()).get(), ['태그', 'solved.ac 해결', '에디터 시도']);
  assert.match($('tr').filter((_, node) => $(node).text().startsWith('BFS')).text(), /미확인/);
  assert.deepEqual($('ul button').map((_, node) => $(node).attr('aria-label')).get(), ['1001번 문제 열기', '1000번 문제 열기']);
  assert.match($('ul li').first().text(), /테스트 통과.*solved\.ac 해결 미확인/);
  assert.match($('ul li').last().text(), /테스트 통과.*solved\.ac 해결 확인/);
});

test('the dashboard uses each member’s supplied records and hides records on logout', ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now });
  const records = { activities: [makeActivity('a', '2026-12-02', { problemId: '1337' })], coverage: fullMonth };
  const first = renderDashboard({ ...records, member: { id: 'one', handle: 'first-user' } });
  assert.match(first.text(), /한국 시간 · first-user/);
  assert.match(first.text(), /1337번/);
  const second = renderDashboard({ member: { id: 'two', handle: 'second-user' } });
  assert.match(second.text(), /한국 시간 · second-user/);
  assert.doesNotMatch(second.text(), /1337번|first-user/);
  const guest = renderDashboard({ ...records, member: null });
  assert.match(guest.text(), /solved\.ac로 로그인하면/);
  assert.doesNotMatch(guest.text(), /1337번/);
});
