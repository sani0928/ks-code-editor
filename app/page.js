"use client";

import { useState, useEffect, useLayoutEffect, useEffectEvent, useMemo, useRef, useCallback, Fragment } from "react";
import TitleBar from "../components/UI/TitleBar";
import FileExplorer from "../components/Sidebar/FileExplorer";
import EditorGroup from "../components/Editor/EditorGroup";
import NewGroupDropZone from "../components/Editor/NewGroupDropZone";
import GroupResizer from "../components/Editor/GroupResizer";
import OutputPanel from "../components/Terminal/OutputPanel";
import StatusBar from "../components/UI/StatusBar";
import WorkspaceRecovery from "../components/UI/WorkspaceRecovery";
import ProblemViewer from "../components/viewers/ProblemViewer";
import GoogleTagManager from "../components/Providers/GoogleTagManager";
import { useFiles } from "../hooks/useFiles";
import { readGuest, readWorkspaceDraft, resumeWorkspace } from "../lib/workspaceRecovery";
import { useCloudWorkspace } from "../hooks/useCloudWorkspace";
import { useDailyUsage } from "../hooks/useDailyUsage";
import { getLanguageFromFile, getProblemPreviewFilename, getProfilePreviewFilename, isCodeFile } from "../lib/fileManager";
import { applyCSSVariables, detectThemeMode } from "../lib/theme";
import { compareExample } from "../lib/exampleComparison";
import { canEvaluateRun, maxEvaluationCodeLength } from "../lib/codeEvaluation";
import { captureWorkspace, normalizeWorkspace, switchSolution } from "../lib/workspaceSnapshot";
import { adminTabId, adminTabLabel, openEditorTab, replaceEditorTab, uniqueEditorTabs } from "../lib/editorTabs";
import { disposePythonWorker, runPythonCode, runRemoteCode, runnableLanguages } from "../lib/codeRunner";
import { serviceError, stoppedExecution } from "../lib/execution";
import {
  loadProblemNumber,
  loadFiles,
  loadTheme,
  loadCurrentFile,
  loadOpenTabs,
  loadUserId,
  loadEditorGroups,
  loadActiveGroupId,
  saveTheme,
  saveThemeMode,
  saveLastKnownTheme,
  loadLastKnownTheme,
  loadProblemInfo,
  loadProfileInfo,
  loadProfilePreviewFilename,
  saveProfilePreviewFilename,
  clearLegacyProfile,
} from "../lib/storage";
import { skeletonCodes, themeTemplates } from "../constants/skeletonCode";

const profilePlaceholder = "profile.html";
const loginErrors = {
  cancelled: "solved.ac 로그인을 취소했습니다.",
  invalid: "로그인 요청이 만료되었거나 일치하지 않습니다. 다시 로그인해 주세요.",
  failed: "solved.ac 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.",
};

