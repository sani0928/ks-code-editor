import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachCompletions, completionOptions, prepareJavaScript } from '../lib/editorCompletions.js';
import {
  getCompletionPreferences, saveCompletionPreferences, subscribeCompletionPreferences,
} from '../lib/completionPreferences.js';
import { deleteUserCodePreset, getUserCodePresets, saveUserCodePreset } from '../lib/userCodePresets.js';

function mockMonaco() {
  const providers = new Set();
  const monaco = {
    languages: {
      CompletionItemKind: { Variable: 1, Function: 2, Snippet: 3, Reference: 4 },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      registerCompletionItemProvider(languages, provider) {
        const entry = { languages, provider };
        providers.add(entry);
        return { dispose: () => providers.delete(entry) };
      },
    },
  };
  function mount(model, scope) {
    const editor = { getModel: () => model, onDidDispose(callback) { this.dispose = callback; } };
    attachCompletions(editor, monaco, scope);
    return editor;
  }
  function suggest(model) {
    const position = { lineNumber: 3, column: model.line.length + 1 };
    return [...providers].filter(entry => entry.languages.includes(model.language))
      .flatMap(entry => entry.provider.provideCompletionItems(model, position).suggestions);
  }
  return { monaco, mount, suggest, providers };
}

function file(language, source = '', line = '    bfs') {
  return {
    language, line, source, version: 1,
    getLanguageId() { return this.language; },
    getValueLength() { return this.source.length; },
    getValue() { return this.source; },
    getVersionId() { return this.version; },
    getWordUntilPosition() { return { startColumn: this.line.search(/\w*$/) + 1 }; },
    getLineContent() { return this.line; },
  };
}

