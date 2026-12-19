"use client";

import { useState, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useCallback, Fragment } from "react";
import EditorPet from "../components/Pet/EditorPet";
import TitleBar from "../components/UI/TitleBar";
import useMemberSync from "../hooks/useMemberSync";
import LearningHub from "../components/learning/LearningHub";
import { GoalWidget } from "../components/learning/LearningGoals";
import { useLearning } from "../hooks/useLearning";
import FileExplorer from "../components/Sidebar/FileExplorer";
import FileDialog, { FileActions } from "../components/Sidebar/FileDialog";
import { changeWorkspaceFile } from "../lib/workspaceFiles";
import EditorGroup from "../components/Editor/EditorGroup";
import NewGroupDropZone from "../components/Editor/NewGroupDropZone";
import GroupResizer from "../components/Editor/GroupResizer";
import OutputPanel from "../components/Terminal/OutputPanel";
import TestCasePanel from "../components/Terminal/TestCasePanel";
import StatusBar from "../components/UI/StatusBar";
import WorkspaceRecovery from "../components/UI/WorkspaceRecovery";
import ProblemViewer from "../components/viewers/ProblemViewer";
import { useMobileWorkspace } from "../hooks/useMobileWorkspace";
import GoogleTagManager from "../components/Providers/GoogleTagManager";
import { trackConversion } from "../lib/googleTagManager";
import { useFiles } from "../hooks/useFiles";
import { readGuest, resumeWorkspace } from "../lib/workspaceRecovery";
import { useCloudWorkspace } from "../hooks/useCloudWorkspace";
import { notifySessionChange, watchSession } from "../lib/sessionActivity";
import { useDailyUsage } from "../hooks/useDailyUsage";
import { isCodeFile, getProblemPreviewFilename } from "../lib/fileManager";
import { applyCSSVariables, detectThemeMode } from "../lib/theme";
import { useCodeExecution, useExecutionTarget } from "../hooks/useCodeExecution";
import { useProfile } from "../hooks/useProfile";
import { useProblem } from "../hooks/useProblem";
import { useEditorLayout } from "../hooks/useEditorLayout";
import { useEditorTabs } from "../hooks/useEditorTabs";
import { useTestCases } from "../hooks/useTestCases";
import { skeletonCodes } from "../constants/skeletonCode";
import { reviewAttempt } from "../lib/reviewNotebook";
import { canEvaluateRun, maxEvaluationCodeLength } from "../lib/codeEvaluation";
import { selectChatExecution } from "../lib/chatHints";
import { captureWorkspace, normalizeWorkspace, workspaceBackup } from "../lib/workspaceSnapshot";
import { adminTabId, adminTabLabel } from "../lib/editorTabs";
import { runnableLanguages } from "../lib/codeRunner";
import {
  loadFiles,
  loadTheme,
  loadCurrentFile,
  loadOpenTabs,
  loadEditorGroups,
  loadActiveGroupId,
  saveTheme,
  saveThemeMode,
  saveLastKnownTheme,
  loadLastKnownTheme,
  loadProblemInfo,
  clearLegacyProfile,
} from "../lib/storage";
import { themeTemplates } from "../constants/skeletonCode";

