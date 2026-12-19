import { createInitialFiles, isCodeFile } from './fileManager.js';
import { savedInput } from './workspaceInput.js';
import { uniqueEditorTabs } from './editorTabs.js';
import { normalizeTestCases } from './testCases.js';

export const workspaceMaxBytes = 2_500_000;
export const workspaceMaxFiles = 200;
const defaultFile = '파이쑝.py';

function record(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function validName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256
    && !/[<>:"/\\|?*\x00-\x1f]/.test(value);
}

export function isWorkspaceFile(name) {
  return validName(name) && (name === 'input.txt' || name === 'style.css' || isCodeFile(name));
}

const defaultNames = Object.keys(createInitialFiles()).filter(isWorkspaceFile);

// Layout changes must not create a code file in a full legacy workspace.
export function firstWorkspaceFile(files) {
  if (Object.hasOwn(files, defaultFile)) return defaultFile;
  const names = Object.keys(files);
  return names.find(isCodeFile) ?? names.find(isWorkspaceFile) ?? 'README.md';
}

function workspaceNames(snapshot) {
  const names = new Set(Object.keys(snapshot.files));
  for (const solution of Object.values(snapshot.solutions ?? {})) {
    for (const name of Object.keys(solution.files)) names.add(name);
  }
  return names;
}

// New workspaces must fit after hydration. Older rows may already occupy
// all slots without the defaults. Allow edits to their existing files only.
export function fitsWorkspaceFiles(snapshot, existing = null) {
  const names = workspaceNames(snapshot);
  if (new Set([...names, ...defaultNames]).size <= workspaceMaxFiles) return true;
  if (!existing) return false;
  const previous = workspaceNames(existing);
  return [...names].every(name => previous.has(name));
}

function normalizeProblem(problem) {
  if (!record(problem) || !['string', 'number'].includes(typeof problem.problemId) || !/^\d{1,9}$/.test(String(problem.problemId))
    || typeof problem.title !== 'string' || !validName(problem.filename) || !problem.filename.endsWith('.html')
    || typeof problem.previewHtml !== 'string') return null;
  const text = key => typeof problem[key] === 'string' ? problem[key] : '';
  const samples = key => Array.isArray(problem[key]) && problem[key].every(item => typeof item === 'string') ? problem[key] : [];
  return {
    problemId: String(problem.problemId), title: problem.title, filename: problem.filename, previewHtml: problem.previewHtml,
    ...(Array.isArray(problem.tags) && { tags: samples('tags').slice(0, 15) }),
    tier: text('tier'), problemText: text('problemText'), inputText: text('inputText'), outputText: text('outputText'),
    sampleInputs: samples('sampleInputs'), sampleOutputs: samples('sampleOutputs'),
    ...(record(problem.statistics) && {
      statistics: Object.fromEntries(['timeLimit', 'memoryLimit'].filter(key => typeof problem.statistics[key] === 'string')
        .map(key => [key, problem.statistics[key].slice(0, 120)])),
    }),
  };
}

function normalizeFiles(value) {
  if (!record(value)) return null;
  // Old writers could include generated HTML. The problem has its own record.
  const entries = Object.entries(value).filter(([name]) => !(validName(name) && name.endsWith('.html')));
  if (entries.length > workspaceMaxFiles) return null;
  if (entries.some(([name, content]) => !isWorkspaceFile(name) || typeof content !== 'string')) return null;
  return Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

function savedTarget(files, name) {
  return typeof name === 'string' && Object.hasOwn(files, name) && isCodeFile(name) ? { lastCodeFile: name } : {};
}

// The active solution lives in files. Only inactive problems need a separate copy.
export function switchSolution(snapshot, problemId) {
  const solutions = { ...snapshot.solutions };
  const previous = snapshot.problem;
  const restored = solutions[problemId]?.files;
  if (restored && Object.keys({ ...snapshot.files, ...restored }).length > workspaceMaxFiles) {
    throw new Error(`현재 파일과 보관한 풀이를 합치면 ${workspaceMaxFiles}개를 초과해요. 현재 작업을 JSON으로 내려받아 주세요.`);
  }
  if (previous && previous.problemId !== problemId) {
    const files = Object.fromEntries(Object.entries(snapshot.files).filter(([name]) => name !== 'style.css'));
    solutions[previous.problemId] = { title: previous.title, files, ...savedInput(snapshot), ...savedTarget(files, snapshot.lastCodeFile) };
  }
  delete solutions[problemId];
  return { solutions, restored };
}

export function normalizeWorkspace(value) {
  const files = normalizeFiles(value?.files);
  if (!files) return null;
  const problem = normalizeProblem(value.problem);
  if (problem && typeof value.files[problem.filename] === 'string') problem.previewHtml = value.files[problem.filename];
  if (value.problem != null && !problem) return null;
  const testCases = normalizeTestCases(value.testCases === undefined ? {} : value.testCases);
  if (!testCases) return null;
  const solutions = {};
  if (value.solutions !== undefined) {
    if (!record(value.solutions)) return null;
    for (const [id, solution] of Object.entries(value.solutions)) {
      const archived = normalizeFiles(solution?.files);
      if (!/^\d{1,9}$/.test(id) || id === problem?.problemId || typeof solution?.title !== 'string'
        || !archived || Object.hasOwn(archived, 'style.css')) return null;
      solutions[id] = { title: solution.title, files: archived, ...savedInput(solution), ...savedTarget(archived, solution.lastCodeFile) };
    }
  }
  const includeDefaults = fitsWorkspaceFiles({ files, solutions });
  const firstFile = includeDefaults ? defaultFile : firstWorkspaceFile(files);
  const available = new Set([...Object.keys(files), ...(includeDefaults ? defaultNames : []), 'README.md',
    '옜다힌트.ai', '옜다추천.ai', problem?.filename || 'problem.html']);
  const tabName = name => name === '옜다정답.ai' ? '옜다힌트.ai' : name;
  const requested = tabName(value.currentFile);
  const normalizeTabs = tabs => Array.isArray(tabs)
    ? [...new Set(tabs.map(tabName).filter(name => available.has(name)))] : [];
  const groups = (Array.isArray(value.groups) ? value.groups.slice(0, 2) : []).map((group, index) => {
    const tabs = normalizeTabs(group?.tabs);
    const active = tabName(group?.activeTab);
    const current = tabs.includes(active) ? active : tabs[0];
    return { id: index, tabs, activeTab: current ?? null, width: '100%' };
  });
  const openTabs = normalizeTabs(value.openTabs);
  if (!groups.length) {
    const tabs = [...openTabs];
    if (available.has(requested) && !tabs.includes(requested)) tabs.push(requested);
    if (!tabs.length) tabs.push(firstFile);
    groups.push({ id: 0, tabs, activeTab: tabs.includes(requested) ? requested : tabs[0], width: '100%' });
  } else if (groups.every(group => !group.tabs.length)) {
    groups[0].tabs = openTabs.length ? [...openTabs] : [firstFile];
    groups[0].activeTab = groups[0].tabs.includes(requested) ? requested : groups[0].tabs[0];
  }
  let activeGroupId = groups[value.activeGroupId]?.id ?? 0;
  const unique = uniqueEditorTabs(groups, activeGroupId).filter(group => group.tabs.length);
  if (unique.length === 2) {
    const requestedWidth = typeof value.groups[0]?.width === 'string' ? parseFloat(value.groups[0].width) : NaN;
    const width = Number.isFinite(requestedWidth) ? Math.min(85, Math.max(15, requestedWidth)) : 50;
    unique[0].width = `${width}%`;
    unique[1].width = `${100 - width}%`;
  } else {
    unique[0].id = 0;
    activeGroupId = 0;
  }
  const currentFile = available.has(requested) ? requested : unique[activeGroupId].activeTab ?? firstFile;
  // An explicit empty archive distinguishes a deliberate clear from a legacy writer.
  return { files, problem, groups: unique, activeGroupId, currentFile, openTabs,
    solutions, testCases, ...savedInput(value), ...savedTarget(files, value.lastCodeFile) };
}

export async function readWorkspaceBackup(file, memberId) {
  // Formatted JSON may be larger than its normalized request. Guest exports
  // have no cloud request limit and must remain readable after a quota error.
  if (memberId != null && file.size > workspaceMaxBytes * 2) return { error: '작업 파일이 너무 커요.' };
  return parseWorkspaceBackup(await file.text(), memberId);
}

export function parseWorkspaceBackup(text, memberId) {
  const invalid = { error: 'KS Code Editor에서 내려받은 작업공간 JSON 파일을 선택해 주세요.' };
  let snapshot;
  try {
    snapshot = normalizeWorkspace(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    return invalid;
  }
  if (!snapshot) return invalid;
  if (!fitsCloudWorkspace(snapshot, memberId)) {
    return { error: '파일이 클라우드 작업공간의 저장 용량을 초과해요.' };
  }
  return { snapshot };
}

export function fitsCloudWorkspace(snapshot, memberId, restoreProof) {
  if (memberId == null) return true;
  const payload = JSON.stringify({ memberId, revision: 2147483646, snapshot, restoreProof });
  return new TextEncoder().encode(payload).byteLength <= workspaceMaxBytes;
}

// Keep the editable data available for emergency export even if the snapshot
// cannot be normalized. UI-only files stay private.
export function workspaceBackup({ files, inputState, problem, solutions, testCases, groups, activeGroupId, currentFile, openTabs, lastCodeFile }) {
  const keepTab = name => typeof name === 'string' && (!name.endsWith('.html') || name === (problem?.filename ?? 'problem.html'));
  return {
    files: Object.fromEntries(Object.entries(files).filter(([name]) => isWorkspaceFile(name))),
    solutions,
    ...savedInput({ inputState }),
    testCases,
    problem: problem ? { ...problem, previewHtml: files[problem.filename] ?? problem.previewHtml } : null,
    currentFile: keepTab(currentFile) ? currentFile : null,
    ...savedTarget(files, lastCodeFile),
    openTabs: openTabs.filter(keepTab),
    groups: groups.map(group => ({ ...group, tabs: group.tabs.filter(keepTab), activeTab: keepTab(group.activeTab) ? group.activeTab : null })),
    activeGroupId: groups.findIndex(group => group.id === activeGroupId),
  };
}

export function captureWorkspace(workspace) {
  return normalizeWorkspace(workspaceBackup(workspace));
}
