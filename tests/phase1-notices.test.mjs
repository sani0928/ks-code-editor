import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Exercise the actual panel and notice imports without mounting unrelated players or account tools.
const hooks = registerHooks({
  resolve(name, context, nextResolve) {
    if (['./MusicPlayer', './CodeEvaluation', './WorkspaceFileImport'].includes(name)) {
      return { url: 'data:text/javascript,export default function Stub(){return null}', shortCircuit: true };
    }
    if (['./ExecutionNotice', './SaveStatusNotice', '../Editor/CompletionDialog', './CompletionSettings',
      './WorkspaceDiff', '../Editor/VimToggle', './PresetSettings',
      '../../lib/workspaceDiff', '../../lib/vimPreferences', '../../lib/userCodePresets',
      '../../lib/completionPreferences', '../../lib/execution', '../../lib/workspaceRecovery'].includes(name)) {
      return nextResolve(name + '.js', context);
    }
    return nextResolve(name, context);
  },
  load(url, context, nextLoad) {
    if (/\/(?:SaveStatusNotice|ExecutionNotice|WorkspaceRecovery|WorkspaceDiff|Vim|CompletionDialog|CompletionSettings)\.module\.css$/.test(url)) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!/\/(?:SaveStatusNotice|ExecutionNotice|WorkspaceRecovery|WorkspaceDiff|VimToggle|PresetSettings|OutputPanel|CompletionDialog|CompletionSettings)\.js$/.test(url)) {
      return nextLoad(url, context);
    }

    const source = readFileSync(new URL(url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});

const { default: SaveStatusNotice } = await import('../components/UI/SaveStatusNotice.js');
const { default: ExecutionNotice } = await import('../components/Terminal/ExecutionNotice.js');
const { default: OutputPanel } = await import('../components/Terminal/OutputPanel.js');
const { default: WorkspaceRecovery } = await import('../components/UI/WorkspaceRecovery.js');
hooks.deregister();

const renderSave = (props) => renderToStaticMarkup(createElement(SaveStatusNotice, props));
const renderExecution = (props) => renderToStaticMarkup(createElement(ExecutionNotice, props));

test('integrated recovery offers scoped retry and conflict resolution', () => {
  for (const [state, label, button] of [['failed', '저장 실패', '다시 저장'], ['conflict', '저장 충돌', '작업 선택']]) {
    const storage = { state, scope: 'cloud', retry() {}, conflict: state === 'conflict' };
    const html = renderToStaticMarkup(createElement(WorkspaceRecovery, { storage, snapshot: {}, memberId: '42' }));
    assert.ok(html.includes(label + ' · 클라우드'));
    assert.ok(html.includes('>' + button + '</button>'));
    assert.match(html, /저장 이력|문제 보관함/);
    assert.match(html, /자동완성 설정/);
    assert.match(html, /aria-label="Vim 키 바인딩"/);
    assert.match(html, /코드 템플릿/);
    assert.match(html, /사용자 스니펫/);
    assert.equal(html.match(/role="switch"/g)?.length, 3);
  }
});

test('invalid captures still expose the live and prior emergency exports without a futile retry', () => {
  const storage = { state: 'failed', scope: 'cloud', retry() {}, emergency: { files: { '1.py': 'previous' } } };
  const html = renderToStaticMarkup(createElement(WorkspaceRecovery, { storage, snapshot: null, memberId: '42' }));
  assert.match(html, /저장 실패/);
  assert.match(html, /JSON 내려받기/);
  assert.match(html, /이전 미저장본 내려받기/);
  assert.doesNotMatch(html, /다시 저장/);
});

test('integrated output shows a single traceback, limits and accurate stop scope', () => {
  const panel = (environment, result) => renderToStaticMarkup(createElement(OutputPanel, { environment, result }));
  const stderr = 'Traceback (most recent call last):\n  File "<editor>", line 7\nIndexError: tuple index out of range';
  const html = panel('python', { status: 'runtime_error', errorKind: 'runtime', stderr, message: 'generic' });
  for (const pattern of [/Traceback/g, /IndexError: tuple/g, /반복 범위와 입력 개수/g, /편집기 7번째 줄/g]) {
    assert.equal(html.match(pattern)?.length, 1);
  }
  assert.match(html, /64 KiB/);
  assert.doesNotMatch(html, /generic|표준 오류/);
  assert.match(panel('python', { status: 'success', stderr: 'warning' }), /표준 오류.*warning/);
  const stopped = panel('remote', { status: 'cancelled', errorKind: 'cancelled', message: '원격 중지 안내' });
  assert.match(stopped, /원격 실행 요청 중지됨/);
  assert.match(stopped, /원격 중지 안내/);
  assert.match(stopped, /요청 기준/);
  assert.match(stopped, /작업은 계속될 수 있습니다/);
  assert.doesNotMatch(stopped, /64 KiB/);
});

test('save notice shows the correct scope and available action for each transition', () => {
  const cases = [
    ['idle', '', null],
    ['saving', '에 저장 중', null],
    ['saved', '에 저장됨', null],
    ['failed', '저장 실패 · ', '다시 저장'],
    ['conflict', '저장 충돌 · ', '작업 선택'],
  ];
  for (const [scope, label] of [['browser', '이 브라우저'], ['cloud', '클라우드']]) {
    for (const [state, text, action] of cases) {
      const html = renderSave({ state, scope, onRetry() {}, onResolve() {} });
      const statusText = html.match(/role="status"[^>]*>([^<]*)<\/span>/)?.[1];
      assert.equal(statusText, state === 'idle' ? '' : action ? text + label : label + text);
      assert.equal(html.match(/<button type="button">([^<]*)<\/button>/)?.[1] ?? null, action);
    }
  }
  assert.doesNotMatch(renderSave({ state: 'failed', scope: 'browser' }), /<button/);
  assert.doesNotMatch(renderSave({ state: 'conflict', scope: 'cloud' }), /<button/);
});

test('execution notice shows current state and only the limits supplied by the caller', () => {
  const cases = [
    ['idle', '실행 대기'],
    ['preparing', '준비 중'],
    ['running', '실행 중'],
    ['stopped', '실행 중지됨'],
    ['finished', '실행 완료'],
  ];
  for (const [status, label] of cases) {
    const html = renderExecution({ environment: 'python', status, errorKind: 'runtime', message: '이전 오류' });
    assert.match(html, /브라우저 Python/);
    assert.equal(html.match(/role="status"[^>]*>([^<]*)<\/span>/)?.[1], label);
    assert.equal(html.match(/미확인/g)?.length, 3);
    assert.doesNotMatch(html, /이전 오류|<details/);
  }
  const html = renderExecution({
    environment: 'remote', status: 'stopped', limits: { timeMs: 1250, memoryBytes: null, outputBytes: 2048 },
  });
  assert.match(html, /원격 실행 요청 중지됨/);
  assert.match(html, /<dt>시간<\/dt><dd>1\.25초<\/dd>/);
  assert.match(html, /<dt>메모리<\/dt><dd>미확인<\/dd>/);
  assert.match(html, /<dt>출력<\/dt><dd>2 KiB<\/dd>/);
  const memory = renderExecution({ environment: 'remote', status: 'idle', limits: { memoryBytes: 256 * 1024 ** 2 } });
  assert.match(memory, /<dt>메모리<\/dt><dd>256 MiB<\/dd>/);
});

test('execution notice distinguishes code, limit, cancellation, connection and provider errors', () => {
  const cases = [
    ['compile', '컴파일·구문 오류'], ['runtime', '실행 오류'], ['timeout', '실행 시간 초과'],
    ['memory', '메모리 한도 초과'], ['output', '출력 한도 초과'], ['cancelled', '원격 실행 요청 중지됨'],
    ['network', '네트워크 오류'], ['provider', '실행 서비스 오류'],
  ];
  for (const [errorKind, label] of cases) {
    const html = renderExecution({ environment: 'remote', status: 'error', errorKind, message: '원본 진단' });
    assert.equal(html.match(/role="status"[^>]*>([^<]*)<\/span>/)?.[1], label);
    assert.equal(html.includes('<pre>원본 진단</pre>'), errorKind !== 'cancelled');
    const serviceFailure = errorKind === 'network' || errorKind === 'provider';
    assert.equal(html.includes('다시 시도해 보세요'), serviceFailure);
    assert.equal(html.includes('Python 파일을 열어'), serviceFailure);
  }
  const html = renderExecution({ environment: 'python', status: 'error', errorKind: 'network' });
  assert.match(html, /인터넷 연결을 확인/);
  assert.doesNotMatch(html, /Python 파일을 열어|<details/);
});

test('Python IndexError explains zero-based indexing and preserves the raw traceback', () => {
  const traceback = [
    'Traceback (most recent call last):',
    '  File "<editor>", line 8, in <module>',
    '  File "<editor>", line 4, in get_item',
    '  File "/module.py", line 17, in get_item',
    'IndexError: list index out of range',
  ].join('\r\n');
  const props = { environment: 'python', status: 'error', errorKind: 'runtime' };
  const html = renderExecution({ ...props, message: traceback });
  assert.match(html, /인덱스 범위 오류 \(IndexError\)/);
  assert.match(html, /첫 인덱스는 0이고 마지막 인덱스는 2/);
  assert.match(html, /반복 범위와 입력 개수/);
  assert.match(html, /<details[^>]*><summary>오류 원문 · 편집기 4번째 줄<\/summary>/);
  assert.match(html, /<pre>Traceback[\s\S]*&lt;editor&gt;[\s\S]*IndexError: list index out of range<\/pre>/);
  assert.doesNotMatch(html, /<details[^>]*\bopen(?:=|\s|>)/);
  const shortMessage = renderExecution({ ...props, message: 'IndexError' });
  assert.match(shortMessage, /인덱스 범위 오류/);
  assert.doesNotMatch(shortMessage, /번째 줄/);
  for (const [environment, message] of [
    ['remote', traceback], ['python', `${traceback}\n\nValueError: IndexError`],
  ]) {
    assert.doesNotMatch(renderExecution({ ...props, environment, message }), /인덱스 범위 오류/);
  }
});