const cases = [
  ['python', 'def solve(node):\n    total = node # fake = 123', 'deque'],
  ['c', 'int solve(int node) { int total = node; } // int fake;', 'qsort'],
  ['cpp', 'int solve(int node) { std::vector<int> total; } /* int fake; */', 'lower_bound'],
  ['java', 'static int solve(int node) { int[] total; String s = "int fake;"; }', 'ArrayDeque'],
  ['javascript', 'function solve(node) { const total = node; } // let fake;', 'require'],
];
for (const [language, source, library] of cases) {
  test(language + ' · 스니펫 범위, 현재 파일 선언과 라이브러리', () => {
    const { mount, suggest } = mockMonaco();
    mount();
    const items = suggest(file(language, source));
    const labels = items.map(item => item.label);
    assert.equal(labels.length, new Set(labels).size);
    assert.ok(!labels.includes('fake'));
    assert.ok(labels.includes(library));
    assert.equal(items.find(item => item.label === 'solve').kind, 2);
    assert.equal(items.find(item => item.label === 'total').kind, 1);
    assert.equal(items.filter(item => item.kind === 3).length, 7);
    const bfs = items.find(item => item.label === 'bfs');
    assert.equal(bfs.insertTextRules, 4);
    assert.match(bfs.insertText, /\$\{1:/);
    assert.deepEqual(bfs.range, { startLineNumber: 3, endLineNumber: 3, startColumn: 5, endColumn: 8 });
  });
}

test('한글 이름과 여러 변수 선언을 제안하고 주석과 문자열은 건너뛴다', () => {
  const { mount, suggest } = mockMonaco();
  mount();
  const py = file('python', 'def 탐색(시작):\n    거리: int = 0\n    가, 나 = 1, 2\n    """\nskip = 5\n"""');
  assert.deepEqual(suggest(py).filter(item => item.kind <= 2).map(item => item.label),
    ['탐색', '시작', '거리', '가', '나']);
  const cpp = file('cpp', 'int left, right; std::vector<int> edges; // int skip;');
  assert.deepEqual(suggest(cpp).filter(item => item.kind === 1).map(item => item.label),
    ['left', 'right', 'edges']);
});

test('분할과 재마운트 시 제공자 하나, 같은 버전의 다른 모델과 변경 전 이름 격리', () => {
  const { monaco, mount, suggest, providers } = mockMonaco();
  const first = mount();
  attachCompletions(first, monaco);
  const second = mount();
  const a = file('python', 'total = 5\ntotal = 7\ndef bfs(): pass');
  const b = file('python', 'limit = 10');
  assert.equal(providers.size, 1);
  assert.equal(suggest(a).filter(item => item.label === 'total').length, 1);
  assert.deepEqual(suggest(a).filter(item => item.label === 'bfs').map(item => item.kind), [2]);
  assert.ok(!suggest(b).some(item => item.label === 'total'));
  a.source = 'newName = 4';
  a.version++;
  assert.ok(!suggest(a).some(item => item.label === 'total'));
  first.dispose();
  assert.ok(suggest(b).some(item => item.label === 'limit'));
  second.dispose();
  assert.equal(providers.size, 0);
  mount();
  assert.equal(suggest(a).filter(item => item.label === 'bfs').length, 1);
  assert.deepEqual(suggest(file('html')), []);
  assert.equal(completionOptions('python', true).wordBasedSuggestions, 'off');
  assert.equal(completionOptions('html', true).wordBasedSuggestions, 'currentDocument');
});

test('모듈 한정, JS 내장 제안과 중복 방지, 큰 파일에서 스니펫 유지', () => {
  const { monaco, mount, suggest } = mockMonaco();
  mount();
  const heap = suggest(file('python', 'other = 5', 'heapq.he'));
  assert.ok(heap.some(item => item.label === 'heappush'));
  assert.ok(heap.every(item => item.detail === 'heapq'));
  const large = file('cpp', ' '.repeat(200001));
  large.getValue = () => assert.fail('큰 모델 전체 읽음');
  assert.ok(suggest(large).some(item => item.label === 'dfs'));
  let options = { allowJs: true };
  monaco.typescript = { javascriptDefaults: {
    getCompilerOptions: () => options, setCompilerOptions: next => { options = next; },
    modeConfiguration: { completionItems: true },
  } };
  prepareJavaScript(monaco);
  assert.deepEqual(options, { allowJs: true, moduleDetection: 3 });
  assert.ok(!suggest(file('javascript', 'let total = 1')).some(item => item.label === 'total'));
});

test('전체 및 스니펫 설정 분리, 새로고침, 잘못된 설정과 쓰기 실패', async t => {
  let stored = 'bad json';
  const storage = {
    getItem: () => stored,
    setItem: (_, value) => { stored = value; },
  };
  globalThis.window = Object.assign(new EventTarget(), { localStorage: storage });
  t.after(() => { delete globalThis.window; });
  const { suggest, mount } = mockMonaco();
  mount();
  const model = file('python', 'limit = 1');
  let changes = 0;
  const unsubscribe = subscribeCompletionPreferences(() => changes++);
  assert.deepEqual(getCompletionPreferences(), { enabled: true, snippetsEnabled: true });
  saveCompletionPreferences({ enabled: true, snippetsEnabled: false });
  assert.ok(suggest(model).some(item => item.label === 'limit'));
  assert.ok(!suggest(model).some(item => item.kind === 3));
  saveCompletionPreferences({ enabled: false, snippetsEnabled: true });
  assert.deepEqual(suggest(model), []);
  const reloaded = await import('../lib/completionPreferences.js?reload');
  assert.deepEqual(reloaded.getCompletionPreferences(), { enabled: false, snippetsEnabled: true });
  assert.deepEqual(completionOptions('javascript', false), {
    quickSuggestions: false, suggestOnTriggerCharacters: false, wordBasedSuggestions: 'off',
  });
  stored = null;
  window.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
  assert.equal(getCompletionPreferences().enabled, true);
  storage.setItem = () => { throw new Error('quota'); };
  saveCompletionPreferences({ enabled: false, snippetsEnabled: false });
  assert.equal(getCompletionPreferences().temporary, true);
  assert.deepEqual(suggest(model), []);
  unsubscribe();
  assert.equal(changes, 4);
});

test('같은 언어의 사용자 스니펫 우선, 모델 계정과 언어 분리, 삽입 문법 및 제안 끄기', async t => {
  const values = new Map();
  globalThis.window = Object.assign(new EventTarget(), { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  t.after(() => {
    saveCompletionPreferences({ enabled: true, snippetsEnabled: true });
    delete globalThis.window;
  });
  saveCompletionPreferences({ enabled: true, snippetsEnabled: true });
  const { SnippetParser } = await import('monaco-editor/esm/vs/editor/contrib/snippet/browser/snippetParser.js');
  const body = '  ${1:한글} $1 $HOME \\$2 \\path {value}\n$0';
  const preset = { name: '내 탐색', language: 'python', prefix: 'bfs', body };
  saveUserCodePreset('member-a', 'snippets', preset);
  saveUserCodePreset('guest', 'snippets', { ...preset, prefix: 'guest_code' });
  saveUserCodePreset('member-a', 'snippets', { ...preset, prefix: 'types', language: 'typescript' });
  const { monaco, mount, suggest, providers } = mockMonaco();
  const a = file('python');
  const b = file('python');
  const ts = file('typescript');
  const owner = mount(a, 'member-a');
  const guest = mount(b, 'guest');
  mount(ts, 'member-a');
  assert.equal(providers.size, 1);
  const [userBfs] = suggest(a).filter(item => item.label === 'bfs');
  assert.equal(suggest(a).filter(item => item.label === 'bfs').length, 1);
  assert.equal(userBfs.detail, '내 탐색 · 사용자 스니펫');
  assert.equal(userBfs.insertTextRules, 4);
  const parsed = new SnippetParser().parse(userBfs.insertText);
  assert.equal(parsed.toString(), '  한글 한글 $HOME $2 \\path {value}\n');
  assert.deepEqual(parsed.placeholders.map(item => item.index), [1, 1, 0]);
  assert.ok(!suggest(a).some(item => item.label === 'guest_code' || item.label === 'types'));
  assert.ok(suggest(b).some(item => item.label === 'guest_code'));
  assert.ok(suggest(b).some(item => item.label === 'bfs' && item.detail !== userBfs.detail));
  assert.deepEqual(suggest(ts).map(item => item.label), ['types']);
  const shared = mount(a, 'member-b');
  assert.ok(!suggest(a).some(item => item.detail === userBfs.detail));
  shared.dispose();
  assert.equal(providers.size, 1);

  const [original] = getUserCodePresets('member-a').snippets;
  saveUserCodePreset('member-a', 'snippets', { ...original, prefix: 'changed' }, original);
  assert.ok(suggest(a).some(item => item.label === 'changed'));
  deleteUserCodePreset('member-a', 'snippets', getUserCodePresets('member-a').snippets[0]);
  assert.ok(!suggest(a).some(item => item.label === 'changed'));
  attachCompletions(owner, monaco, 'member-b');
  assert.ok(!suggest(a).some(item => item.detail === userBfs.detail));
  saveCompletionPreferences({ enabled: true, snippetsEnabled: false });
  assert.ok(!suggest(b).some(item => item.kind === 3));
  assert.ok(suggest(b).some(item => item.label === 'print'));
  saveCompletionPreferences({ enabled: false, snippetsEnabled: true });
  assert.deepEqual(suggest(b), []);
  guest.dispose();
});
