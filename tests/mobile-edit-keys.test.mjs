import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { load } from 'cheerio';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/MobileEditKeys.module.css')) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!url.endsWith('/MobileEditKeys.js')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: MobileEditKeys, pairCommand } = await import('../components/Editor/MobileEditKeys.js');
hooks.deregister();

test('mobile editing keys have Korean labels and wait for a Monaco instance', () => {
  const unmounted = load(renderToStaticMarkup(createElement(MobileEditKeys, { editor: null })));
  const mounted = load(renderToStaticMarkup(createElement(MobileEditKeys, { editor: {} })));
  assert.equal(unmounted('[role="group"]').attr('aria-label'), '코드 편집 보조 키');
  assert.equal(unmounted('button:disabled').length, 5);
  assert.deepEqual(mounted('button:enabled').map((_, button) => mounted(button).attr('aria-label')).get(), [
    '들여쓰기', '내어쓰기', '소괄호 삽입', '대괄호 삽입', '중괄호 삽입',
  ]);
});

test('all bracket pairs insert a tracked edit and put the cursor between the brackets', () => {
  const selection = { startLineNumber: 2, startColumn: 4, selectionStartLineNumber: 2, selectionStartColumn: 4 };
  for (const pair of ['()', '[]', '{}']) {
    const command = pairCommand(selection, pair);
    let edit;
    command.getEditOperations({ getValueInRange: () => '' }, {
      addTrackedEditOperation(range, text) { edit = { range, text }; },
    });
    assert.deepEqual(edit, { range: selection, text: pair });
    const transformedRange = { startLineNumber: 2, startColumn: 6, endLineNumber: 2, endColumn: 8 };
    assert.deepEqual(command.computeCursorState(null, { getInverseEditOperations: () => [{ range: transformedRange }] }), {
      selectionStartLineNumber: 2, selectionStartColumn: 7, positionLineNumber: 2, positionColumn: 7,
    });
  }
});

test('wrapping a reversed multiline selection preserves CRLF, Korean text, and selection direction', () => {
  const selection = { startLineNumber: 2, startColumn: 4, selectionStartLineNumber: 3, selectionStartColumn: 3 };
  const command = pairCommand(selection, '{}');
  const text = '한글\r\n  ';
  command.getEditOperations({ getValueInRange: () => text }, {
    addTrackedEditOperation(range, replacement) {
      assert.equal(range, selection);
      assert.equal(replacement, `{${text}}`);
    },
  });
  const transformedRange = { startLineNumber: 2, startColumn: 4, endLineNumber: 3, endColumn: 4 };
  assert.deepEqual(command.computeCursorState(null, { getInverseEditOperations: () => [{ range: transformedRange }] }), {
    selectionStartLineNumber: 3, selectionStartColumn: 3, positionLineNumber: 2, positionColumn: 5,
  });
});
