import { isCodeFile } from './fileManager.js';
import { uniqueEditorTabs } from './editorTabs.js';

export function inputChanged(run, text, sample) {
  return Boolean(run && (run.inputText !== text || run.sample !== sample));
}

// input.txt remains the canonical stdin. Only a selected example needs a second draft.
export function savedInput(value) {
  const state = value?.inputState;
  if (Number.isSafeInteger(state?.sample) && state.sample >= 0 && typeof state.direct === 'string') {
    return { inputState: { sample: state.sample, direct: state.direct } };
  }
  return state?.edited === true ? { inputState: { edited: true } } : {};
}

export function inputForProblem(current, data, defaultText) {
  const saved = current.solutions?.[data.problemId];
  const text = current.files['input.txt'];
  // Older snapshots at the file limit can intentionally hydrate without default files.
  if (text == null && saved?.files['input.txt'] == null) return {};
  if (saved) return { text: saved.files['input.txt'] ?? defaultText, ...savedInput(saved) };
  if (!current.problem && (current.inputState?.edited || text !== defaultText)) {
    return { text, inputState: { edited: true } };
  }
  const sample = data.sampleInputs?.[0];
  return sample == null ? { text: defaultText } : { text: sample, inputState: { sample: 0, direct: defaultText } };
}

// Migrate only the mounted layout. Legacy JSON can still be read and compared verbatim.
export function codeLayout(layout, preferred) {
  const { groups, activeGroupId } = layout;
  if (!groups.some(group => group.tabs.includes('input.txt'))) return layout;
  const active = groups.find(group => group.id === activeGroupId);
  const target = preferred ?? active?.tabs.findLast(isCodeFile) ?? groups.flatMap(g => g.tabs).findLast(isCodeFile) ?? '파이쑝.py';
  const owner = groups.find(group => group.tabs.includes(target));
  const focus = active?.activeTab === 'input.txt' ? owner?.id ?? activeGroupId : activeGroupId;
  const cleaned = groups.map(group => {
    const tabs = group.tabs.filter(tab => tab !== 'input.txt');
    if (active?.activeTab === 'input.txt' && focus === group.id) {
      if (!tabs.includes(target)) tabs.push(target);
      return { ...group, tabs, activeTab: target };
    }
    return { ...group, tabs, activeTab: group.activeTab === 'input.txt' ? tabs[0] : group.activeTab };
  }).filter(group => group.tabs.length);
  if (cleaned.length === 1) cleaned[0].width = '100%';
  return { groups: uniqueEditorTabs(cleaned, focus), activeGroupId: focus };
}
