"use client";

import { useState, useEffect, useEffectEvent, useMemo, useRef, useCallback, Fragment } from "react";
import TitleBar from "../components/UI/TitleBar";
import FileExplorer from "../components/Sidebar/FileExplorer";
import EditorGroup from "../components/Editor/EditorGroup";
import NewGroupDropZone from "../components/Editor/NewGroupDropZone";
import GroupResizer from "../components/Editor/GroupResizer";
import OutputPanel from "../components/Terminal/OutputPanel";
import StatusBar from "../components/UI/StatusBar";
import ProblemViewer from "../components/viewers/ProblemViewer";
import { useFiles } from "../hooks/useFiles";
import { readWorkspaceDraft, useCloudWorkspace } from "../hooks/useCloudWorkspace";
import { useDailyUsage } from "../hooks/useDailyUsage";
import { getLanguageFromFile, getProblemPreviewFilename, getProfilePreviewFilename, isCodeFile } from "../lib/fileManager";
import { applyCSSVariables, detectThemeMode } from "../lib/theme";
import { compareExample } from "../lib/exampleComparison";
import { captureWorkspace, normalizeWorkspace } from "../lib/workspaceSnapshot";
import { runPythonCode, runRemoteCode, runnableLanguages } from "../lib/codeRunner";
import {
  saveProblemNumber,
  loadProblemNumber,
  loadFiles,
  loadTheme,
  loadCurrentFile,
  loadOpenTabs,
  loadUserId,
  saveEditorGroups,
  loadEditorGroups,
  saveActiveGroupId,
  loadActiveGroupId,
  saveTheme,
  saveThemeMode,
  saveLastKnownTheme,
  loadLastKnownTheme,
  saveProblemInfo,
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

export default function Home() {
  const [boot, setBoot] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loginError, setLoginError] = useState("");
  const setAccount = useCallback(account => setBoot(current => ({ ...current, account, workspace: null })), []);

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
        let workspace = null;
        if (user) {
          const saved = await fetch("/api/workspace", { signal: signal() });
          const data = await saved.json();
          if (!saved.ok || data.memberId !== user.id) throw new Error(data.error || "계정의 작업공간을 불러오지 못했습니다.");
          const pending = readWorkspaceDraft(user.id);
          const snapshot = normalizeWorkspace(data.snapshot);
          const pendingChanged = pending && JSON.stringify(pending.snapshot) !== JSON.stringify(snapshot);
          workspace = pendingChanged ? {
            ...pending, pending: true, conflict: pending.revision !== data.revision ? data.revision : null,
          } : { snapshot, revision: data.revision };
        }
        if (controller.signal.aborted) return;
        if (Object.hasOwn(loginErrors, authResult)) setLoginError(loginErrors[authResult]);
        if (authResult === "success" && !user) setLoginError("로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.");
        setBoot({ account: user, loginAvailable, workspace, recommendationConnection });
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

  const account = boot?.account;
  useEffect(() => {
    if (!account) return;
    const expiration = window.setTimeout(() => {
      setAccount(null);
      setLoginError("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
    }, Math.max(0, Date.parse(account.expiresAt) - Date.now()));
    return () => window.clearTimeout(expiration);
  }, [account, setAccount]);

  function importBrowserWorkspace() {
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
    if (snapshot) setBoot(current => ({ ...current, workspace: { snapshot, revision: 0, pending: true }, imported: true }));
  }

  if (!boot) return (
    <main className="workspace-notices" role={loadError ? "alert" : "status"}>
      <p>{loadError || "작업공간을 불러오는 중…"}</p>
      {loadError && <>
        <button type="button" onClick={() => window.location.reload()}>다시 시도</button>{" "}
        <button type="button" onClick={() => setBoot({ account: null, loginAvailable: false, workspace: null })}>브라우저 작업 열기</button>
      </>}
    </main>
  );

  return <Workspace key={account ? `${account.id}:${Boolean(boot.imported)}` : "guest"} account={account} setAccount={setAccount}
    loginAvailable={boot.loginAvailable} loginError={loginError} setLoginError={setLoginError}
    initialWorkspace={boot.workspace} onImportBrowser={importBrowserWorkspace}
    recommendationConnection={boot.recommendationConnection} />;
}

function Workspace({ account, setAccount, loginAvailable, loginError, setLoginError, initialWorkspace, onImportBrowser,
  recommendationConnection }) {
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
  } = useFiles(account ? initial ?? null : undefined);

  const [execution, setExecution] = useState(null);
  const [runPhase, setRunPhase] = useState("");
  const runController = useRef(null);
  const [cursorPosition, setCursorPosition] = useState("Ln 1, Col 1");
  const [problemNumber, setProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [currentProblemNumber, setCurrentProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [problemInfo, setProblemInfo] = useState(initial?.problem ?? null);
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
  const [editorGroups, setEditorGroups] = useState(initial?.groups ?? [
    { id: 0, tabs: ["파이쑝.py"], activeTab: "파이쑝.py", width: "100%" },
  ]);

  const [activeGroupId, setActiveGroupId] = useState(initial?.activeGroupId ?? 0);
  const snapshot = useMemo(() => account && workspaceReady ? captureWorkspace({
    files, problem: problemInfo, profileFilename, groups: editorGroups, activeGroupId, currentFile, openTabs,
  }) : null, [account, workspaceReady, files, problemInfo, profileFilename, editorGroups, activeGroupId, currentFile, openTabs]);
  const cloud = useCloudWorkspace(account?.id, initialWorkspace, snapshot, workspaceReady);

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
    if (!account && typeof window !== "undefined") {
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
        setEditorGroups(savedEditorGroups);
      }

      const savedActiveGroupId = loadActiveGroupId();
      if (savedActiveGroupId !== null) {
        setActiveGroupId(savedActiveGroupId);
      }
    }
  }, [account]);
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

  useEffect(() => () => runController.current?.abort(), []);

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
  useEffect(() => {
    if (!account && problemInfo && typeof problemHtml === "string") {
      saveProblemInfo({ ...problemInfo, previewHtml: problemHtml });
    }
  }, [account, problemInfo, problemHtml]);

  // 에디터 그룹 저장
  useEffect(() => {
    if (!account && isInitialized) {
      saveEditorGroups(editorGroups);
    }
  }, [account, editorGroups, isInitialized]);

  useEffect(() => {
    if (!account && isInitialized) {
      saveActiveGroupId(activeGroupId);
    }
  }, [account, activeGroupId, isInitialized]);


  // 키보드 단축키
  useEffect(() => {
    const handleKeyDown = (e) => {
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
  }, [activeGroupId, editorGroups, files, updateFile, handleDownloadFile]);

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

  const handleOpenFile = (filename, groupId = activeGroupId) => {
    openFile(filename);
    setActiveGroupId(groupId);

    setEditorGroups((groups) =>
      groups.map((group) => {
        if (group.id === groupId) {
          const newTabs = group.tabs.includes(filename)
            ? group.tabs
            : [...group.tabs, filename];
          return { ...group, tabs: newTabs, activeTab: filename };
        }
        return group;
      })
    );
  };

  function askRecommendation(text, groupId = activeGroupId) {
    setRecommendationSuggestion({ text, groupId });
    handleOpenFile("옜다추천.ai", groupId);
    setMobileView("code");
  }

  // 빈 그룹 삭제 후 처리 헬퍼 함수
  const handleEmptyGroupCleanup = (groups, deletedGroupId) => {
    if (groups.length === 0) {
      return [
        { id: 0, tabs: ["파이쑝.py"], activeTab: "파이쑝.py", width: "100%" },
      ];
    }

    // 삭제된 그룹이 활성 그룹이었으면 다른 그룹 활성화
    if (activeGroupId === deletedGroupId) {
      const nextGroup = groups[0];
      setActiveGroupId(nextGroup.id);
      setCurrentFile(nextGroup.activeTab);
    }

    // 그룹이 1개만 남으면 너비를 100%로
    if (groups.length === 1) {
      groups[0].width = "100%";
    }

    return groups;
  };

  // 탭 배열에서 특정 인덱스에 삽입하는 헬퍼 함수
  const insertTabAtIndex = (tabs, filename, insertIndex) => {
    const newTabs = [...tabs];
    const currentIndex = newTabs.indexOf(filename);

    if (currentIndex !== -1) {
      // 이미 있는 경우 순서만 변경
      newTabs.splice(currentIndex, 1);
      // insertIndex가 null이거나 유효하지 않은 경우 처리
      let finalIndex = insertIndex;
      if (
        insertIndex === null ||
        insertIndex === undefined ||
        insertIndex < 0
      ) {
        finalIndex = newTabs.length;
      } else {
        finalIndex = insertIndex > currentIndex ? insertIndex - 1 : insertIndex;
      }
      // 인덱스 범위 체크
      finalIndex = Math.max(0, Math.min(finalIndex, newTabs.length));
      newTabs.splice(finalIndex, 0, filename);
    } else {
      // 새로 추가하는 경우
      let finalIndex = insertIndex;
      if (
        insertIndex === null ||
        insertIndex === undefined ||
        insertIndex < 0
      ) {
        finalIndex = newTabs.length;
      }
      // 인덱스 범위 체크
      finalIndex = Math.max(0, Math.min(finalIndex, newTabs.length));
      newTabs.splice(finalIndex, 0, filename);
    }

    return newTabs;
  };

  const handleCloseTab = (filename, e, groupId) => {
    e.stopPropagation();

    setEditorGroups((groups) => {
      const targetGroup = groups.find((g) => g.id === groupId);
      if (!targetGroup) return groups;

      const updatedGroups = groups
        .map((group) => {
          if (group.id === groupId) {
            const newTabs = group.tabs.filter((tab) => tab !== filename);

            // 탭이 없으면 null 반환 (나중에 필터링)
            if (newTabs.length === 0) {
              return null;
            }

            const currentIndex = group.tabs.indexOf(filename);
            const nextFile =
              newTabs[currentIndex === 0 ? 0 : currentIndex - 1] || newTabs[0];

            return { ...group, tabs: newTabs, activeTab: nextFile };
          }
          return group;
        })
        .filter((group) => group !== null);

      // 빈 그룹이 삭제된 경우 처리
      if (updatedGroups.length < groups.length) {
        return handleEmptyGroupCleanup(updatedGroups, groupId);
      }

      return updatedGroups;
    });

    const newTabs = openTabs.filter((tab) => tab !== filename);
    setOpenTabs(newTabs);

    if (currentFile === filename) {
      const currentIndex = openTabs.indexOf(filename);
      const nextFile = newTabs[currentIndex === 0 ? 0 : currentIndex - 1];
      setCurrentFile(nextFile);
    }
  };

  const handleTabDrop = (item, targetGroupId, insertIndex = null) => {
    if (item.groupId === targetGroupId) {
      return;
    }

    setEditorGroups((groups) => {
      const newGroups = groups
        .map((group) => {
          if (group.id === item.groupId) {
            // 원본 그룹에서 탭 제거
            const newTabs = group.tabs.filter((tab) => tab !== item.filename);
            // 탭이 없으면 null 반환 (나중에 필터링)
            if (newTabs.length === 0) {
              return null;
            }
            const nextActiveTab = newTabs[0] || null;
            return { ...group, tabs: newTabs, activeTab: nextActiveTab };
          } else if (group.id === targetGroupId) {
            // 대상 그룹에 탭 추가
            const newTabs = insertTabAtIndex(
              group.tabs,
              item.filename,
              insertIndex
            );
            return { ...group, tabs: newTabs, activeTab: item.filename };
          }
          return group;
        })
        .filter((group) => group !== null);

      // 빈 그룹이 삭제된 경우 처리
      if (newGroups.length < groups.length) {
        if (newGroups.length === 0) {
          // 그룹이 하나도 없으면 기본 그룹 생성 (드롭된 탭 포함)
          const defaultGroup = [
            {
              id: 0,
              tabs: [item.filename],
              activeTab: item.filename,
              width: "100%",
            },
          ];
          setActiveGroupId(0);
          setCurrentFile(item.filename);
          return defaultGroup;
        }

        // 삭제된 그룹이 활성 그룹이었으면 대상 그룹 활성화
        const wasActiveGroup = activeGroupId === item.groupId;
        const cleanedGroups = handleEmptyGroupCleanup(newGroups, item.groupId);

        if (wasActiveGroup) {
          const nextGroup =
            cleanedGroups.find((g) => g.id === targetGroupId) ||
            cleanedGroups[0];
          setActiveGroupId(nextGroup.id);
          setCurrentFile(item.filename);
        }

        return cleanedGroups;
      }

      // 빈 그룹이 삭제되지 않은 경우에도 활성 그룹 업데이트
      setCurrentFile(item.filename);
      setActiveGroupId(targetGroupId);

      return newGroups;
    });
  };

  const handleTabReorder = (filename, groupId, newIndex) => {
    setEditorGroups((groups) => {
      return groups.map((group) => {
        if (group.id === groupId) {
          const tabs = insertTabAtIndex(group.tabs, filename, newIndex);
          return { ...group, tabs };
        }
        return group;
      });
    });
  };

  const handleFileDrop = (filename, targetGroupId, insertIndex = null) => {
    // 파일이 이미 열려있는지 확인
    if (!openTabs.includes(filename)) {
      setOpenTabs([...openTabs, filename]);
    }

    setEditorGroups((groups) =>
      groups.map((group) => {
        if (group.id === targetGroupId) {
          // 파일이 이미 있으면 순서만 변경, 없으면 새로 추가
          const newTabs = insertTabAtIndex(group.tabs, filename, insertIndex);
          return { ...group, tabs: newTabs, activeTab: filename };
        }
        return group;
      })
    );

    setCurrentFile(filename);
    setActiveGroupId(targetGroupId);
  };

  const handleNewGroupDrop = (item) => {
    if (editorGroups.length >= 2) return;

    const filename = item.filename;

    // 안전한 그룹 ID 생성
    const maxId =
      editorGroups.length > 0 ? Math.max(...editorGroups.map((g) => g.id)) : -1;
    const newGroupId = maxId + 1;

    setEditorGroups((groups) => {
      const newGroups = groups.map((group) => ({
        ...group,
        width: "50%",
      }));

      // 탭인 경우에만 원본 그룹에서 제거
      if (item.type === "tab" && item.groupId !== undefined) {
        const sourceGroupIndex = newGroups.findIndex(
          (g) => g.id === item.groupId
        );
        if (sourceGroupIndex !== -1) {
          const sourceGroup = newGroups[sourceGroupIndex];
          const newTabs = sourceGroup.tabs.filter((tab) => tab !== filename);

          // 빈 그룹이 되는 경우 처리
          if (newTabs.length === 0) {
            // 빈 그룹은 제거하지 않고 유지 (새 그룹이 생성되므로)
            // 하지만 실제로는 새 그룹이 생성되므로 빈 그룹을 제거해야 함
            newGroups.splice(sourceGroupIndex, 1);
          } else {
            const nextActiveTab = newTabs[0] || null;
            newGroups[sourceGroupIndex] = {
              ...sourceGroup,
              tabs: newTabs,
              activeTab: nextActiveTab,
            };
          }
        }
      }

      // 새 그룹 추가
      newGroups.push({
        id: newGroupId,
        tabs: [filename],
        activeTab: filename,
        width: "50%",
      });

      // 그룹이 1개만 남은 경우 너비 조정
      if (newGroups.length === 1) {
        newGroups[0].width = "100%";
      }

      return newGroups;
    });

    // 파일이 탭에 없으면 추가
    if (!openTabs.includes(filename)) {
      setOpenTabs([...openTabs, filename]);
    }

    setCurrentFile(filename);
    setActiveGroupId(newGroupId);
  };

  const handleGroupResize = useCallback(
    (leftGroupId, rightGroupId, leftPercent, rightPercent) => {
      setEditorGroups((groups) =>
        groups.map((group) => {
          if (group.id === leftGroupId) {
            return { ...group, width: `${leftPercent}%` };
          } else if (group.id === rightGroupId) {
            return { ...group, width: `${rightPercent}%` };
          }
          return group;
        })
      );
    },
    []
  );

  const handleEditorChange = (value, filename) => {
    if (value === undefined) return;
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
    if (runController.current) return;
    const filename = runnableLanguages.includes(getLanguageFromFile(activeFile || "")) ? activeFile
      : isMobile || chatActive ? lastCodeFile : activeFile;
    const code = files[filename] || "";
    const language = filename && getLanguageFromFile(filename);
    if (!filename || !runnableLanguages.includes(language) || !code.trim()) {
      const message = !filename ? "실행할 파일이 없습니다."
        : !runnableLanguages.includes(language) ? "실행을 지원하는 코드 파일을 열어주세요."
        : "실행할 코드가 없습니다.";
      setExecution({ status: "idle", message });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const inputText = files["input.txt"] ?? "";
    runController.current = controller;
    setExecution(null);
    setRunPhase(language === "python" ? "Python 준비 중…" : "실행 중…");
    try {
      const result = language === "python"
        ? await runPythonCode(code, inputText, { signal, onReady: () => setRunPhase("실행 중…") })
        : await runRemoteCode(language, code, inputText, signal);
      if (!signal.aborted) {
        const comparison = result.status === "success" ? compareExample(problemInfo, inputText, result.stdout ?? "") : null;
        setExecution(comparison ? { ...result, comparison: { ...comparison, filename, code } } : result);
      }
    } catch {
      if (!signal.aborted) {
        setExecution({ status: "service_error", message: "실행 환경에 연결하지 못했습니다." });
      }
    } finally {
      if (runController.current === controller) {
        runController.current = null;
        setRunPhase("");
      }
    }
  };

  const handleStopCode = () => {
    runController.current?.abort();
    runController.current = null;
    setRunPhase("");
    setExecution({ status: "cancelled" });
  };

  function installPreview({ filename, html, previousFilename, placeholderFilename, initialInput, open, groupId = activeGroupId }) {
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
    setEditorGroups(groups => groups.map(group => {
      const activate = open && group.id === groupId;
      return {
        ...group,
        tabs: updateTabs(group.tabs, activate),
        activeTab: activate ? filename : rename(group.activeTab),
      };
    }));
    setCurrentFile(file => open ? filename : rename(file));
  }

  async function loadProblem(id, open, groupId = activeGroupId) {
    setIsLoadingProblem(true);
    setProblemLoadError("");
    try {
      const { problemInfo: data, problemHtml } = await fetchWorkspaceData("crawl-problem", { problemId: id });
      const filename = getProblemPreviewFilename(data, previewNames.current.profile);
      const previousFilename = previewNames.current.problem;
      previewNames.current.problem = filename;
      const record = { ...data, filename, previewHtml: problemHtml };
      installPreview({
        filename, html: problemHtml, previousFilename, open, groupId,
        placeholderFilename: files["problem.html"] === "" ? "problem.html" : undefined,
        initialInput: open && id !== currentProblemNumber ? data.sampleInputs?.[0] : undefined,
      });
      setCurrentProblemNumber(id);
      setProblemInfo(record);
      if (open) {
        setProblemNumber(id);
        setActiveGroupId(groupId);
        setProblemHtmlViewMode(true);
      }
      if (open && isMobile) setMobileView("problem");
      if (!account) saveProblemNumber(id);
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
    setCurrentFile(filename);
    setActiveGroupId(groupId);
    setEditorGroups((groups) =>
      groups.map((g) => (g.id === groupId ? { ...g, activeTab: filename } : g))
    );
  };

  const handleEditorClick = (filename, groupId) => {
    setCurrentFile(filename);
    setActiveGroupId(groupId);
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
  const chatActive = activeFile === "옜다정답.ai";
  const recommendationActive = activeFile === "옜다추천.ai";
  const language = getLanguageFromFile(activeFile || "");
  if (runnableLanguages.includes(language) && lastCodeFile !== activeFile) setLastCodeFile(activeFile);
  const codeLanguage = getLanguageFromFile(lastCodeFile);
  const clearExampleHint = useCallback(() => setExampleHint(null), []);

  function openMobileCode() {
    if (!runnableLanguages.includes(language) && activeFile !== "input.txt") handleOpenFile(lastCodeFile);
    setMobileView("code");
  }


  return (
    <div className="workspace" data-mobile-view={mobileView}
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
      {account && workspaceReady && (
        <div className="workspace-notices workspace-cloud" role="status">
          {cloud.status.phase === "conflict" ? <>
            <p>다른 기기에서 작업이 저장되었습니다. 이 브라우저의 초안도 보관되어 있습니다.</p>
            <button type="button" onClick={() => handleDownloadFile("작업공간-초안.json", JSON.stringify(snapshot, null, 2))}>초안 내려받기</button>
            <button type="button" onClick={cloud.openSaved}>초안을 버리고 서버 작업 열기</button>
            <button type="button" onClick={cloud.keepDraft}>서버 작업을 이 초안으로 교체</button>
          </> : cloud.status.phase === "error" ? <>
            <p>{cloud.status.message || "클라우드 저장에 실패했습니다."}</p>
            <button type="button" onClick={cloud.retry}>다시 저장</button>
          </> : cloud.status.phase === "idle" && cloud.revision === 0 && !initialWorkspace.pending ? <>
            <p>이 계정의 첫 작업공간입니다.</p>
            <button type="button" onClick={() => { if (cloud.canImport()) onImportBrowser(); }}>브라우저 작업 가져오기</button>
          </> : (
            <p>{cloud.status.phase === "saved" || cloud.revision > 0 && cloud.status.phase === "idle"
              ? "클라우드에 저장됨" : "클라우드에 저장 중…"}</p>
          )}
        </div>
      )}
      <nav className="workspace-mobile-nav" aria-label="작업공간">
        <button type="button" onClick={() => setMobileView("problem")} aria-pressed={mobileView === "problem"}>문제</button>
        <button type="button" onClick={openMobileCode} aria-pressed={mobileView === "code" && !chatActive && !recommendationActive}>코드</button>
        <button type="button" onClick={() => setMobileView("output")} aria-pressed={mobileView === "output"}>실행 결과</button>
        <button type="button" onClick={() => { handleOpenFile("옜다정답.ai"); setMobileView("code"); }}
          aria-pressed={mobileView === "code" && chatActive}>힌트</button>
        <button type="button" onClick={() => { handleOpenFile("옜다추천.ai"); setMobileView("code"); }}
          aria-pressed={mobileView === "code" && recommendationActive}>추천</button>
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
            currentFile={currentFile}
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
            파일 <select value={activeFile || ""} onChange={event => handleOpenFile(event.target.value)}>
              {activeFile && !Object.hasOwn(files, activeFile) && <option value={activeFile}>{activeFile}</option>}
              {Object.keys(files).map(file => <option key={file}>{file}</option>)}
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
              isVisible={editorGroups.length === 1}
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
                  recommendationSuggestion={recommendationSuggestion?.groupId === group.id ? recommendationSuggestion : null}
                  recommendationConnection={recommendationConnection}
                  isLoadingProblem={isLoadingProblem}
                  profileInfo={profileInfo}
                  chatAvailable={chatAvailable}
                  codeLanguage={codeLanguage}
                  dailyUsage={dailyUsage}
                  exampleHint={exampleHint}
                  onExampleAttached={clearExampleHint}
                  currentThemeMode={themeMode}
                  group={group}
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
                  isActive={activeGroupId === group.id}
                  problemHtmlViewMode={problemHtmlViewMode}
                  profileHtmlViewMode={profileHtmlViewMode}
                  isNewGroupDropZoneVisible={editorGroups.length === 1}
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
              runPhase={runPhase}
              onRunCode={handleRunCode}
              onCollapseChange={handleTerminalCollapse}
              onStopCode={handleStopCode}
              samples={problemInfo?.sampleInputs}
              onApplySample={sample => updateFile("input.txt", sample)}
              onAskHint={chatAvailable && String(problemInfo?.problemId) === execution?.comparison?.problemId ? prepareExampleHint : undefined}
            />
          </div>
        </div>
      </div>

      <StatusBar cursorPosition={cursorPosition} language={language} filename={activeFile} />
    </div>
  );
}
