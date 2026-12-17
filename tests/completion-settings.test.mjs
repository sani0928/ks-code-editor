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
    if (url.endsWith('/CompletionSettings.module.css')) {
      return { format: 'module', source: 'export default {}', shortCircuit: true };
    }
    if (!url.endsWith('/CompletionSettings.js')) return nextLoad(url, context);

    const source = readFileSync(new URL(url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { default: CompletionSettings } = await import('../components/Editor/CompletionSettings.js');
hooks.deregister();

test('controlled switches show each combination and have separate accessible labels and descriptions', () => {
  const combinations = [[true, true], [false, true], [true, false], [false, false]];
  for (const [enabled, snippetsEnabled] of combinations) {
    const props = { enabled, snippetsEnabled, onChange() {} };
    const $ = load(renderToStaticMarkup(createElement(CompletionSettings, props)));
    assert.equal($('fieldset legend').text(), '편집기 제안');
    const switches = $('fieldset input[type=checkbox][role=switch]');
    assert.equal(switches.length, 2);
    const states = switches.map((_, element) => $(element).is(':checked')).get();
    assert.deepEqual(states, [enabled, snippetsEnabled]);

    for (const [index, label] of ['자동완성', '알고리즘 스니펫'].entries()) {
      const control = switches.eq(index);
      const row = control.closest('label');
      const nameId = control.attr('aria-labelledby');
      const descriptionId = control.attr('aria-describedby');
      assert.equal(row.find(`[id="${nameId}"]`).text(), label);
      assert.match(row.find(`[id="${descriptionId}"]`).text(), /[가-힣]+/);
      assert.equal(control.attr('disabled'), undefined);
    }
  }
});
