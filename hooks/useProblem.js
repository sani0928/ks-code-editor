"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getProblemPreviewFilename, getProfilePreviewFilename } from "../lib/fileManager.js";
import { inputForProblem } from "../lib/workspaceInput.js";
import { skeletonCodes } from "../constants/skeletonCode.js";
import { normalizeWorkspace, switchSolution } from "../lib/workspaceSnapshot.js";
import { restoreSolutionFiles, reconcileSolutionTabs } from "../lib/workspaceFiles.js";
import {
  clearLegacyProfile, loadProblemInfo, loadProblemNumber, loadProfileInfo, loadProfilePreviewFilename,
  loadUserId, saveProfilePreviewFilename,
} from "../lib/storage.js";

export const profilePlaceholder = "profile.html";

async function fetchProblem(problemId, signal) {
  const response = await fetch("/api/crawl-problem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ problemId }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || "정보를 불러오지 못했습니다.");
  return data;
}

// 문제와 프로필이 같은 이름의 미리보기를 만들 수 있어 두 파일명을 함께 관리합니다.
export function useProblem({
  initial, account, setAccount, setLoginError, files, setFiles, isInitialized, latestSnapshot,
  installPreview, handleOpenFile, activeGroupId, onShowPreview, onProblemSelected, onRestored, setEditorLayout,
}) {
  const [problemNumber, setProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [currentProblemNumber, setCurrentProblemNumber] = useState(initial?.problem?.problemId ?? "");
  const [problemInfo, setProblemInfo] = useState(initial?.problem ?? null);
  const [inputState, setInputState] = useState(initial?.inputState);
  const [solutions, setSolutions] = useState(initial?.solutions ?? {});
  const [restoredTarget, setRestoredTarget] = useState(null);
  const [profileInfo, setProfileInfo] = useState(null);
  const previewNames = useRef({ profile: profilePlaceholder, problem: "problem.html" });
  const profileFilename = profileInfo?.filename ?? profilePlaceholder;
  const [problemLoadError, setProblemLoadError] = useState("");
  const [profileLoadError, setProfileLoadError] = useState("");
  const restoredWorkspace = useRef(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const problemRequest = useRef(null);
  const [problemHtmlViewMode, setProblemHtmlViewMode] = useState(true);
  const [profileHtmlViewMode, setProfileHtmlViewMode] = useState(true);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const profileRequest = useRef(null);
  const restoredProfileAccount = useRef(undefined);
  const problemHtml = problemInfo ? files[problemInfo.filename] ?? problemInfo.previewHtml : null;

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
    }
  }, [account, initial]);

  useEffect(() => () => {
    problemRequest.current?.abort();
    profileRequest.current?.abort();
  }, []);

  async function loadProblem(value, open, groupId = activeGroupId) {
    const id = String(value).trim();
    if (!id) return;
    problemRequest.current?.abort();
    const controller = new AbortController();
    problemRequest.current = controller;
    setPendingId(id);
    setProblemLoadError("");
    try {
      const { problemInfo: data, problemHtml } = await fetchProblem(id, controller.signal);
      if (controller.signal.aborted) return;
      // 조회 도중 편집한 코드와 입력을 포함한 최신 저장본으로 풀이를 교체합니다.
      const current = latestSnapshot.current;
      const filename = getProblemPreviewFilename(data, previewNames.current.profile);
      const record = { ...data, filename, previewHtml: problemHtml };
      if (String(data.problemId) !== id || !normalizeWorkspace({ files: {}, problem: record })) {
        throw new Error("문제 형식을 확인할 수 없어 현재 작업을 유지합니다.");
      }
      let initialInput;
      if (open && current && String(data.problemId) !== current.problem?.problemId) {
        const next = switchSolution(current, String(data.problemId));
        const input = inputForProblem(current, data, skeletonCodes["input.txt"]);
        initialInput = input.text;
        setInputState(input.inputState);
        setRestoredTarget(current.solutions[id]?.lastCodeFile ?? null);
        setSolutions(next.solutions);
        if (next.restored && current.problem) {
          const restored = restoreSolutionFiles(current.files, next.restored);
          setFiles(previous => restoreSolutionFiles(previous, next.restored));
          setEditorLayout?.(layout => reconcileSolutionTabs(layout, restored));
        } else if (next.restored) {
          // 문제 번호가 없는 구버전 작업은 다른 보관본이 없으므로 기존 파일도 유지합니다.
          setFiles(previous => ({ ...previous, ...next.restored }));
        }
      }
      const previousFilename = previewNames.current.problem;
      previewNames.current.problem = filename;
      installPreview({
        filename, html: problemHtml, previousFilename, open, groupId,
        placeholderFilename: files["problem.html"] === "" ? "problem.html" : undefined,
        initialInput,
      });
      setCurrentProblemNumber(id);
      setProblemInfo(record);
      if (open) {
        setProblemNumber(draft => draft === problemNumber ? id : draft);
        setProblemHtmlViewMode(true);
        onProblemSelected();
        onShowPreview("problem");
      }
      return true;
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblemLoadError(error.name === "TimeoutError" ? "백준 응답 시간이 초과되었습니다. 다시 시도해 주세요." : error.message);
    } finally {
      if (problemRequest.current === controller) {
        problemRequest.current = null;
        setPendingId(null);
      }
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
      if (open) onShowPreview("code");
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
    onRestored();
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
    if (id && id !== pendingId) return loadProblem(id, true);
  };

  const handleLoadProfile = () => {
    if (!account || isLoadingProfile) return;
    if (profileInfo?.tierNumber == null) return loadProfile(true);
    handleOpenFile(profileFilename);
    onShowPreview("code");
  };

  function openProblemPreview(groupId) {
    if (!problemInfo?.filename) return;
    handleOpenFile(problemInfo.filename, groupId);
    setProblemHtmlViewMode(true);
    onShowPreview("code");
  }

  const handleTabDoubleClick = (filename) => {
    if (filename === profileFilename) {
      setProfileHtmlViewMode(!profileHtmlViewMode);
    } else if (filename && filename.endsWith(".html")) {
      setProblemHtmlViewMode(!problemHtmlViewMode);
    }
  };

  return {
    workspaceReady, solutions, inputState, setInputState, restoredTarget, problemInfo, problemHtml, problemHtmlViewMode, problemLoadError, loadProblem,
    problemNumber, setProblemNumber, currentProblemNumber, isLoadingProblem: pendingId !== null,
    loadingSubmittedProblem: pendingId === problemNumber.trim(), handleLoadProblem, openProblemPreview,
    profileInfo, profileFilename, profileHtmlViewMode, profileLoadError, isLoadingProfile, handleLoadProfile,
    handleTabDoubleClick,
  };
}
