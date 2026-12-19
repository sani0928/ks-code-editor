import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load } from 'cheerio';

const hooks = registerHooks({
  load(url, context, next) {
    if (!url.endsWith('/Controls.js')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { Button, IconButton, Tabs, ProgressBar, Switch, Toast } = await import('../components/UI/Controls.js');
hooks.deregister();

const render = (component, props) => load(renderToStaticMarkup(createElement(component, props)));

test('busy, icon, toggle and alert controls expose their state without color', () => {
  assert.equal(render(Button, {busy:true})('button:disabled[aria-busy=true]').length, 1);
  const icon = render(IconButton, {label:'닫기'});
  assert.equal(icon('button').attr('aria-label'), '닫기');
  assert.equal(icon('[data-ks-tooltip]').text(), '닫기');
  assert.equal(render(Switch, {defaultChecked:true})('[role=switch]:checked').length, 1);
  assert.equal(render(Toast, {error:true})('p').attr('role'), 'alert');
});

test('only selected tab and corresponding content are reachable', () => {
  const $ = render(Tabs, {label:'평가',tabs:[['실행', '내용'],['분석','결과']], selected:1});
  const tab = $('[role=tab][tabindex=0]');
  assert.equal(tab.length, 1);
  assert.equal(tab.attr('aria-selected'), 'true');
  const panel = $('[role=tabpanel]:not([hidden])');
  assert.equal(panel.attr('id'), tab.attr('aria-controls'));
  assert.equal(panel.attr('aria-labelledby'), tab.attr('id'));
  assert.equal(panel.text(), '결과');
});

test('meter and fill use the same bounded value', () => {
  for (const [ratio, value] of [[-1,0],[0.65,65],[2,100],[NaN,0]]) {
    const $ = render(ProgressBar, {role:'meter', label:'AI 일일 한도', ratio});
    assert.equal($('[role=meter]').attr('aria-valuenow'), String(value));
    assert.equal($('[role=meter] > span').attr('style'), 'width:' + value + '%');
  }
});
