"use client";

import { useMemo, useState } from "react";
import { skeletonCodes } from "../constants/skeletonCode.js";
import { firstWorkspaceFile } from "../lib/workspaceSnapshot.js";
import {
  adminTabId, closeEditorTab, moveEditorTab, openEditorTab, reorderEditorTab, replaceEditorTab, splitEditorGroup,
} from "../lib/editorTabs.js";

export function useEditorTabs({ layout, setEditorLayout }, files, setFiles, canAdmin, onOpenAdmin) {
  const { groups: editorGroups, activeGroupId } = layout;
  const [adminTab, setAdminTab] = useState(null);
  const activeGroup = editorGroups.find(group => group.id === activeGroupId) ?? editorGroups[0];
  const activeFile = activeGroup?.activeTab ?? firstWorkspaceFile(files);
  // 기존 스냅샷 필드는 그룹에서 계산합니다. 관리자 탭은 저장하지 않습니다.
  const openTabs = useMemo(() => editorGroups.flatMap(group => group.tabs), [editorGroups]);
  const adminGroupId = canAdmin && adminTab
    ? editorGroups.find(group => group.id === adminTab.groupId)?.id ?? activeGroup?.id
    : undefined;
  const adminActive = adminGroupId !== undefined && adminTab?.active === true;

  function handleOpenAdmin() {
    if (!canAdmin) return;
    setAdminTab(tab => ({ groupId: tab?.groupId ?? activeGroupId, active: true }));
    onOpenAdmin();
  }

  function leaveAdminTab() {
    setAdminTab(tab => tab?.active ? { ...tab, active: false } : tab);
  }

  const handleOpenFile = (filename, groupId) => {
    if (filename === adminTabId) return handleOpenAdmin();
    leaveAdminTab();
    if (!Object.hasOwn(files, filename)) return;
    setEditorLayout(layout => openEditorTab(layout, filename, groupId));
  };

  const handleCloseTab = (filename, e, groupId) => {
    e.stopPropagation();
    if (filename === adminTabId) {
      setAdminTab(null);
      return;
    }

    const fallback = firstWorkspaceFile(files);
    setEditorLayout(current => closeEditorTab(current, filename, groupId, fallback));
  };

  function handleTabDrop(item, targetGroupId, insertIndex) {
    if (!Object.hasOwn(files, item.filename) || item.groupId === targetGroupId) return;
    leaveAdminTab();
    setEditorLayout(current => moveEditorTab(current, item.filename, targetGroupId, insertIndex));
  }

  function handleTabReorder(filename, groupId, newIndex) {
    setEditorLayout(current => reorderEditorTab(current, filename, groupId, newIndex));
  }

  function handleFileDrop(filename, groupId, insertIndex) {
    if (!Object.hasOwn(files, filename)) return;
    leaveAdminTab();
    setEditorLayout(current => {
      const opened = openEditorTab(current, filename, groupId);
      return opened.activeGroupId === groupId ? reorderEditorTab(opened, filename, groupId, insertIndex) : opened;
    });
  }

  function handleNewGroupDrop(item) {
    if (editorGroups.length >= 2 || !Object.hasOwn(files, item.filename)) return;
    leaveAdminTab();
    setEditorLayout(current => splitEditorGroup(current, item));
  }

  function handleEditorClick(filename, groupId) {
    setEditorLayout(current => current.activeGroupId === groupId ? current : { ...current, activeGroupId: groupId });
  }

  function installPreview({ filename, html, previousFilename, placeholderFilename, initialInput, open, groupId }) {
    if (open) leaveAdminTab();
    const replacedFiles = new Set([previousFilename, placeholderFilename].filter(name => name && name !== filename));
    setFiles(previous => {
      const next = { ...previous, [filename]: html };
      for (const name of replacedFiles) delete next[name];
      if (initialInput !== undefined && next["input.txt"] === skeletonCodes["input.txt"]) {
        next["input.txt"] = initialInput;
      }
      return next;
    });

    setEditorLayout(layout => replaceEditorTab(layout, filename, replacedFiles, open, groupId));
  }

  return {
    activeFile, openTabs, adminTab, adminGroupId, adminActive, leaveAdminTab, handleOpenFile,
    handleTabClick: handleOpenFile, handleCloseTab, handleTabDrop, handleTabReorder,
    handleFileDrop, handleNewGroupDrop, handleEditorClick, installPreview,
  };
}
