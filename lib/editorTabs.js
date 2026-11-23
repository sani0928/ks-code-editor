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

export function replaceEditorTab(layout, filename, aliases, open, preferredId = layout.activeGroupId) {
  const openGroup = [filename, ...aliases].map(name => findOpenGroup(layout.groups, name, preferredId)).find(Boolean);
  const rename = tab => aliases.has(tab) ? filename : tab;
  const groups = uniqueEditorTabs(layout.groups.map(group => ({
    ...group, tabs: group.tabs.map(rename), activeTab: rename(group.activeTab),
  })), openGroup?.id ?? layout.activeGroupId);
  const replaced = { ...layout, groups };
  return open ? openEditorTab(replaced, filename, openGroup?.id ?? preferredId) : replaced;
}