async function fetchWorkspaceData(endpoint, params) {
  const response = await fetch(`/api/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || "정보를 불러오지 못했습니다.");
  return data;
}

function guestWorkspace() {
  return resumeWorkspace(null, readGuest());
}

export default function Home() {
  const [boot, setBoot] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loginError, setLoginError] = useState("");
  const setAccount = useCallback(() => {
    const workspace = guestWorkspace();
    setBoot(current => ({ ...current, account: null, workspace, recommendationConnection: null }));
  }, []);
  const revokeAdminAccess = useCallback(status => {
    if (status === 401) {
      setAccount(null);
      setLoginError("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
    } else {
      setBoot(current => current?.account ? { ...current, account: { ...current.account, isAdmin: false } } : current);
      setLoginError("관리자 권한이 필요합니다.");
    }
  }, [setAccount]);

  useEffect(() => {
    const controller = new AbortController();
    const authUrl = new URL(window.location.href);
    const authResult = authUrl.searchParams.get("auth");
    const recommendationConnection = authUrl.searchParams.get("recommendation");
    async function load() {
      try {
        const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch("/api/auth/session", { signal: signal() });
        if (!response.ok) throw new Error("로그인 상태를 확인하지 못했습니다.");
        const { user, loginAvailable } = await response.json();
        let workspace;
        if (user) {
          try {
            const saved = await fetch("/api/workspace", { signal: signal() });
            const data = await saved.json();
            if (!saved.ok || data.memberId !== user.id) {
              if (saved.status < 500) return setLoadError(data.error || "계정의 작업공간을 확인해 주세요.");
              throw new Error(data.error);
            }
            const snapshot = normalizeWorkspace(data.snapshot);
            if (data.snapshot != null && !snapshot) return setLoadError("저장된 작업의 형식을 확인해 주세요.");
            workspace = resumeWorkspace(user.id, { snapshot, revision: data.revision });
          } catch (error) {
            if (controller.signal.aborted) return;
            const draft = readWorkspaceDraft(user.id);
            if (!draft) throw error;
            workspace = { ...draft, pending: true };
          }
        } else {
          workspace = guestWorkspace();
        }
        if (controller.signal.aborted) return;
        if (Object.hasOwn(loginErrors, authResult)) setLoginError(loginErrors[authResult]);
        if (authResult === "success" && !user) setLoginError("로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.");
        setBoot({ account: user, loginAvailable, workspace, recommendationConnection, trackVisit: user?.isAdmin !== true });
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message || "작업공간을 불러오지 못했습니다.");
      } finally {
        if (!controller.signal.aborted && (authResult !== null || recommendationConnection !== null)) {
          authUrl.searchParams.delete("auth");
          authUrl.searchParams.delete("recommendation");
          window.history.replaceState(null, "", authUrl);
        }
      }
    }
    load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!loadError || boot) return;
    const reload = () => window.location.reload();
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [loadError, boot]);

  const account = boot?.account;
  useEffect(() => {
    if (!account) return;
    const expiration = window.setTimeout(() => {
      setAccount(null);
      setLoginError("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
    }, Math.max(0, Date.parse(account.expiresAt) - Date.now()));
    const controller = new AbortController();
    async function verifySession() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const { user } = await response.json();
        if (!controller.signal.aborted && user?.id !== account.id) {
          setAccount(null);
          setLoginError("로그인 정보가 변경되었습니다. 다시 로그인해 주세요.");
        }
      } catch { /* Offline edits remain private to the last verified account. */ }
    }
    document.addEventListener("visibilitychange", verifySession);
    window.addEventListener("pageshow", verifySession);
    window.addEventListener("online", verifySession);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", verifySession);
      window.removeEventListener("pageshow", verifySession);
      window.removeEventListener("online", verifySession);
      window.clearTimeout(expiration);
    };
  }, [account, setAccount]);

  function importBrowserWorkspace() {
    const guest = guestWorkspace();
    if (guest.snapshot) return guest.snapshot;
    const files = loadFiles() ?? {};
    const style = loadTheme();
    if (style !== null) files["style.css"] = style;
    const cached = loadProblemInfo();
    const problem = typeof cached?.previewHtml === "string"
      ? { ...cached, filename: getProblemPreviewFilename(cached, profilePlaceholder) } : null;
    const snapshot = captureWorkspace({
      files, problem, profileFilename: loadProfilePreviewFilename() ?? profilePlaceholder,
      groups: loadEditorGroups() ?? [], activeGroupId: loadActiveGroupId(),
      currentFile: loadCurrentFile(), openTabs: loadOpenTabs() ?? [],
    });
    return snapshot;
  }

  function openWorkspace(workspace) {
    const memberId = account?.id;
    setBoot(current => current?.account?.id === memberId ? {
      ...current, workspace, workspaceVersion: (current.workspaceVersion ?? 0) + 1,
    } : current);
  }

  if (!boot && !loadError) return (
    <main className="workspace-loading">
      <div role="status">
        <span className="workspace-loading-spinner" aria-hidden="true" />
        <p>작업공간을 불러오는 중…</p>
      </div>
    </main>
  );

  if (!boot) return (
    <main className="workspace-notices" role="alert">
      <p>{loadError}</p>
      <button type="button" onClick={() => window.location.reload()}>다시 시도</button>{" "}
      <button type="button" onClick={() => setBoot({ account: null, loginAvailable: false, workspace: guestWorkspace() })}>브라우저 작업 열기</button>
    </main>
  );

  return <>
    {boot.trackVisit && <GoogleTagManager />}
    <Workspace key={`${account ? "member:" + account.id : "guest"}:${boot.workspaceVersion ?? 0}`} account={account} setAccount={setAccount}
      loginAvailable={boot.loginAvailable} loginError={loginError} setLoginError={setLoginError}
      initialWorkspace={boot.workspace} onImportBrowser={importBrowserWorkspace} onOpen={openWorkspace}
      recommendationConnection={boot.recommendationConnection} onAdminAccessDenied={revokeAdminAccess} />
  </>;
}

function Workspace({ account, setAccount, loginAvailable, loginError, setLoginError, initialWorkspace, onImportBrowser,
  onOpen, recommendationConnection, onAdminAccessDenied }) {
  const initial = initialWorkspace?.snapshot;
  const {
    files,
    currentFile,
    openTabs,
    setFiles,
    setCurrentFile,
    setOpenTabs,
    updateFile,
    openFile,
    isInitialized,
  } = useFiles(initial ?? (account ? null : undefined));

  const [execution, setExecution] = useState(null);
  const [activeRun, setActiveRun] = useState(null);
  const runPhase = activeRun?.phase;
  const runController = useRef(null);
  const [codeRevisions, setCodeRevisions] = useState(() => new Map());
  const [cursorPosition, setCursorPosition] = useState("Ln 1, Col 1");
  const [problemNumber, setProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [currentProblemNumber, setCurrentProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [problemInfo, setProblemInfo] = useState(initial?.problem ?? null);
  const [solutions, setSolutions] = useState(initial?.solutions ?? {});
  const [profileInfo, setProfileInfo] = useState(null);
  const previewNames = useRef({ profile: profilePlaceholder, problem: "problem.html" });
  const profileFilename = profileInfo?.filename ?? profilePlaceholder;
  const [problemLoadError, setProblemLoadError] = useState("");
  const [recommendationSuggestion, setRecommendationSuggestion] = useState(null);
  const [profileLoadError, setProfileLoadError] = useState("");
  const restoredWorkspace = useRef(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [copyNotice, setCopyNotice] = useState(null);
  const [mobileView, setMobileView] = useState("code");
  const [adminTab, setAdminTab] = useState(null);
  const canAdmin = account?.isAdmin === true;
  const [exampleHint, setExampleHint] = useState(null);
  const [lastCodeFile, setLastCodeFile] = useState(() => {
    const group = initial?.groups?.find(group => group.id === initial.activeGroupId);
    return group?.tabs.findLast(file => runnableLanguages.includes(getLanguageFromFile(file))) ?? "파이쑝.py";
  });
  const [isLoadingProblem, setIsLoadingProblem] = useState(false);
  const [problemHtmlViewMode, setProblemHtmlViewMode] = useState(true);
  const [profileHtmlViewMode, setProfileHtmlViewMode] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const profileRequest = useRef(null);
  const restoredProfileAccount = useRef(undefined);
  const chatAvailable = Boolean(account && profileInfo?.tierNumber != null);
  const dailyUsage = useDailyUsage(account?.id);
  const [isMobile, setIsMobile] = useState(false);
  const styleCss = files['style.css'];
  const themeMode = styleCss ? detectThemeMode(styleCss) : 'dark';

  const editorRefs = useRef({});
  const isResizingRef = useRef(false);
  const previousTerminalHeightRef = useRef(null);

  // 터미널 접기 상태 관리
  const [isTerminalCollapsed, setIsTerminalCollapsed] = useState(false);

  // 에디터 그룹 관리
  const [{ groups: editorGroups, activeGroupId }, setEditorLayout] = useState(() => {
    const activeId = initial?.activeGroupId ?? 0;
    const groups = initial?.groups ?? [{ id: 0, tabs: ["파이쑝.py"], activeTab: "파이쑝.py", width: "100%" }];
    return { groups: uniqueEditorTabs(groups, activeId), activeGroupId: activeId };
  });
  const snapshot = useMemo(() => workspaceReady ? captureWorkspace({
    files, solutions, problem: problemInfo, profileFilename, groups: editorGroups, activeGroupId, currentFile, openTabs,
  }) : null, [solutions, workspaceReady, files, problemInfo, profileFilename, editorGroups, activeGroupId, currentFile, openTabs]);
  const latestSnapshot = useRef(null);
  useLayoutEffect(() => { latestSnapshot.current = snapshot; }, [snapshot]);
  const onExpired = useCallback(() => {
    setAccount(null);
    setLoginError("로그인 정보가 변경되었습니다. 같은 계정으로 다시 로그인하면 초안을 이어갈 수 있어요.");
  }, [setAccount, setLoginError]);
  const storage = useCloudWorkspace(account?.id, initialWorkspace, snapshot, workspaceReady, onExpired, onOpen);

  // 모바일 화면 감지 (768px 이하)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    // 초기 체크
    checkMobile();
    
    // 화면 크기 변경 시 체크
    window.addEventListener("resize", checkMobile);

    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // 클라이언트에서만 localStorage에서 값 로드
  useEffect(() => {
    if (!initial && !account && typeof window !== "undefined") {
      const savedProblemNumber = loadProblemNumber();
      if (savedProblemNumber) {
        // 서버와 동일한 초기 화면을 그린 뒤 브라우저 저장소를 복원합니다.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setProblemNumber(savedProblemNumber);
        setCurrentProblemNumber(savedProblemNumber);
        const savedProblem = loadProblemInfo();
        if (String(savedProblem?.problemId) === savedProblemNumber) {
          setProblemInfo(savedProblem);
        }
      }

      const savedEditorGroups = loadEditorGroups();
      if (savedEditorGroups && savedEditorGroups.length > 0) {
        const savedActiveGroupId = loadActiveGroupId();
        const activeId = savedEditorGroups.find(group => group.id === savedActiveGroupId)?.id ?? savedEditorGroups[0].id;
        setEditorLayout({ groups: uniqueEditorTabs(savedEditorGroups, activeId), activeGroupId: activeId });
      }
    }
  }, [account, initial]);
  useEffect(() => () => profileRequest.current?.abort(), []);

  // 파일 다운로드 함수
  const handleDownloadFile = useCallback((filename, content) => {
    if (!filename || content === undefined || content === null) {
      return;
    }

    try {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("파일 다운로드 오류:", error);
    }
  }, []);

  const downloadWorkspace = (copy = snapshot, name = "초안") =>
    handleDownloadFile(`작업공간-${name}.json`, JSON.stringify(copy));

  useEffect(() => () => {
    runController.current?.abort();
    disposePythonWorker();
  }, []);

  useEffect(() => {
    if (!copyNotice?.copied) return;
    const timeout = window.setTimeout(() => {
      setCopyNotice(current => current === copyNotice ? null : current);
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [copyNotice]);


  useEffect(() => {
    if (!styleCss) return;
    applyCSSVariables(styleCss);
    if (!account) {
      saveTheme(styleCss);
      saveThemeMode(themeMode);
    }
    if (themeMode !== 'custom') saveLastKnownTheme(themeMode);
  }, [account, styleCss, themeMode]);

  const problemHtml = problemInfo ? files[problemInfo.filename] ?? problemInfo.previewHtml : null;

  // 키보드 단축키
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (canAdmin && adminTab?.active) return;
      const isMonacoFocused =
        document.activeElement &&
        (document.activeElement.closest(".monaco-editor") ||
          document.activeElement.closest(".monaco-textarea") ||
          document.activeElement.classList.contains("monaco-inputbox"));

      if (isMonacoFocused) {
        // Ctrl+Z (undo), Ctrl+Shift+Z (redo), Ctrl+Y (redo)는 Monaco Editor가 처리
        if (
          e.ctrlKey &&
          (e.key === "z" || e.key === "Z" || e.key === "y" || e.key === "Y")
        ) {
          return;
        }
        // Ctrl+Shift+Z (redo) 명시적으로 허용
        if (e.ctrlKey && e.shiftKey && (e.key === "z" || e.key === "Z")) {
          return;
        }

        if (e.ctrlKey && e.key === "s") {
          e.preventDefault();
          const activeGroup = editorGroups.find((g) => g.id === activeGroupId);
          if (activeGroup && activeGroup.activeTab) {
            const filename = activeGroup.activeTab;
            const editorKey = `${activeGroupId}-${filename}`;
            const activeEditor = editorRefs.current[editorKey] || editorRefs.current[activeGroupId];
            if (activeEditor) {
              const content = activeEditor.getValue();
              updateFile(filename, content);

              // 코드 파일인 경우 다운로드
              if (isCodeFile(filename)) {
                handleDownloadFile(filename, content);
              }
            }
          }
          return;
        }

        return;
      }

      if (e.ctrlKey && e.key === "s") {
        e.preventDefault();
        const activeGroup = editorGroups.find((g) => g.id === activeGroupId);
        if (activeGroup && activeGroup.activeTab) {
          const filename = activeGroup.activeTab;
          const editorKey = `${activeGroupId}-${filename}`;
          const activeEditor = editorRefs.current[editorKey] || editorRefs.current[activeGroupId];
          if (activeEditor) {
            const content = activeEditor.getValue();
            updateFile(filename, content);

            // 코드 파일인 경우 다운로드
            if (isCodeFile(filename)) {
              handleDownloadFile(filename, content);
            }
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeGroupId, editorGroups, files, updateFile, handleDownloadFile, canAdmin, adminTab]);

  // 터미널 접기/펼치기 핸들러
  const handleTerminalCollapse = useCallback((collapsed) => {
    setIsTerminalCollapsed(collapsed);
    const terminal = document.getElementById("terminal-container");
    if (!terminal) return;

    if (collapsed) {
      // 닫힐 때: 현재 높이를 저장하고 헤더 높이(30px)로 설정
      const currentHeight = parseInt(terminal.style.height) || 300;
      previousTerminalHeightRef.current = currentHeight;
      terminal.style.height = "30px";
    } else {
      // 열릴 때: 저장된 높이로 복원 (없으면 300px)
      const restoredHeight = previousTerminalHeightRef.current || 300;
      terminal.style.height = restoredHeight + "px";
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
        terminal.style.height = newTerminalHeight + "px";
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
    };
  }, [isTerminalCollapsed]);

  function handleOpenAdmin() {
    if (!canAdmin) return;
    setAdminTab(tab => ({ groupId: tab?.groupId ?? activeGroupId, active: true }));
    setMobileView("code");
  }

  function leaveAdminTab() {
    setAdminTab(tab => tab?.active ? { ...tab, active: false } : tab);
  }

  const handleOpenFile = (filename, groupId) => {
    if (filename === adminTabId) return handleOpenAdmin();
    leaveAdminTab();
    openFile(filename);
    setEditorLayout(layout => openEditorTab(layout, filename, groupId));
  };

  function askRecommendation(text, groupId) {
    setRecommendationSuggestion({ text });
    handleOpenFile("옜다추천.ai", groupId);
    setMobileView("code");
  }

  const insertTabAtIndex = (tabs, filename, insertIndex) => {
    const newTabs = tabs.filter(tab => tab !== filename);
    const currentIndex = tabs.indexOf(filename);
    const offset = currentIndex >= 0 && insertIndex > currentIndex ? 1 : 0;
    const position = Number.isInteger(insertIndex) && insertIndex >= 0 ? insertIndex - offset : newTabs.length;
    newTabs.splice(position, 0, filename);
    return newTabs;
  };

  const handleCloseTab = (filename, e, groupId) => {
    e.stopPropagation();
    if (filename === adminTabId) {
      setAdminTab(null);
      return;
    }

    setEditorLayout(layout => {
      const groups = layout.groups.flatMap(group => {
        if (group.id !== groupId) return [group];
        const tabs = group.tabs.filter(tab => tab !== filename);
        if (!tabs.length) return [];
        const previousIndex = Math.max(0, group.tabs.indexOf(filename) - 1);
        const activeTab = group.activeTab === filename ? tabs[previousIndex] ?? tabs[0] : group.activeTab;
        return [{ ...group, tabs, activeTab }];
      });
      if (!groups.length) return {
        groups: [{ id: 0, tabs: ["파이쑝.py"], activeTab: "파이쑝.py", width: "100%" }],
        activeGroupId: 0,
      };
      return {
        groups: groups.length === 1 ? [{ ...groups[0], width: "100%" }] : groups,
        activeGroupId: groups.find(group => group.id === layout.activeGroupId)?.id ?? groups[0].id,
      };
    });

    setOpenTabs(tabs => tabs.filter(tab => tab !== filename));
    if (currentFile === filename) {
      const group = editorGroups.find(entry => entry.id === groupId);
      const index = group?.tabs.indexOf(filename) ?? -1;
      setCurrentFile(group?.tabs[index - 1] ?? group?.tabs[index + 1]
        ?? editorGroups.find(entry => entry.id !== groupId)?.activeTab ?? "파이쑝.py");
    }
  };

  const handleTabDrop = (item, targetGroupId, insertIndex = null) => {
    if (item.groupId === targetGroupId) {
      return;
    }

    leaveAdminTab();
    setCurrentFile(item.filename);
    setEditorLayout(layout => {
      if (!layout.groups.some(group => group.id === targetGroupId)) return layout;
      const groups = layout.groups.flatMap(group => {
        if (group.id === targetGroupId) {
          const tabs = insertTabAtIndex(group.tabs, item.filename, insertIndex);
          return [{ ...group, tabs, activeTab: item.filename }];
        }
        if (!group.tabs.includes(item.filename)) return [group];
        const tabs = group.tabs.filter(tab => tab !== item.filename);
        const activeTab = group.activeTab === item.filename ? tabs[0] : group.activeTab;
        return tabs.length ? [{ ...group, tabs, activeTab }] : [];
      });
      return {
        groups: groups.length === 1 ? [{ ...groups[0], width: "100%" }] : groups,
        activeGroupId: targetGroupId,
      };
    });
  };

  const handleTabReorder = (filename, groupId, newIndex) => {
    setEditorLayout(layout => ({
      ...layout,
      groups: layout.groups.map((group) => {
        if (group.id === groupId) {
          const tabs = insertTabAtIndex(group.tabs, filename, newIndex);
          return { ...group, tabs };
        }
        return group;
      }),
    }));
  };

  const handleFileDrop = (filename, targetGroupId, insertIndex = null) => {
    leaveAdminTab();
    openFile(filename);
    setEditorLayout(layout => {
      const opened = openEditorTab(layout, filename, targetGroupId);
      if (opened.activeGroupId !== targetGroupId) return opened;
      return { ...opened, groups: opened.groups.map(group => group.id === targetGroupId ? {
        ...group, tabs: insertTabAtIndex(layout.groups.find(entry => entry.id === targetGroupId).tabs, filename, insertIndex),
      } : group) };
    });
  };

  const handleNewGroupDrop = (item) => {
    if (editorGroups.length >= 2) return;
    const { filename } = item;
    leaveAdminTab();
    openFile(filename);
    setEditorLayout(layout => {
      const [group] = layout.groups;
      if (!group || layout.groups.length >= 2) return layout;
      if (item.type !== "tab" && group.tabs.includes(filename)) return openEditorTab(layout, filename);
      const tabs = group.tabs.filter(tab => tab !== filename);
      const activeTab = tabs.includes(group.activeTab) ? group.activeTab : tabs[0];
      const newGroup = { id: group.id + 1, tabs: [filename], activeTab: filename, width: tabs.length ? "50%" : "100%" };
      return { groups: tabs.length ? [{ ...group, tabs, activeTab, width: "50%" }, newGroup] : [newGroup], activeGroupId: newGroup.id };
    });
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

  const handleEditorChange = (value, filename) => {
    if (value === undefined) return;
    if (value !== files[filename] && runnableLanguages.includes(getLanguageFromFile(filename))) {
      setCodeRevisions(previous => new Map(previous).set(filename, (previous.get(filename) ?? 0) + 1));
    }
    updateFile(filename, value);
    if (filename === "style.css") applyCSSVariables(value);
  };

  const handleEditorMount = useCallback((editor, groupId, filename) => {
    const editorKey = `${groupId}-${filename}`;
    editorRefs.current[editorKey] = editor;
    // 기존 그룹별 참조도 유지 (하위 호환성)
    editorRefs.current[groupId] = editor;

    if (groupId === activeGroupId) {
      editor.focus();
    }

    if (window.monaco && files["style.css"]) {
      applyCSSVariables(files["style.css"]);
    }

    editor.onDidChangeCursorPosition((e) => {
      const position = e.position;
      const group = editorGroups.find((g) => g.id === groupId);
      if (group && group.id === activeGroupId && group.activeTab === filename) {
        setCursorPosition(`Ln ${position.lineNumber}, Col ${position.column}`);
      }
    });
  }, [activeGroupId, editorGroups, files]);

  const handleRunCode = async () => {
    if (runController.current || runUnavailableReason) return;

    const controller = new AbortController();
    const { signal } = controller;
    const run = {
      filename: runFilename, language: runLanguage, code: runCode, inputText: files["input.txt"] ?? "",
      revision: codeRevisions.get(runFilename) ?? 0,
      problemId: String(problemInfo?.problemId ?? ""),
    };
    const { filename, language, code, inputText } = run;
    runController.current = controller;
    setExecution(null);
    const environment = language === "python" ? "python" : "remote";
    setActiveRun({ environment, phase: environment === "python" ? "preparing" : "running" });
    try {
      const result = language === "python"
        ? await runPythonCode(code, inputText, { signal, onReady: () => {
          if (!signal.aborted) setActiveRun({ environment, phase: "running" });
        } })
        : await runRemoteCode(language, code, inputText, signal);
      if (!signal.aborted) {
        const comparison = result.status === "success" ? compareExample(problemInfo, inputText, result.stdout ?? "") : null;
        setExecution({ ...result, environment, run: { ...run, status: result.status },
          ...(comparison && { comparison: { ...comparison, filename, code } }) });
      }
    } catch {
      if (!signal.aborted) {
        setExecution({ ...serviceError("실행 환경을 시작하지 못했습니다."), environment });
      }
    } finally {
      if (runController.current === controller) {
        runController.current = null;
        setActiveRun(null);
      }
    }
  };

  const handleStopCode = () => {
    if (!runController.current) return;
    runController.current.abort();
    runController.current = null;
    setActiveRun(null);
    setExecution(stoppedExecution(activeRun.environment));
  };

  function installPreview({ filename, html, previousFilename, placeholderFilename, initialInput, open, groupId }) {
    if (open) leaveAdminTab();
    const replacedFiles = new Set([previousFilename, placeholderFilename].filter(name => name && name !== filename));
    const rename = name => replacedFiles.has(name) ? filename : name;
    setFiles(previous => {
      const next = { ...previous, [filename]: html };
      for (const name of replacedFiles) delete next[name];
      if (initialInput !== undefined && next["input.txt"] === skeletonCodes["input.txt"]) {
        next["input.txt"] = initialInput;
      }
      return next;
    });

    const updateTabs = (tabs, add) => {
      const mapped = tabs.map(rename);
      return [...new Set(add ? [...mapped, filename] : mapped)];
    };
    setOpenTabs(tabs => updateTabs(tabs, open));
    setEditorLayout(layout => replaceEditorTab(layout, filename, replacedFiles, open, groupId));
    setCurrentFile(file => open ? filename : rename(file));
  }

  async function loadProblem(id, open, groupId = activeGroupId) {
    setIsLoadingProblem(true);
    setProblemLoadError("");
    try {
      const { problemInfo: data, problemHtml } = await fetchWorkspaceData("crawl-problem", { problemId: id });
      const current = latestSnapshot.current;
      if (open && current && String(data.problemId) !== current.problem?.problemId) {
        const next = switchSolution(current, String(data.problemId));
        setSolutions(next.solutions);
        if (next.restored) setFiles(previous => ({ ...previous, ...next.restored }));
      }
      const filename = getProblemPreviewFilename(data, previewNames.current.profile);
      const previousFilename = previewNames.current.problem;
      previewNames.current.problem = filename;
      const record = { ...data, filename, previewHtml: problemHtml };
      installPreview({
        filename, html: problemHtml, previousFilename, open, groupId,
        placeholderFilename: files["problem.html"] === "" ? "problem.html" : undefined,
        initialInput: open && id !== currentProblemNumber && !current?.solutions?.[data.problemId] ? data.sampleInputs?.[0] : undefined,
      });
      setCurrentProblemNumber(id);
      setProblemInfo(record);
      if (open) {
        setProblemNumber(id);
        setProblemHtmlViewMode(true);
      }
      if (open && isMobile) setMobileView("problem");
    } catch (error) {
      setProblemLoadError(error.name === "TimeoutError" ? "백준 응답 시간이 초과되었습니다. 다시 시도해 주세요." : error.message);
    } finally {
      setIsLoadingProblem(false);
    }
  }

  async function loadProfile(open) {
    if (profileRequest.current) return;
    const controller = new AbortController();
    profileRequest.current = controller;
    setIsLoadingProfile(true);
    setProfileLoadError("");
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
      const response = await fetch("/api/crawl-userprofile", { signal });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        setAccount(null);
        setLoginError("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
        return;
      }
      if (!response.ok || !data.success) throw new Error(data.error || "프로필을 불러오지 못했습니다.");
      const filename = getProfilePreviewFilename(data.profileInfo.handle, previewNames.current.problem);
      const previousFilename = previewNames.current.profile;
      previewNames.current.profile = filename;
      installPreview({ filename, html: data.profileHtml, previousFilename, open });
      setProfileInfo({ ...data.profileInfo, filename });
      if (open && isMobile) setMobileView("code");
    } catch (error) {
      if (!controller.signal.aborted) {
        setProfileLoadError(error.name === "TimeoutError" ? "solved.ac 응답 시간이 초과되었습니다. 다시 시도해 주세요." : error.message);
      }
    } finally {
      if (profileRequest.current === controller) {
        profileRequest.current = null;
        setIsLoadingProfile(false);
      }
    }
  }

  const restoreWorkspace = useEffectEvent(() => {
    if (restoredWorkspace.current) return;
    restoredWorkspace.current = true;
    const cachedProblemFilename = typeof problemInfo?.previewHtml === "string"
      ? getProblemPreviewFilename(problemInfo, profilePlaceholder) : null;
    if (!account) {
      const savedUserId = loadUserId();
      const oldProfileFilename = loadProfilePreviewFilename() || loadProfileInfo()?.filename || (savedUserId && `${savedUserId}.html`);
      if (typeof oldProfileFilename === "string" && oldProfileFilename.endsWith(".html")
        && oldProfileFilename !== profilePlaceholder && oldProfileFilename !== (problemInfo?.filename || cachedProblemFilename)) {
        installPreview({ filename: profilePlaceholder, html: "", previousFilename: oldProfileFilename, open: false });
      }
      clearLegacyProfile();
    }
    if (currentProblemNumber) {
      if (cachedProblemFilename) {
        previewNames.current.problem = cachedProblemFilename;
        installPreview({
          filename: cachedProblemFilename,
          html: problemInfo.previewHtml,
          previousFilename: problemInfo.filename,
          placeholderFilename: "problem.html",
          open: false,
        });
        if (problemInfo.filename !== cachedProblemFilename) {
          const restored = { ...problemInfo, filename: cachedProblemFilename };
          setProblemInfo(restored);
        }
        if (problemInfo.filename === profilePlaceholder) {
          setFiles(previous => ({ ...previous, [profilePlaceholder]: "" }));
        }
      } else {
        // 복원 요청은 초기화 완료 후 한 번만 시작합니다.
        loadProblem(currentProblemNumber, false);
      }
    }
    if (recommendationConnection) {
      handleOpenFile("옜다추천.ai");
      setMobileView("code");
    }
    setWorkspaceReady(true);
  });

  useEffect(() => {
    // 파일과 탭의 브라우저 저장소 복원을 초기화 이후 한 번만 적용합니다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isInitialized) restoreWorkspace();
  }, [isInitialized]);

  const syncProfile = useEffectEvent(user => {
    if (user) {
      loadProfile(false);
    } else {
      profileRequest.current?.abort();
      setProfileInfo(null);
      setProfileLoadError("");
      setExampleHint(null);
      const previousFilename = previewNames.current.profile;
      previewNames.current.profile = profilePlaceholder;
      installPreview({ filename: profilePlaceholder, html: "", previousFilename, open: false });
      saveProfilePreviewFilename(null);
    }
  });

  useEffect(() => {
    if (!isInitialized || account === undefined || restoredProfileAccount.current === account) return;
    restoredProfileAccount.current = account;
    syncProfile(account);
  }, [account, isInitialized]);

  const handleLoadProblem = () => {
    const id = problemNumber.trim();
    if (id && !isLoadingProblem) return loadProblem(id, true);
  };
  const handleLoadProfile = () => {
    if (!account || isLoadingProfile) return;
    if (profileInfo?.tierNumber == null) return loadProfile(true);
    handleOpenFile(profileFilename);
    if (isMobile) setMobileView("code");
  };

  function openProblemPreview(groupId) {
    if (!problemInfo?.filename) return;
    handleOpenFile(problemInfo.filename, groupId);
    setProblemHtmlViewMode(true);
    if (isMobile) setMobileView("code");
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLoginError("");
    try {
      const response = await fetch("/api/auth/session", { method: "DELETE", signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error();
      setAccount(null);
    } catch {
      setLoginError("로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  const handleCopyCode = async () => {
    const filename = isCodeFile(activeFile) ? activeFile : lastCodeFile;
    const code = files[filename];
    if (!code?.trim()) {
      setCopyNotice({ text: "복사할 코드 파일을 열어주세요." });
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopyNotice({ text: `${filename} 코드를 복사했습니다.`, copied: true });
    } catch {
      setCopyNotice({ text: "코드를 선택해 직접 복사해 주세요.", fallbackCode: code });
    }
  };

  function prepareExampleHint(example) {
    if (!chatAvailable || String(problemInfo?.problemId) !== example.problemId) return;
    setExampleHint(example);
    handleOpenFile("옜다정답.ai");
    setMobileView("code");
  }

  const handleThemeToggle = () => {
    const nextMode = themeMode === 'custom' ? loadLastKnownTheme() : themeMode === 'dark' ? 'light' : 'dark';
    updateFile("style.css", themeTemplates[nextMode] || themeTemplates.dark);
  };

  const handleTabClick = (filename, groupId) => {
    if (filename === adminTabId) return handleOpenAdmin();
    leaveAdminTab();
    setCurrentFile(filename);
    setEditorLayout(layout => openEditorTab(layout, filename, groupId));
  };

  const handleEditorClick = (filename, groupId) => {
    setCurrentFile(filename);
    setEditorLayout(layout => layout.activeGroupId === groupId ? layout : { ...layout, activeGroupId: groupId });
  };

  const handleTabDoubleClick = (filename) => {
    if (filename === profileFilename) {
      setProfileHtmlViewMode(!profileHtmlViewMode);
    } else if (filename && filename.endsWith(".html")) {
      setProblemHtmlViewMode(!problemHtmlViewMode);
    }
  };

  const handleResizeStart = () => {
    // 닫혀있을 때는 리사이즈 비활성화
    if (isTerminalCollapsed) return;
    
    isResizingRef.current = true;
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
  };

  const activeGroup = editorGroups.find(group => group.id === activeGroupId) ?? editorGroups[0];
  const activeFile = activeGroup?.activeTab || currentFile;
  const adminGroupId = canAdmin && adminTab
    ? editorGroups.find(group => group.id === adminTab.groupId)?.id ?? activeGroup?.id
    : undefined;
  const adminActive = adminGroupId !== undefined && adminTab?.active === true;
  const adminVisible = adminActive && (!isMobile || mobileView === "code");
  const chatActive = activeFile === "옜다정답.ai";
  const recommendationActive = activeFile === "옜다추천.ai";
  const language = getLanguageFromFile(activeFile || "");
  const activeFileRunnable = runnableLanguages.includes(language);
  if (activeFileRunnable && lastCodeFile !== activeFile) setLastCodeFile(activeFile);
  const codeLanguage = getLanguageFromFile(lastCodeFile);
  const useLastCodeOnMobile = isMobile && !activeFileRunnable;
  const runFilename = useLastCodeOnMobile ? lastCodeFile : activeFile;
  const runLanguage = useLastCodeOnMobile ? codeLanguage : language;
  const runCode = files[runFilename] ?? "";
  const runUnavailableReason = adminVisible || !runnableLanguages.includes(runLanguage)
    ? "실행을 지원하는 코드 파일을 열어 주세요."
    : !runCode.trim() ? "실행할 코드를 입력해 주세요."
    : runLanguage !== "python" && !account ? "원격으로 실행하려면 solved.ac로 로그인해 주세요."
    : "";
  const evaluationFilename = chatActive ? lastCodeFile : runFilename;
  const canEvaluate = canEvaluateRun(execution?.run, {
    filename: evaluationFilename, code: files[evaluationFilename], revision: codeRevisions.get(evaluationFilename) ?? 0,
    problemId: String(problemInfo?.problemId ?? ""),
  });
  const evaluationUnavailableReason = !problemInfo ? "먼저 백준 문제를 가져와 주세요."
    : !account ? "solved.ac로 로그인하면 옜다평가를 이용할 수 있어요."
    : runPhase ? "실행이 끝나면 옜다평가를 이용할 수 있어요."
    : !canEvaluate ? "현재 문제에서 이 코드를 실행한 뒤 평가할 수 있어요."
    : execution.run.code.length > maxEvaluationCodeLength ? "코드가 너무 길어 평가할 수 없어요."
    : "";
  const clearExampleHint = useCallback(() => setExampleHint(null), []);

  function openMobileCode() {
    leaveAdminTab();
    if (!runnableLanguages.includes(language) && activeFile !== "input.txt") handleOpenFile(lastCodeFile);
    setMobileView("code");
  }


  return (
    <div className="workspace" data-mobile-view={mobileView} data-admin-active={adminVisible}
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        maxWidth: "100%",
        height: "100%",
        overflow: "hidden",
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        margin: "0 auto",
      }}
    >
      <TitleBar
        problemNumber={problemNumber}
        onProblemNumberChange={setProblemNumber}
        onLoadProblem={handleLoadProblem}
        onCopyCode={handleCopyCode}
        codeAvailable={Object.entries(files).some(([file, content]) => isCodeFile(file) && content.trim())}
        isLoadingProblem={isLoadingProblem}
        currentProblemNumber={currentProblemNumber}
        account={account}
        dailyUsage={dailyUsage}
        profileTier={profileInfo?.tier}
        loginAvailable={loginAvailable}
        onLogout={handleLogout}
        isLoggingOut={isLoggingOut}
        onLoadProfile={handleLoadProfile}
        isLoadingProfile={isLoadingProfile}
      />
      {(problemLoadError || profileLoadError || loginError) && (
        <div className="workspace-notices" role="status">
          {problemLoadError && <p>{problemLoadError}</p>}
          {profileLoadError && <p>{profileLoadError}</p>}
          {loginError && <p>{loginError}</p>}
        </div>
      )}

      {copyNotice && (
        <div className="workspace-notices" role="status">
          <p>{copyNotice.text} <button type="button" onClick={() => setCopyNotice(null)}>닫기</button></p>
          {copyNotice.fallbackCode && <textarea aria-label="복사할 코드" readOnly value={copyNotice.fallbackCode} onFocus={event => event.target.select()} />}
        </div>
      )}
      {workspaceReady && (
        <WorkspaceRecovery storage={storage} memberId={account?.id} snapshot={snapshot}
          onDownload={downloadWorkspace} onImportBrowser={onImportBrowser}
          onProblem={id => loadProblem(id, true)} loading={isLoadingProblem} />
      )}
      <nav className="workspace-mobile-nav" aria-label="작업공간">
        <button type="button" onClick={() => setMobileView("problem")} aria-pressed={mobileView === "problem"}>문제</button>
        <button type="button" onClick={openMobileCode} aria-pressed={mobileView === "code" && !adminActive && !chatActive && !recommendationActive}>코드</button>
        <button type="button" onClick={() => setMobileView("output")} aria-pressed={mobileView === "output"}>실행 결과</button>
        <button type="button" onClick={() => { handleOpenFile("옜다정답.ai"); setMobileView("code"); }}
          aria-pressed={mobileView === "code" && !adminActive && chatActive}>힌트</button>
        <button type="button" onClick={() => { handleOpenFile("옜다추천.ai"); setMobileView("code"); }}
          aria-pressed={mobileView === "code" && !adminActive && recommendationActive}>추천</button>
      </nav>
      {isMobile && mobileView === "problem" && (
        <section className="workspace-mobile-problem" aria-label="백준 문제">
          {problemHtml !== null && problemHtml !== undefined ? (
            <ProblemViewer html={problemHtml} css={files["style.css"]} problemNumber={currentProblemNumber} themeMode={themeMode} />
          ) : <p>위에서 백준 문제 번호를 입력하고 문제를 가져오세요.</p>}
        </section>
      )}

      <div className="workspace-body"
        style={{
          display: "flex",
          flex: 1,
          overflow: "hidden",
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <div className="workspace-sidebar"
          style={{
            width: "200px",
            minWidth: "200px",
            maxWidth: "200px",
            flexShrink: 0,
            backgroundColor: "var(--color-bg-sidebar)",
            borderRight: "1px solid var(--color-border-default)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              padding: "10px",
              fontSize: "11px",
              fontWeight: 600,
              textTransform: "uppercase",
              color: "var(--color-text-primary)",
              borderBottom: "1px solid var(--color-border-default)",
            }}
          >
            Explorer
          </div>
          <FileExplorer
            files={files}
            profileFilename={profileFilename}
            currentFile={adminActive ? adminTabId : currentFile}
            canAdmin={canAdmin}
            onFileClick={handleOpenFile}
            currentThemeMode={themeMode}
            onThemeToggle={handleThemeToggle}
          />
        </div>

        <div
          id="editor-container"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            backgroundColor: "var(--color-bg-main)",
            position: "relative",
            minWidth: 0,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <label className="workspace-mobile-file">
            파일 <select value={adminActive ? adminTabId : activeFile || ""} onChange={event => handleOpenFile(event.target.value)}>
              {activeFile && !Object.hasOwn(files, activeFile) && <option value={activeFile}>{activeFile}</option>}
              {Object.keys(files).map(file => <option key={file}>{file}</option>)}
              {canAdmin && <option value={adminTabId}>{adminTabLabel}</option>}
            </select>
          </label>
          <div className="workspace-editor-row"
            style={{
              display: "flex",
              flexDirection: "row",
              position: "relative",
              zIndex: 1,
              flex: 1,
              minHeight: 0,
              overflow: "hidden",
            }}
          >
            {/* 새 그룹 생성 영역 */}
            <NewGroupDropZone
              onDrop={handleNewGroupDrop}
              isVisible={!adminActive && editorGroups.length === 1}
            />

            {editorGroups.map((group, groupIndex) => (
              <Fragment key={group.id}>
                <EditorGroup
                  account={account}
                  loginAvailable={loginAvailable}
                  profileFilename={profileFilename}
                  isLoadingProfile={isLoadingProfile}
                  currentProblemNumber={currentProblemNumber}
                  problemInfo={problemInfo}
                  onOpenProblem={() => openProblemPreview(group.id)}
                  onLoadRecommendedProblem={id => !isLoadingProblem && loadProblem(id, true, group.id)}
                  onAskRecommendation={text => askRecommendation(text, group.id)}
                  recommendationSuggestion={recommendationSuggestion}
                  recommendationConnection={recommendationConnection}
                  isLoadingProblem={isLoadingProblem}
                  profileInfo={profileInfo}
                  chatAvailable={chatAvailable}
                  codeLanguage={codeLanguage}
                  currentCode={{ filename: lastCodeFile, code: files[lastCodeFile] }}
                  lastExecution={execution?.run?.problemId === String(problemInfo?.problemId ?? "") ? execution : null}
                  dailyUsage={dailyUsage}
                  exampleHint={exampleHint}
                  onExampleAttached={clearExampleHint}
                  currentThemeMode={themeMode}
                  group={group.id === adminGroupId ? {
                    ...group, tabs: [...group.tabs, adminTabId], activeTab: adminActive ? adminTabId : group.activeTab,
                  } : group}
                  files={files}
                  onEditorChange={handleEditorChange}
                  onEditorMount={handleEditorMount}
                  onTabClick={handleTabClick}
                  onTabClose={handleCloseTab}
                  onTabDoubleClick={handleTabDoubleClick}
                  onTabDrop={handleTabDrop}
                  onTabReorder={handleTabReorder}
                  onFileDrop={handleFileDrop}
                  onEditorClick={handleEditorClick}
                  onAdminAccessDenied={onAdminAccessDenied}
                  isActive={(adminActive ? adminGroupId : activeGroupId) === group.id}
                  problemHtmlViewMode={problemHtmlViewMode}
                  profileHtmlViewMode={profileHtmlViewMode}
                  isNewGroupDropZoneVisible={!adminActive && editorGroups.length === 1}
                />
                {/* 두 그룹 사이에 리사이저 추가 */}
                {groupIndex < editorGroups.length - 1 && (
                  <GroupResizer
                    leftGroupId={group.id}
                    rightGroupId={editorGroups[groupIndex + 1].id}
                    leftPercent={parseFloat(group.width) || 50}
                    onResize={handleGroupResize}
                  />
                )}
              </Fragment>
            ))}
          </div>

          <div
            style={{
              height: "4px",
              backgroundColor: "var(--color-border-default)",
              cursor: isTerminalCollapsed ? "default" : "ns-resize",
              position: "relative",
              pointerEvents: isTerminalCollapsed ? "none" : "auto",
            }}
            id="resize-handle"
            onMouseDown={handleResizeStart}
          />

          <div
            id="terminal-container"
            style={{
              height: "300px",
              display: "flex",
              flexDirection: "column",
              backgroundColor: "var(--color-bg-main)",
              borderTop: "1px solid var(--color-border-default)",
            }}
          >
            <OutputPanel
              result={execution}
              environment={activeRun?.environment ?? execution?.environment ??
                (runnableLanguages.includes(runLanguage) ? (runLanguage === "python" ? "python" : "remote") : null)}
              runPhase={runPhase}
              runUnavailableReason={runUnavailableReason}
              onRunCode={handleRunCode}
              evaluation={{ accountId: account?.id, problem: problemInfo, execution,
                unavailableReason: evaluationUnavailableReason, dailyUsage }}
              onCollapseChange={handleTerminalCollapse}
              onStopCode={handleStopCode}
              samples={Object.hasOwn(files, "input.txt") ? problemInfo?.sampleInputs : undefined}
              onApplySample={sample => updateFile("input.txt", sample)}
              onAskHint={chatAvailable && String(problemInfo?.problemId) === execution?.comparison?.problemId ? prepareExampleHint : undefined}
            />
          </div>
        </div>
      </div>

      <StatusBar cursorPosition={cursorPosition} language={language} filename={adminVisible ? adminTabId : activeFile} />
    </div>
  );
}
