import { fileOrder, skeletonCodes } from '../constants/skeletonCode.js';
import { closeEditorTab, openEditorTab, replaceEditorTab } from './editorTabs.js';
import { getLanguageFromFile, isCodeFile } from './fileManager.js';
import { firstWorkspaceFile, fitsWorkspaceFiles, isWorkspaceFile, workspaceMaxFiles } from './workspaceSnapshot.js';

const nameKey = name => name.normalize('NFC').toLowerCase();
const reserved = new Set([...Object.keys(skeletonCodes), 'admin.html'].map(nameKey));
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])\s*(?:\.|$)/i;

export function fileNameError(files, name, source) {
  if (!name.trim()) return '파일 이름을 입력해 주세요.';
  if (name !== name.trim() || name.startsWith('.') || name.endsWith('.') || !name.includes('.')
      || /[<>:"/\\|?*\p{Cc}\p{Cf}\p{Cs}]/u.test(name)) {
    return '경로와 특수문자 없이 이름과 확장자를 입력해 주세요.';
  }
  if (name.length > 256) return '파일 이름은 256자까지 입력할 수 있어요.';
  const key = nameKey(name);
  if (reserved.has(key) || device.test(name) || /\.(html|ai)$/i.test(name)) return '예약된 파일 이름이에요.';
  if (!isCodeFile(name) || !isWorkspaceFile(name)) return '저장할 수 있는 코드 파일 확장자를 사용해 주세요.';
  if (Object.keys(files).some(other => other !== source && nameKey(other) === key)) {
    return '같은 이름의 파일이 있어요. 대소문자도 확인해 주세요.';
  }
  return '';
}

export function fileTemplates(name, templates) {
  const language = getLanguageFromFile(name);
  const sample = fileOrder.find(file => isCodeFile(file) && getLanguageFromFile(file) === language);
  const options = [{ name: '빈 파일', body: '' }];
  if (sample) options.push({ name: '기본 예제', body: skeletonCodes[sample] });
  return options.concat(templates.filter(item => item.language === language));
}

// Keep the UI files in memory, but only count names that will survive a save.
export function changeWorkspaceFile({ files, layout, solutions }, { action, source, name, body = '' }) {
  const creating = action === 'create';
  const deleting = action === 'delete';
  if (!creating && !deleting && action !== 'rename') return { error: '지원하지 않는 파일 작업이에요.' };
  if (!creating && (!isCodeFile(source) || !Object.hasOwn(files, source))) {
    return { error: '변경할 코드 파일을 찾을 수 없어요.' };
  }
  if (!deleting) {
    const error = fileNameError(files, name, creating ? undefined : source);
    if (error) return { error };
  }
  const next = { ...files };
  if (!creating) {
    delete next[source];
    if (Object.hasOwn(skeletonCodes, source)) next[source] = skeletonCodes[source];
  }
  if (!deleting) next[name] = creating ? body : files[source];
  const stored = Object.fromEntries(Object.entries(next).filter(([key]) => isWorkspaceFile(key)));
  if (!deleting && !fitsWorkspaceFiles({ files: stored, solutions })) {
    return { error: '기본 파일과 보관한 풀이를 포함해 파일 이름을 최대 ' + workspaceMaxFiles + '개까지 저장할 수 있어요.' };
  }
  if (creating) return { files: next, layout: openEditorTab(layout, name) };
  if (!deleting) return { files: next, layout: replaceEditorTab(layout, name, new Set([source]), false) };
  const owner = layout.groups.find(group => group.tabs.includes(source));
  return {
    files: next,
    layout: owner ? closeEditorTab(layout, source, owner.id, firstWorkspaceFile(next)) : layout,
  };
}

// Restoring an archived problem must not merge in files deleted from that problem.
export function restoreSolutionFiles(previous, restored) {
  const next = { ...previous };
  for (const name of Object.keys(previous)) {
    if (isCodeFile(name) && !Object.hasOwn(restored, name)) {
      if (Object.hasOwn(skeletonCodes, name)) next[name] = skeletonCodes[name];
      else delete next[name];
    }
  }
  return { ...next, ...restored };
}

export function reconcileSolutionTabs(layout, files) {
  let next = layout;
  for (const group of layout.groups) {
    for (const name of group.tabs) {
      if (isCodeFile(name) && !Object.hasOwn(files, name)) {
        next = closeEditorTab(next, name, group.id, firstWorkspaceFile(files));
      }
    }
  }
  return next;
}
