import { getAlgorithmSnippets } from './algorithmSnippets.js';
import { getCompletionPreferences } from './completionPreferences.js';
import { codePresetLanguages, getUserCodePresets } from './userCodePresets.js';

const libraries = {
  python: {
    '내장 함수': 'print input range len enumerate zip map sorted sum min max',
    collections: 'deque Counter defaultdict',
    heapq: 'heappop heappush heapify',
    bisect: 'bisect_left bisect_right',
    itertools: 'combinations permutations product',
    math: 'gcd lcm sqrt ceil floor',
  },
  c: {
    'stdio.h': 'printf scanf fgets puts',
    'stdlib.h': 'qsort bsearch malloc calloc free',
    'string.h': 'strlen strcmp strcpy memset memcpy',
    'math.h': 'sqrt pow ceil floor',
  },
  cpp: {
    '<iostream>': 'cin cout',
    '<algorithm>': 'sort lower_bound upper_bound reverse min max',
    '<vector>': 'vector',
    '<queue>': 'queue priority_queue',
    '<deque>': 'deque',
    '<set>': 'set',
    '<unordered_map>': 'unordered_map',
  },
  java: {
    'java.util': 'ArrayList ArrayDeque HashMap HashSet PriorityQueue StringTokenizer Arrays Collections Scanner',
    'java.io': 'BufferedReader BufferedWriter InputStreamReader IOException',
    'java.lang': 'StringBuilder Integer Math System',
  },
  javascript: { 'Node.js': 'require process Buffer' },
};

const languages = Object.keys(libraries);
const presetLanguages = Object.keys(codePresetLanguages);
const registrations = new WeakMap();
const cache = new WeakMap();

// 자주 쓰는 기본형과 컨테이너 뒤에 오는 선언을 찾는다.
const typeName = /\b(?:void|int|auto|float|double|char|short|long|size_t|bool|boolean|byte|[A-Z]\w*|(?:std::)?(?:vector|deque|queue|pair|set|map|priority_queue|unordered_map|string))/;
const typeSuffix = /(?:<[^;{}()\n]{1,200}>)?(?:\s*\[\])*[*&\s]+/;
const names = /([a-zA-Z_]\w*(?:\s*,\s*[*&]*[a-zA-Z_]\w*(?=\s*[,;=]))*)\s*(?=[(=,;[:)])/;
const declarations = new RegExp(typeName.source + typeSuffix.source + names.source, 'g');

export function completionOptions(language, enabled) {
  return {
    quickSuggestions: enabled ? { other: true, comments: false, strings: false } : false,
    suggestOnTriggerCharacters: enabled,
    wordBasedSuggestions: enabled && !languages.includes(language) ? 'currentDocument' : 'off',
  };
}

// Monaco의 JS 서비스가 서로 다른 풀이를 한 전역 스크립트로 취급하지 않게 한다.
export function prepareJavaScript(monaco) {
  const defaults = monaco.typescript?.javascriptDefaults;
  if (!defaults) return;
  const options = defaults.getCompilerOptions();
  if (options.moduleDetection !== 3) {
    defaults.setCompilerOptions({ ...options, moduleDetection: 3 }); // ModuleDetectionKind.Force
  }
}

// 선언의 이름만 수집한다. 타입, 유효 범위와 모듈 해석은 하지 않는다.
function fileSymbols(model, language) {
  const version = model.getVersionId();
  const previous = cache.get(model);
  if (previous?.version === version && previous.language === language) return previous.symbols;
  const symbols = new Map();
  if (model.getValueLength() > 200_000) return symbols;

  const python = language === 'python';
  const ignored = python
    ? /#[^\n]*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g
    : /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g;
  const source = model.getValue().replace(ignored, ' ');
  const add = (name, kind) => {
    if (name && symbols.size < 500 && !symbols.has(name)) symbols.set(name, kind);
  };
  if (python) {
    for (const [, name, args] of source.matchAll(/\bdef\s+([\p{ID_Continue}]+)\s*\(([^)\n]*)\)/gu)) {
      add(name, 'Function');
      for (const arg of args.split(',')) add(arg.match(/^\s*\**([_\p{ID_Start}]\p{ID_Continue}*)/u)?.[1], 'Variable');
    }
    const assignments = /(?:^|;|\bfor)[ \t]*([_\p{ID_Start}]\p{ID_Continue}*(?:[ \t]*,[ \t]*\p{ID_Continue}+)*)(?:[ \t]*:[^=\n]+=(?!=)|[ \t]*(?:=(?!=)|\bin\b))/gmu;
    for (const [, names] of source.matchAll(assignments)) {
      for (const name of names.split(',')) add(name.trim(), 'Variable');
    }
  } else if (language === 'javascript') {
    for (const [, keyword, name] of source.matchAll(/\b(function|const|let|var)\s+([\w$]+)/g)) {
      add(name, keyword === 'function' ? 'Function' : 'Variable');
    }
  } else {
    for (const match of source.matchAll(declarations)) {
      const kind = source[match.index + match[0].length] === '(' ? 'Function' : 'Variable';
      for (const name of match[1].split(',')) add(name.trim().replace(/^[*&]+/, ''), kind);
    }
  }
  cache.set(model, { version, language, symbols });
  return symbols;
}