const loginErrors = {
  cancelled: "solved.ac 로그인을 취소했습니다.",
  invalid: "로그인 요청이 만료되었거나 일치하지 않습니다. 다시 로그인해 주세요.",
  failed: "solved.ac 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.",
};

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
    clearLegacyProfile();
    const authUrl = new URL(window.location.href);
    const authResult = authUrl.searchParams.get("auth");
    const solvesResult = authUrl.searchParams.get("solves");
    const recommendationConnection = authUrl.searchParams.get("recommendation");
    async function load() {
      try {
        const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch("/api/auth/session", { signal: signal(), headers: { "X-Editor-Boot": "1" } });
        if (!response.ok) throw new Error("로그인 상태를 확인하지 못했습니다.");
        const { user, loginAvailable, serverNow, authEvent } = await response.json();
        const serverOffset = (Date.parse(serverNow) || Date.now()) - Date.now();
        if (user && !controller.signal.aborted && (authResult === "success" || recommendationConnection)) notifySessionChange();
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
            workspace = resumeWorkspace(user.id, { snapshot, revision: data.revision, time: data.time, restoreProof: data.restoreProof });
          } catch (error) {
            if (controller.signal.aborted) return;
            workspace = resumeWorkspace(user.id);
            if (!workspace) throw error;
          }
        } else {
          workspace = guestWorkspace();
        }
        if (controller.signal.aborted) return;
        if (Object.hasOwn(loginErrors, authResult)) setLoginError(loginErrors[authResult]);
        if (authResult === "success" && user && ["missing-scope", "connection-failed"].includes(solvesResult)) {
          setLoginError(solvesResult === "missing-scope"
            ? "로그인했습니다. 풀이 기록 권한이 필요하면 옜다추천에서 연결해 주세요."
            : "로그인했습니다. 풀이 기록을 저장하지 못했어요. 옜다추천에서 다시 연결해 주세요.");
        }
        if (authResult === "success" && !user) setLoginError("로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.");
        setBoot({ account: user, serverOffset, loginAvailable, workspace, recommendationConnection, authEvent,
          trackVisit: user === null || user?.isAdmin === false });
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message || "작업공간을 불러오지 못했습니다.");
      } finally {
        if (!controller.signal.aborted && (authResult !== null || recommendationConnection !== null)) {
          authUrl.searchParams.delete("auth");
          authUrl.searchParams.delete("solves");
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
  const accountId = account?.id;
  const expiresAt = account?.expiresAt;
  const serverOffset = boot?.serverOffset;
  useEffect(() => {
    if (!accountId) return;
    return watchSession({ id: accountId, expiresAt }, serverOffset, () => {
      setAccount(null);
      setLoginError("로그인 세션이 만료되었거나 계정이 변경되었습니다. 다시 로그인해 주세요.");
    });
  }, [accountId, expiresAt, serverOffset, setAccount]);

  function importBrowserWorkspace() {
    const guest = guestWorkspace();
    if (guest.snapshot) return guest.snapshot;
    const files = loadFiles() ?? {};
    const style = loadTheme();
    if (style !== null) files["style.css"] = style;
    const cached = loadProblemInfo();
    const problem = typeof cached?.previewHtml === "string"
      ? { ...cached, filename: getProblemPreviewFilename(cached) } : null;
    const snapshot = captureWorkspace({
      files, problem,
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
        <h1>백준 온라인 코드 에디터</h1>
        <p>설치 없이 Python, C, C++, Java, JavaScript로 예제를 실행하고<br />모의시험과 회원 전용 AI 힌트로 코딩테스트를 연습하세요.</p>
        <p>작업공간을 불러오는 중…</p>
        <nav aria-label="사용 안내">
          <a href="/about" target="_blank" rel="noopener noreferrer">기능 소개</a> · {" "}
          <a href="/guide" target="_blank" rel="noopener noreferrer">백준 1000번 시작 가이드</a>
        </nav>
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
    {boot.trackVisit && <GoogleTagManager user={account} authEvent={boot.authEvent} />}
    <Workspace key={`${account ? "member:" + account.id : "guest"}:${boot.workspaceVersion ?? 0}`} account={account} setAccount={setAccount}
      loginAvailable={boot.loginAvailable} loginError={loginError} setLoginError={setLoginError}
      initialWorkspace={boot.workspace} onImportBrowser={importBrowserWorkspace} onOpen={openWorkspace}
      recommendationConnection={boot.recommendationConnection} onAdminAccessDenied={revokeAdminAccess} />
  </>;
}

function Workspace({ account, setAccount, loginAvailable, loginError, setLoginError, initialWorkspace, onImportBrowser,
  onOpen, recommendationConnection, onAdminAccessDenied }) {
  const initial = initialWorkspace?.snapshot;
  const { files, setFiles, updateFile, isInitialized } = useFiles(initial ?? (account ? null : undefined));
  const [cursorPosition, setCursorPosition] = useState("Ln 1, Col 1");
  const [recommendationSuggestion, setRecommendationSuggestion] = useState(null);
  const [copyNotice, setCopyNotice] = useState(null);
  const [tools, setTools] = useState(null);
  const [archiveSlot, setArchiveSlot] = useState(null);
  const [fileDialog, setFileDialog] = useState(null);
  const { workspaceRef, isMobile, wide, mobileView, setMobileView } = useMobileWorkspace();
  const canAdmin = account?.isAdmin === true;
  const [exampleHint, setExampleHint] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutMessage, setLogoutMessage] = useState("");
  const dailyUsage = useDailyUsage(account?.id);
  const styleCss = files['style.css'];
  const themeMode = styleCss ? detectThemeMode(styleCss) : 'dark';

  const editorRefs = useRef({});
  const latestSnapshot = useRef(null);
  const clearExampleHint = useCallback(() => setExampleHint(null), []);

  const editorLayout = useEditorLayout(initial, !account, files, isInitialized);
  const {
    layout: { groups: editorGroups, activeGroupId }, handleGroupResize,
    isTerminalCollapsed, handleTerminalCollapse, handleResizeStart,
  } = editorLayout;
  const {
    activeFile, openTabs, adminTab, adminGroupId, adminActive, leaveAdminTab, handleOpenFile,
    handleTabClick, handleCloseTab, handleTabDrop, handleTabReorder, handleFileDrop,
    handleNewGroupDrop, handleEditorClick, installPreview,
  } = useEditorTabs(editorLayout, files, setFiles, canAdmin, () => setMobileView("code"));
  const currentFile = activeFile;
  const adminVisible = adminActive && (!isMobile || mobileView === "code");
  const chatActive = activeFile === "옜다힌트.ai";
  const recommendationActive = activeFile === "옜다추천.ai";

  const {
    workspaceReady, solutions, inputState, restoredTarget, problemInfo, problemHtml, problemHtmlViewMode, problemLoadError, loadProblem,
    problemNumber, setProblemNumber, currentProblemNumber, isLoadingProblem, loadingSubmittedProblem,
    handleLoadProblem, openProblemPreview, handleTabDoubleClick,
  } = useProblem({
    initial, account, files, setFiles, isInitialized, latestSnapshot,
    installPreview, handleOpenFile, activeGroupId, setEditorLayout: editorLayout.setEditorLayout,
    onProblemSelected: () => {
      trackConversion("problem_loaded");
      clearExampleHint();
      setFileDialog(null);
    },
    onShowPreview: view => { if (isMobile) setMobileView(view); },
    onRestored: () => {
      if (!recommendationConnection) return;
      handleOpenFile("옜다추천.ai");
      setMobileView("code");
    },
  });

  const problemId = String(problemInfo?.problemId ?? "");
  const { target, markEdited, changeTarget, lastCodeFile, language, codeLanguage } =
    useExecutionTarget(initial, files, activeFile, problemId, restoredTarget);
  const { filename: runFilename, language: runLanguage, code: runCode } = target;
  const batchUnavailable = adminVisible || !runnableLanguages.includes(runLanguage)
    ? "실행을 지원하는 코드 파일을 열어 주세요."
    : !runCode.trim() ? "실행할 코드를 입력해 주세요."
    : runLanguage !== "python" && !account ? "원격으로 실행하려면 solved.ac로 로그인해 주세요."
    : "";
  const testPanel = useRef(null);
  const onExpired = useCallback(() => {
    setAccount(null);
    setLoginError("로그인 정보가 변경되었습니다. 같은 계정으로 다시 로그인하면 초안을 이어갈 수 있어요.");
  }, [setAccount, setLoginError]);
  const profile = useProfile(account, onExpired);
  const chatAvailable = Boolean(account && profile.info?.tierNumber != null);
  const learning = useLearning(account?.id, onExpired);
  const runner = useCodeExecution(target, problemInfo, batchUnavailable, learning.record);
  const { activeRun } = runner;
  const tests = useTestCases(initial?.testCases, problemInfo, target, runner, batchUnavailable, learning.record);
  const { testCases, cases, batchResults, addCase, removeCase, evaluationExecution } = tests;
  const runUnavailableReason = cases.length ? batchUnavailable : "";
  // Keep old backups accessible without turning defaults or selected samples into extra cases.
  const legacyInput = inputState?.direct ?? files["input.txt"];
  const hasDraft = inputState?.edited || legacyInput !== skeletonCodes["input.txt"];
  const recordable = account && problemInfo && tests.batchExecution
    ? new Map(batchResults.map(row => [row.id, row])) : null;
  const runPhase = activeRun?.phase;
  const canEvaluate = canEvaluateRun(evaluationExecution?.run, target);
  const evaluationUnavailableReason = !problemInfo ? "먼저 백준 문제를 가져와 주세요."
    : !account ? "solved.ac로 로그인하면 옜다평가를 이용할 수 있어요."
    : runPhase ? "실행이 끝나면 옜다평가를 이용할 수 있어요."
    : !canEvaluate ? "현재 문제에서 이 코드를 실행한 뒤 평가할 수 있어요."
    : evaluationExecution.run.code.length > maxEvaluationCodeLength ? "코드가 너무 길어 평가할 수 없어요."
    : "";

  const backup = useMemo(() => workspaceReady ? workspaceBackup({
    files, inputState, solutions, testCases, problem: problemInfo, groups: editorGroups, activeGroupId, currentFile, openTabs, lastCodeFile,
  }) : null, [solutions, inputState, testCases, workspaceReady, files, problemInfo, editorGroups, activeGroupId, currentFile, openTabs, lastCodeFile]);
  const snapshot = useMemo(() => normalizeWorkspace(backup), [backup]);
  useLayoutEffect(() => { latestSnapshot.current = snapshot; }, [snapshot]);
  const memberSync = useMemberSync(account ? String(account.id) : null);
  const [petSync, setPetSync] = useState(null);
  const [petRefresh, setPetRefresh] = useState(0);
  const sync = {
    ...memberSync,
    rows: petSync ? [...memberSync.rows, petSync] : memberSync.rows,
    onRefresh() {
      memberSync.onRefresh();
      if (petSync?.status !== 'saving') setPetRefresh(key => key + 1);
    },
  };
  const storage = useCloudWorkspace(account?.id, initialWorkspace, snapshot, workspaceReady, onExpired, onOpen, backup);

  function openFileDialog(action, source) {
    setFileDialog({ action, source });
  }

  function applyFileChange(change) {
    const next = changeWorkspaceFile({ files, layout: editorLayout.layout, solutions }, change);
    if (next.error) return next.error;
    setFiles(next.files);
    editorLayout.setEditorLayout(next.layout);
    changeTarget(change.source, change.name);
    if (change.action === "create") {
      leaveAdminTab();
      setMobileView("code");
    }
  }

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

  const downloadWorkspace = (copy = snapshot ?? backup, name = "초안") =>
    handleDownloadFile(`작업공간-${name}.json`, JSON.stringify(copy));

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

  useEffect(() => {
    const handleKeyDown = event => {
      if (fileDialog || (canAdmin && adminTab?.active) || !event.ctrlKey || event.key !== "s") return;
      event.preventDefault();
      const editor = editorRefs.current[`${activeGroupId}-${activeFile}`];
      if (!editor?.getModel()) return;
      const content = editor.getValue();
      updateFile(activeFile, content);
      if (isCodeFile(activeFile)) handleDownloadFile(activeFile, content);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeGroupId, activeFile, updateFile, handleDownloadFile, canAdmin, adminTab, fileDialog]);

  function askRecommendation(text, groupId) {
    setRecommendationSuggestion({ text });
    handleOpenFile("옜다추천.ai", groupId);
    setMobileView("code");
  }

  const handleEditorChange = (value, filename) => {
    if (value === undefined) return;
    if (value !== files[filename]) markEdited(filename);
    updateFile(filename, value);
    if (filename === "style.css") applyCSSVariables(value);
  };

  const handleEditorMount = useCallback((editor, groupId, filename) => {
    const editorKey = `${groupId}-${filename}`;
    editorRefs.current[editorKey] = editor;
    editor.onDidDispose(() => {
      if (editorRefs.current[editorKey] === editor) delete editorRefs.current[editorKey];
      if (editorRefs.current[groupId] === editor) delete editorRefs.current[groupId];
    });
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

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLoginError("");
    try {
      const response = await fetch("/api/auth/session", {
        method: "DELETE", headers: { "X-Member-Id": account.id }, signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error();
      setAccount(null);
      notifySessionChange();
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
    handleOpenFile("옜다힌트.ai");
    setMobileView("code");
  }

  const handleThemeToggle = () => {
    const nextMode = themeMode === 'custom' ? loadLastKnownTheme() : themeMode === 'dark' ? 'light' : 'dark';
    updateFile("style.css", themeTemplates[nextMode] || themeTemplates.dark);
  };

  function openMobileCode() {
    leaveAdminTab();
    if (!runnableLanguages.includes(language)) handleOpenFile(lastCodeFile);
    setMobileView("code");
  }

  const mobileCodeOpen = editorGroups.some(group => group.tabs.includes(lastCodeFile));
  const split = wide && mobileView === "code" && !adminActive && (chatActive || recommendationActive) && mobileCodeOpen;

  function openMobileAssistant(filename) {
    if (wide && !mobileCodeOpen) handleOpenFile(lastCodeFile);
    handleOpenFile(filename);
    setMobileView("code");
  }

  function openMobileOutput() {
    if (isTerminalCollapsed) handleTerminalCollapse(false);
    setMobileView("output");
  }

  function runOrStop() {
    if (activeRun) return runner.stop();
    if (runUnavailableReason) return;
    openMobileOutput();
    if (!cases.length) return testPanel.current?.openForm();
    tests.runAll();
  }

  // Handle a public guide link once, after tabs and any pending edits have been restored.
  const followGuide = useEffectEvent(() => {
    const action = window.location.hash.slice(1);
    const actions = {
      problem: () => workspaceRef.current?.querySelector(".workspace-titlebar input")?.focus(),
      "ai-hint": () => openMobileAssistant("옜다힌트.ai"),
      recommendation: () => openMobileAssistant("옜다추천.ai"),
      "test-cases": openMobileOutput,
      "ai-review": openMobileOutput,
      "mock-exam": () => document.getElementById("open-mock-exam")?.click(),
      learning: () => {
        if (account) learning.open();
        else {
          setLoginError("내 학습은 solved.ac 로그인 후 더보기에서 열 수 있어요.");
          workspaceRef.current?.querySelector(".workspace-profile .solved-ac-login")?.focus();
        }
      },
    };
    if (!Object.hasOwn(actions, action)) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (!document.querySelector("dialog[open]") && !adminVisible) actions[action]();
  });
  useEffect(() => {
    if (workspaceReady) followGuide();
  }, [workspaceReady]);

  const runShortcut = useEffectEvent(event => {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey ||
      event.isComposing || fileDialog || adminVisible || document.querySelector('dialog[open], [role="dialog"]')) return;
    if (!workspaceRef.current?.contains(event.target) && event.target !== document.body) return;
    if (!event.target.closest(".monaco-editor") && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) runOrStop();
  });
  useEffect(() => {
    const handle = event => runShortcut(event);
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, []);

  const goalWidget = account && learning.goals.widget && (
    <div className="workspace-goal-widget">
      <GoalWidget settings={learning.goals.settings} progress={learning.goals.progress}
        onOpen={() => learning.open("goals")} />
    </div>
  );

  return (
    <div ref={workspaceRef} className="workspace" data-mobile-view={mobileView} data-admin-active={adminVisible}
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
      <TitleBar tools={tools} setTools={setTools} setArchiveSlot={setArchiveSlot} mobile={isMobile}
        styleCss={styleCss}
        onOpenLearning={() => learning.open()}
        learningPending={Boolean(learning.failed || learning.pending)}
        problemNumber={problemNumber}
        onProblemNumberChange={setProblemNumber}
        onLoadProblem={handleLoadProblem}
        onCopyCode={handleCopyCode}
        codeAvailable={Boolean(runCode.trim())}
        isLoadingProblem={loadingSubmittedProblem}
        currentProblemNumber={currentProblemNumber}
        account={account}
        dailyUsage={dailyUsage}
        profileTier={profile.info?.tier}
        loginAvailable={loginAvailable}
        onLogout={handleLogout}
        logoutMessage={logoutMessage} setLogoutMessage={setLogoutMessage}
        isLoggingOut={isLoggingOut}
        onOpenProfile={() => learning.open("profile")}
      />
      {isMobile && goalWidget}
      {account && <LearningHub learning={learning} member={account} dailyUsage={dailyUsage}
        profile={profile} onRecommend={text => askRecommendation(text, activeGroupId)}
        onGoalAction={kind => kind === "recommend" ? openMobileAssistant("옜다추천.ai") : openMobileCode()}
        onDownload={handleDownloadFile} onOpenProblem={id => loadProblem(id, true)} problemError={problemLoadError} />}
      {(problemLoadError || loginError) && (
        <div className="workspace-notices" role="status">
          {problemLoadError && <p>{problemLoadError}</p>}
          {loginError && <p>{loginError}{!account && loginAvailable && loginError === loginErrors.cancelled &&
            <> <a href="/api/auth/solved-ac?purpose=profile">풀이 기록 연결 없이 로그인</a></>}
            {' '}<button type="button" aria-label="로그인 안내 닫기" onClick={() => setLoginError("")}>닫기</button>
          </p>}
        </div>
      )}

      {copyNotice && (
        <div className="workspace-notices" role="status">
          <p>{copyNotice.text} <button type="button" onClick={() => setCopyNotice(null)}>닫기</button></p>
          {copyNotice.fallbackCode && <textarea aria-label="복사할 코드" readOnly value={copyNotice.fallbackCode} onFocus={event => event.target.select()} />}
        </div>
      )}
      {workspaceReady && (
        <WorkspaceRecovery sync={sync} loginAvailable={loginAvailable} key={account?.id ?? 'guest'} tools={tools} archiveSlot={archiveSlot} storage={storage} memberId={account?.id} snapshot={snapshot}
          onDownload={downloadWorkspace} onImportBrowser={onImportBrowser}
          onProblem={id => loadProblem(id, true)} loading={isLoadingProblem} />
      )}
      <nav className="workspace-mobile-nav" aria-label="작업공간">
        <button type="button" onClick={() => setMobileView("problem")} aria-pressed={mobileView === "problem"}>문제</button>
        <button type="button" onClick={openMobileCode} aria-pressed={mobileView === "code" && !adminActive && !chatActive && !recommendationActive}>코드</button>
        <button type="button" onClick={openMobileOutput} aria-pressed={mobileView === "output"}>실행 결과</button>
        <button type="button" onClick={() => openMobileAssistant("옜다힌트.ai")}
          aria-pressed={mobileView === "code" && !adminActive && chatActive}>힌트</button>
        <button type="button" onClick={() => openMobileAssistant("옜다추천.ai")}
          aria-pressed={mobileView === "code" && !adminActive && recommendationActive}>추천</button>
        {((mobileView === "code" && !adminActive) || (runPhase && mobileView !== "output")) && <button type="button" className="mobile-run"
          onClick={runOrStop} disabled={!runPhase && Boolean(runUnavailableReason)}
          title={runUnavailableReason || runFilename}>{runPhase ? "중지" : "실행"}</button>}
      </nav>
      {isMobile && (
        <section className="workspace-mobile-problem" aria-label="백준 문제" hidden={mobileView !== "problem"}>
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
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "5px 10px",
              fontSize: "11px",
              fontWeight: 600,
              textTransform: "uppercase",
              color: "var(--color-text-primary)",
              borderBottom: "1px solid var(--color-border-default)",
            }}
          >
            Explorer
            {workspaceReady && <FileActions create onAction={openFileDialog} />}
          </div>
          <FileExplorer
            files={files}
            currentFile={adminActive ? adminTabId : currentFile}
            canAdmin={canAdmin}
            onFileClick={handleOpenFile}
            onAction={workspaceReady ? openFileDialog : undefined}
            currentThemeMode={themeMode}
            onThemeToggle={handleThemeToggle}
          />
          {!isMobile && goalWidget}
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
          {fileDialog && <FileDialog {...fileDialog} scope={String(account?.id ?? "guest")}
            files={files} onClose={() => setFileDialog(null)} onApply={applyFileChange} />}
          <div className="workspace-mobile-file" data-assistant={!adminActive && (chatActive || recommendationActive)}>
            <select aria-label="파일" style={{ flex: 1, minWidth: 0 }} value={adminActive ? adminTabId : activeFile || ""} onChange={event => handleOpenFile(event.target.value)}>
              {activeFile && !Object.hasOwn(files, activeFile) && <option value={activeFile}>{activeFile}</option>}
              {Object.keys(files).filter(file => file !== "input.txt").map(file => <option key={file}>{file}</option>)}
              {canAdmin && <option value={adminTabId}>{adminTabLabel}</option>}
            </select>
            {!adminActive && !chatActive && !recommendationActive && <button type="button" className="mobile-copy"
              onClick={handleCopyCode} disabled={!runCode.trim()}>코드 복사</button>}
            {!adminTab && openTabs.length === 1 && <button type="button" className="mobile-close"
              aria-label={activeFile + " 탭 닫기"} onClick={event => handleCloseTab(activeFile, event, activeGroupId)}>×</button>}
            {workspaceReady && <FileActions create filename={adminActive ? undefined : activeFile} onAction={openFileDialog} />}
          </div>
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
                  singleMobileTab={isMobile && !adminTab && openTabs.length === 1}
                  onMobileCursorChange={isMobile ? setCursorPosition : undefined}
                  mobileSideFile={split ? lastCodeFile : undefined}
                  account={account}
                  loginAvailable={loginAvailable}
                  isLoadingProfile={profile.loading}
                  currentProblemNumber={currentProblemNumber}
                  problemInfo={problemInfo}
                  onOpenProblem={() => openProblemPreview(group.id)}
                  onLoadRecommendedProblem={id => !isLoadingProblem && loadProblem(id, true, group.id)}
                  onAskRecommendation={text => askRecommendation(text, group.id)}
                  recommendationSuggestion={recommendationSuggestion}
                  recommendationConnection={recommendationConnection}
                  isLoadingProblem={isLoadingProblem}
                  chatAvailable={chatAvailable}
                  groupVisible={!adminActive && (!isMobile || (mobileView === "code" && activeGroupId === group.id))}
                  codeLanguage={codeLanguage}
                  currentCode={target}
                  lastExecution={selectChatExecution(target, null, tests.batchExecution, batchResults)}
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

          <EditorPet key={account?.id ?? "guest"} memberId={account?.id} tools={tools?.pet} profile={profile} logoutMessage={logoutMessage}
            onSyncStatus={setPetSync} refreshKey={petRefresh}
            studyDay={learning.studyDay} external={learning.external}
            mobile={isMobile} visible={!adminVisible && !isTerminalCollapsed && (!isMobile || mobileView === "output")}
            running={activeRun?.kind === "batch"} results={tests.panel.results} target={target} />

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
              onRecordMistake={learning.recordMistake}
              environment={activeRun?.environment ??
                (runnableLanguages.includes(runLanguage) ? (runLanguage === "python" ? "python" : "remote") : null)}
              runPhase={runPhase}
              runUnavailableReason={runUnavailableReason}
              onRunCode={runOrStop}
              evaluation={{ accountId: account?.id, problem: problemInfo, execution: evaluationExecution,
                recheckTarget: !canEvaluate && !batchUnavailable ? target : null, running: Boolean(runPhase),
                batchResults, cases, caseCount: cases.length, onAddCounterexample: addCase, onRunCounterexample: tests.runCounterexample,
                onStopCounterexample: activeRun?.kind === "counterexample" ? runner.stop : undefined,
                unavailableReason: evaluationUnavailableReason, dailyUsage }}
              isCollapsed={isTerminalCollapsed}
              onCollapseChange={handleTerminalCollapse}
              filename={runFilename}
            >
              <TestCasePanel ref={testPanel} key={problemId} {...tests.panel} onAdd={addCase} onRemove={removeCase}
                filename={runFilename} legacyInput={hasDraft ? legacyInput : undefined} recordable={recordable}
                onAskHint={chatAvailable && problemInfo ? (row, number) => prepareExampleHint({
                  ...row, number, problemId, filename: target.filename, code: target.code,
                }) : undefined}
                onRecord={id => learning.recordMistake(reviewAttempt(problemInfo, tests.batchExecution.run, recordable.get(id)))} />
            </OutputPanel>
          </div>
        </div>
      </div>

      <StatusBar cursorPosition={cursorPosition} language={split ? codeLanguage : language}
        filename={split ? lastCodeFile : adminVisible ? adminTabId : activeFile} />
    </div>
  );
}
