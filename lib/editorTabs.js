export const adminTabId = '/admin.html';
export const adminTabLabel = 'admin.html';

export function uniqueEditorTabs(groups, preferredId) {
  const owners = new Map();
  const preferred = groups.find(group => group.id === preferredId);
  for (const filename of preferred?.tabs ?? []) owners.set(filename, preferredId);

  return groups.map(group => {
    const tabs = [...new Set(group.tabs)].filter(filename => {
      if (!owners.has(filename)) owners.set(filename, group.id);
      return owners.get(filename) === group.id;
    });
    const activeTab = tabs.includes(group.activeTab) ? group.activeTab : tabs[0] ?? null;
    return tabs.length === group.tabs.length && activeTab === group.activeTab ? group : { ...group, tabs, activeTab };
  });
}

function findOpenGroup(groups, filename, preferredId) {
  const matches = groups.filter(group => group.tabs.includes(filename));
  return matches.find(group => group.id === preferredId) ?? matches[0];
}

export function openEditorTab(layout, filename, preferredId = layout.activeGroupId) {
  const group = findOpenGroup(layout.groups, filename, preferredId)
    ?? layout.groups.find(group => group.id === preferredId)
    ?? layout.groups.find(group => group.id === layout.activeGroupId)
    ?? layout.groups[0];
  if (!group) return layout;

  return {
    activeGroupId: group.id,
    groups: layout.groups.map(entry => entry.id === group.id ? {
      ...entry, activeTab: filename, tabs: entry.tabs.includes(filename) ? entry.tabs : [...entry.tabs, filename],
    } : entry),
  };
}

export function closeEditorTab(layout, filename, groupId, fallback) {
  const groups = layout.groups.flatMap(group => {
    if (group.id !== groupId) return [group];
    const tabs = group.tabs.filter(tab => tab !== filename);
    if (!tabs.length) return [];
    const previousIndex = Math.max(0, group.tabs.indexOf(filename) - 1);
    const activeTab = group.activeTab === filename ? tabs[previousIndex] ?? tabs[0] : group.activeTab;
    return [{ ...group, tabs, activeTab }];
  });
  if (!groups.some(group => group.tabs.length)) return {
    groups: [{ id: 0, tabs: [fallback], activeTab: fallback, width: '100%' }],
    activeGroupId: 0,
  };
  return {
    groups: groups.length === 1 ? [{ ...groups[0], width: '100%' }] : groups,
    activeGroupId: groups.find(group => group.id === layout.activeGroupId)?.id ?? groups[0].id,
  };
}

export function replaceEditorTab(layout, filename, aliases, open, preferredId = layout.activeGroupId) {
  const openGroup = [filename, ...aliases].map(name => findOpenGroup(layout.groups, name, preferredId)).find(Boolean);
  const rename = tab => aliases.has(tab) ? filename : tab;
  const groups = uniqueEditorTabs(layout.groups.map(group => ({
    ...group, tabs: group.tabs.map(rename), activeTab: rename(group.activeTab),
  })), openGroup?.id ?? layout.activeGroupId);
  const replaced = { ...layout, groups };
  return open ? openEditorTab(replaced, filename, openGroup?.id ?? preferredId) : replaced;
}

function insertTabAtIndex(tabs, filename, insertIndex) {
  const newTabs = tabs.filter(tab => tab !== filename);
  const currentIndex = tabs.indexOf(filename);
  const offset = currentIndex >= 0 && insertIndex > currentIndex ? 1 : 0;
  const position = Number.isInteger(insertIndex) && insertIndex >= 0 ? insertIndex - offset : newTabs.length;
  newTabs.splice(position, 0, filename);
  return newTabs;
}

export function moveEditorTab(layout, filename, targetGroupId, insertIndex) {
  if (!layout.groups.some(group => group.id === targetGroupId)) return layout;
  const groups = layout.groups.flatMap(group => {
    if (group.id === targetGroupId) {
      const tabs = insertTabAtIndex(group.tabs, filename, insertIndex);
      return [{ ...group, tabs, activeTab: filename }];
    }
    if (!group.tabs.includes(filename)) return [group];
    const tabs = group.tabs.filter(tab => tab !== filename);
    const activeTab = group.activeTab === filename ? tabs[0] : group.activeTab;
    return tabs.length ? [{ ...group, tabs, activeTab }] : [];
  });
  return {
    groups: groups.length === 1 ? [{ ...groups[0], width: '100%' }] : groups,
    activeGroupId: targetGroupId,
  };
}

export function reorderEditorTab(layout, filename, groupId, insertIndex) {
  return {
    ...layout,
    groups: layout.groups.map(group => group.id === groupId && group.tabs.includes(filename)
      ? { ...group, tabs: insertTabAtIndex(group.tabs, filename, insertIndex) }
      : group),
  };
}

export function splitEditorGroup(layout, { filename, type }) {
  const [group] = layout.groups;
  if (!group || layout.groups.length >= 2) return layout;
  if (type !== 'tab' && group.tabs.includes(filename)) return openEditorTab(layout, filename);
  const tabs = group.tabs.filter(tab => tab !== filename);
  const activeTab = tabs.includes(group.activeTab) ? group.activeTab : tabs[0];
  const newGroup = { id: group.id + 1, tabs: [filename], activeTab: filename, width: tabs.length ? '50%' : '100%' };
  return { groups: tabs.length ? [{ ...group, tabs, activeTab, width: '50%' }, newGroup] : [newGroup], activeGroupId: newGroup.id };
}