function escapeSnippetText(text) {
  return text.replace(/[\\$}]/g, '\\$&');
}

// 숫자 자리표시자만 Monaco에 넘겨 $HOME, $value, 역슬래시를 코드 그대로 삽입한다.
function userSnippetText(body) {
  return body.replace(/(\\?)(\$\{\d+:[^}\r\n]*\}|\$\{\d+\}|\$\d+)|[\\$}]/g, (text, slash, marker) => {
    if (!marker) return escapeSnippetText(text);
    if (slash) return escapeSnippetText(marker);
    const colon = marker.indexOf(':');
    return colon === -1 ? marker : marker.slice(0, colon + 1) + escapeSnippetText(marker.slice(colon + 1, -1)) + '}';
  });
}

function scopeForModel(editors, model) {
  let scope;
  for (const [editor, editorScope] of editors) {
    if (editor.getModel?.() !== model) continue;
    if (scope !== undefined && scope !== editorScope) return null;
    scope = editorScope;
  }
  return scope;
}

function suggestionsFor(monaco, editors, model, position) {
  const { enabled, snippetsEnabled } = getCompletionPreferences();
  const language = model.getLanguageId();
  if (!enabled) return [];
  const { lineNumber, column } = position;
  const { startColumn } = model.getWordUntilPosition(position);
  const range = { startLineNumber: lineNumber, endLineNumber: lineNumber, startColumn, endColumn: column };
  const prefix = model.getLineContent(lineNumber).slice(Math.max(0, startColumn - 80), startColumn - 1);
  const member = prefix.match(/(\w+)(?:\.|::)$/)?.[1];
  const kind = monaco.languages.CompletionItemKind;
  const items = new Map();
  const add = (label, detail, type) => {
    if (!items.has(label)) items.set(label, { label, detail, kind: kind[type], insertText: label, range });
  };

  const symbols = languages.includes(language) ? fileSymbols(model, language) : new Map();
  // JS의 현재 파일 심벌과 표준 객체는 Monaco가 이미 제안한다.
  const nativeJS = language === 'javascript' && monaco.typescript?.javascriptDefaults?.modeConfiguration?.completionItems;
  if (!member) {
    if (!nativeJS) {
      for (const [name, type] of symbols) add(name, type === 'Function' ? '이 파일의 함수' : '이 파일의 변수', type);
    }
    if (snippetsEnabled) {
      const scope = scopeForModel(editors, model);
      const userPrefixes = new Set();
      for (const snippet of getUserCodePresets(scope).snippets) {
        if (snippet.language !== language) continue;
        userPrefixes.add(snippet.prefix.normalize('NFC').toLowerCase());
        items.set(snippet.prefix, {
          label: snippet.prefix, detail: snippet.name + ' · 사용자 스니펫', kind: kind.Snippet,
          insertText: userSnippetText(snippet.body), range,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        });
      }
      for (const snippet of getAlgorithmSnippets(language)) {
        if (symbols.has(snippet.label) || userPrefixes.has(snippet.label)) continue;
        items.set(snippet.label, {
          ...snippet, kind: kind.Snippet, range,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        });
      }
    }
  }
  for (const [library, names] of Object.entries(libraries[language] ?? {})) {
    if (member && !(language === 'cpp' && member === 'std') && member !== library) continue;
    for (const name of names.split(' ')) {
      if (!member && symbols.has(name)) continue;
      add(name, library, 'Reference');
    }
  }
  return [...items.values()];
}

export function attachCompletions(editor, monaco, scope = null) {
  let registration = registrations.get(monaco);
  if (!registration) {
    const editors = new Map();
    const provider = monaco.languages.registerCompletionItemProvider(presetLanguages, {
      triggerCharacters: ['.'],
      provideCompletionItems(model, position) {
        return { suggestions: suggestionsFor(monaco, editors, model, position) };
      },
    });
    registration = { provider, editors };
    registrations.set(monaco, registration);
  }
  const attached = registration.editors.has(editor);
  registration.editors.set(editor, scope);
  if (attached) return;
  editor.onDidDispose(() => {
    registration.editors.delete(editor);
    if (!registration.editors.size) {
      registration.provider.dispose();
      registrations.delete(monaco);
    }
  });
}
