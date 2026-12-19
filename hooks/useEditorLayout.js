"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { codeLayout } from "../lib/workspaceInput.js";
import { uniqueEditorTabs } from "../lib/editorTabs.js";
import { loadActiveGroupId, loadCurrentFile, loadEditorGroups, loadOpenTabs, loadProblemInfo, loadProblemNumber } from "../lib/storage.js";
import { firstWorkspaceFile } from "../lib/workspaceSnapshot.js";

function initialLayout(groups, preferred, fallback, tabs) {
  if (!groups?.length) {
    const opened = Array.isArray(tabs) && tabs.length ? [...new Set(tabs)] : [fallback];
    const activeTab = opened.includes(fallback) ? fallback : opened[0];
    return { groups: [{ id: 0, tabs: opened, activeTab, width: "100%" }], activeGroupId: 0 };
  }
  const activeGroupId = groups.find(group => group.id === preferred)?.id ?? groups[0].id;
  return { groups: uniqueEditorTabs(groups, activeGroupId), activeGroupId };
}

export function useEditorLayout(initial, guest, files, isInitialized) {
  const [layout, setEditorLayout] = useState(() => codeLayout(initialLayout(
    initial?.groups, initial?.activeGroupId, initial?.currentFile ?? "파이쑝.py", initial?.openTabs,
  ), initial?.lastCodeFile));
  const restored = useRef(false);
  useEffect(() => {
    if (!isInitialized || restored.current || initial) return;
    restored.current = true;
    const fallback = firstWorkspaceFile(files);
    const current = guest && loadCurrentFile();
    const cached = guest && loadProblemInfo();
    const preview = cached && String(cached.problemId) === loadProblemNumber() ? cached.filename : null;
    const available = name => typeof name === "string" && (Object.hasOwn(files, name) || name === preview);
    const savedGroups = guest && loadEditorGroups();
    const savedTabs = guest && loadOpenTabs();
    const groups = (Array.isArray(savedGroups) ? savedGroups : []).map(group => ({
      ...group, tabs: Array.isArray(group?.tabs) ? group.tabs.filter(available) : [],
    })).filter(group => group.tabs.length);
    if (groups.length === 1) groups[0].width = "100%";
    // 구 버전은 그룹 없이 현재 파일과 열린 탭만 저장했습니다.
    setEditorLayout(codeLayout(initialLayout(groups, guest && loadActiveGroupId(),
      available(current) ? current : fallback, Array.isArray(savedTabs) && savedTabs.filter(available))));
  }, [files, guest, initial, isInitialized]);

  const isResizingRef = useRef(false);
  const previousTerminalHeightRef = useRef(null);

  const [isTerminalCollapsed, setIsTerminalCollapsed] = useState(false);

  const handleTerminalCollapse = useCallback((collapsed) => {
    setIsTerminalCollapsed(collapsed);
    const terminal = document.getElementById("terminal-container");
    if (!terminal) return;

    if (collapsed) {
      // 닫힐 때: 현재 높이를 저장하고 헤더 높이로 설정
      const currentHeight = parseInt(terminal.style.getPropertyValue("--terminal-height"), 10) || 300;
      previousTerminalHeightRef.current = currentHeight;
      terminal.style.setProperty("--terminal-height", "auto");
    } else {
      // 열릴 때: 저장된 높이로 복원 (없으면 300px)
      const restoredHeight = previousTerminalHeightRef.current || 300;
      terminal.style.setProperty("--terminal-height", restoredHeight + "px");
    }
  }, []);

  // 터미널 리사이즈
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizingRef.current || isTerminalCollapsed) return;
      const container = document.getElementById("editor-container");
      if (!container) return;
      const containerHeight = container.clientHeight;
      const mouseY = e.clientY;
      const containerTop = container.getBoundingClientRect().top;
      const newTerminalHeight = containerHeight - (mouseY - containerTop);
      const terminal = document.getElementById("terminal-container");
      if (
        terminal &&
        newTerminalHeight > 100 &&
        newTerminalHeight < containerHeight - 100
      ) {
        terminal.style.setProperty("--terminal-height", newTerminalHeight + "px");
      }
    };

    const handleMouseUp = () => {
      if (isResizingRef.current) {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        isResizingRef.current = false;
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      handleMouseUp();
    };
  }, [isTerminalCollapsed]);

  const handleResizeStart = () => {
    // 닫혀있을 때는 리사이즈 비활성화
    if (isTerminalCollapsed) return;

    isResizingRef.current = true;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const handleGroupResize = useCallback(
    (leftGroupId, rightGroupId, leftPercent, rightPercent) => {
      setEditorLayout(layout => ({
        ...layout,
        groups: layout.groups.map((group) => {
          if (group.id === leftGroupId) {
            return { ...group, width: `${leftPercent}%` };
          } else if (group.id === rightGroupId) {
            return { ...group, width: `${rightPercent}%` };
          }
          return group;
        }),
      }));
    },
    []
  );

  return {
    layout, setEditorLayout, handleGroupResize, isTerminalCollapsed, handleTerminalCollapse, handleResizeStart,
  };
}
