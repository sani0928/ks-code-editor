import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeLayout, inputForProblem } from '../lib/workspaceInput.js';
import { compareExample } from '../lib/exampleComparison.js';
import { normalizeWorkspace, switchSolution } from '../lib/workspaceSnapshot.js';
import { problemCases } from '../lib/testCases.js';

const data = { problemId: '1', filename: 'A.html', previewHtml: '', title: 'A', sampleInputs: ['', ''], sampleOutputs: ['1', '2'] };
test('explicit sample takes precedence over ambiguous direct matches', () => {
  assert.equal(compareExample(data, '', '1'), null);
  assert.equal(compareExample(data, '', '2', 1).matches, true);
  assert.equal(compareExample(data, ' ', '1', 0), null);
});
test('standalone input and test persist and legacy groups return to the last code file', () => {
  const item = { id: 'u1', input: '', expected: null, verified: false, source: 'user' };
  const s = normalizeWorkspace({ files: { 'input.txt': '10 20', 'A.py': '' }, inputState: { edited: true },
    testCases: { standalone: [item] }, groups: [{ tabs: ['input.txt'] }, { tabs: ['A.py'] }], lastCodeFile: 'A.py' });
  assert.deepEqual(problemCases(null, s.testCases), [item]);
  assert.equal(inputForProblem(s, data, '10 20').text, '10 20');
  const layout = codeLayout(s, s.lastCodeFile);
  assert.deepEqual(layout.groups.map(g => g.tabs), [['A.py']]);
  assert.equal(layout.groups[0].id, layout.activeGroupId);
});
test('A to B to A keeps empty example and independent direct draft', () => {
  const s = normalizeWorkspace({ problem: data, files: { 'input.txt': '' }, inputState: { sample: 1, direct: 'draft' } });
  const next = normalizeWorkspace({ files: { 'input.txt': 'B' }, solutions: switchSolution(s, '2').solutions });
  assert.deepEqual(inputForProblem(next, data, '10 20'), { text: '', inputState: s.inputState });
});
