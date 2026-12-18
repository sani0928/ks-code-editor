import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeLayout, inputChanged, inputForProblem } from '../lib/workspaceInput.js';
import { compareExample } from '../lib/exampleComparison.js';
import { normalizeWorkspace, switchSolution } from '../lib/workspaceSnapshot.js';
import { problemCases } from '../lib/testCases.js';

const data = { problemId: '1', filename: 'A.html', previewHtml: '', title: 'A', sampleInputs: ['', ''], sampleOutputs: ['1', '2'] };
test('explicit sample takes precedence over ambiguous direct matches', () => {
  const run = { inputText: '', sample: 0 };
  assert.equal(inputChanged(run, '', 0), false);
  assert.equal(inputChanged(run, '', 1), true);
  assert.equal(inputChanged(run, ''), true);
  assert.equal(inputChanged(run, ' ', 0), true);
  assert.equal(compareExample(data, '', '1'), null);
  assert.equal(compareExample(data, '', '2', 1).matches, true);
  assert.equal(compareExample(data, ' ', '1', 0), null);
});
test('standalone input and test persist and legacy groups return to the last code file', () => {
  assert.deepEqual(inputForProblem({ files: {} }, data, '10 20'), {});
  assert.deepEqual(inputForProblem({ files: {}, solutions: { 1: { files: {} } } }, data, '10 20'), {});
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

test('test-only conflicts and archived file changes stay attributable to a problem', async () => {
  const { solutionChanges } = await import('../lib/workspaceDiff.js');
  const before = { files: {}, solutions: { 2: { files: { 'a.py': 'old' } } }, testCases: { 1: [{ id: 'x', input: 'a' }, { id: 'y' }] } };
  const after = { files: {}, solutions: { 2: { files: { 'a.py': 'new' } } }, testCases: { 1: [{ id: 'x', input: 'b' }, { id: 'z' }] } };
  const rows = solutionChanges(before, after);
  assert.deepEqual(rows.find(row => row.id === '1').cases.map(c => c.kind), ['변경', '삭제', '추가']);
  assert.equal(rows.find(row => row.id === '2').files[0].before, 'old');
});
