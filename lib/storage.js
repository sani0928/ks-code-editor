/**
 * localStorage 유틸리티 함수
 */

import { isCodeFile } from './fileManager.js';
import { isHintStage, recentMessages } from './chatHints.js';
import { isCodeEvaluationResult, perfectEvaluationComment } from './codeEvaluation.js';
import { isProblemId, readSearch } from './recommendationSearch.js';

const STORAGE_KEYS = {
  THEME: 'kscode_theme',
  THEME_MODE: 'kscode_theme_mode',
  LAST_KNOWN_THEME: 'kscode_last_known_theme',
  PROBLEM_NUMBER: 'kscode_problem_number',
  USER_ID: 'kscode_user_id',
  PROFILE_PREVIEW_FILENAME: 'kscode_profile_preview_filename',
  FILES: 'kscode_files',
  CURRENT_FILE: 'kscode_current_file',
  OPEN_TABS: 'kscode_open_tabs',
  EDITOR_GROUPS: 'kscode_editor_groups',
  ACTIVE_GROUP_ID: 'kscode_active_group_id',
  MUSIC: 'kscode_music',
  PROBLEM_INFO: 'kscode_problem_info',
  PROFILE_INFO: 'kscode_profile_info',
  CHATBOT_MESSAGES: 'kscode_chatbot_messages',
  RECOMMENDATION_MESSAGES: 'kscode_recommendation_messages',
  CODE_EVALUATION: 'kscode_code_evaluation',
};

/**
 * localStorage 에러 핸들러
 * @param {Error} error - 에러 객체
 * @param {string} operation - 작업 설명
 */
function handleStorageError(error, operation) {
  console.error(`${operation} 실패:`, error);
}

/**
 * localStorage 래퍼 함수
 * @param {Function} operation - 실행할 localStorage 작업
 * @param {string} operationName - 작업 이름
 * @returns {*} 작업 결과
 */
function localStorageWrapper(operation, operationName) {
  try {
    return operation();
  } catch (error) {
    handleStorageError(error, operationName);
    return null;
  }
}

/**
 * 테마 저장
 * @param {string} theme - CSS 테마 내용
 */
export function saveTheme(theme) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  }, '테마 저장');
}

/**
 * 테마 로드
 * @returns {string|null} 저장된 테마 또는 null
 */
export function loadTheme() {
  return localStorageWrapper(() => {
    return localStorage.getItem(STORAGE_KEYS.THEME);
  }, '테마 로드');
}

/**
 * 테마 모드 저장
 * @param {string} themeMode - 테마 모드 ('dark', 'light', 'custom')
 */
export function saveThemeMode(themeMode) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE, themeMode);
  }, '테마 모드 저장');
}

/**
 * 테마 모드 로드
 * @returns {string} 저장된 테마 모드 또는 'dark' (기본값)
 */
export function loadThemeMode() {
  return localStorageWrapper(() => {
    return localStorage.getItem(STORAGE_KEYS.THEME_MODE) || 'dark';
  }, '테마 모드 로드');
}

/**
 * 마지막으로 알려진 테마 저장 (Custom 전에 Dark 또는 Light였던 것)
 * @param {string} theme - 테마 ('dark' 또는 'light')
 */
export function saveLastKnownTheme(theme) {
  localStorageWrapper(() => {
    if (theme === 'dark' || theme === 'light') {
      localStorage.setItem(STORAGE_KEYS.LAST_KNOWN_THEME, theme);
    }
  }, '마지막 테마 저장');
}

/**
 * 마지막으로 알려진 테마 로드
 * @returns {string} 저장된 마지막 테마 또는 'dark' (기본값)
 */
export function loadLastKnownTheme() {
  return localStorageWrapper(() => {
    return localStorage.getItem(STORAGE_KEYS.LAST_KNOWN_THEME) || 'dark';
  }, '마지막 테마 로드');
}

/**
 * 문제 번호 저장
 * @param {string} problemNumber - 문제 번호
 */
export function saveProblemNumber(problemNumber) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.PROBLEM_NUMBER, problemNumber);
  }, '문제 번호 저장');
}

/**
 * 문제 번호 로드
 * @returns {string|null} 저장된 문제 번호 또는 null
 */
export function loadProblemNumber() {
  return localStorageWrapper(() => {
    return localStorage.getItem(STORAGE_KEYS.PROBLEM_NUMBER);
  }, '문제 번호 로드');
}

/**
 * 작성한 코드와 실행 입력 저장
 * @param {Object} files - 파일 객체
 */
export function saveFiles(files) {
  localStorageWrapper(() => {
    const codeFiles = {};
    Object.keys(files).forEach(filename => {
      if (isCodeFile(filename) || filename === 'input.txt') {
        codeFiles[filename] = files[filename];
      }
    });
    if (Object.keys(codeFiles).length > 0) {
      const serialized = JSON.stringify(codeFiles);
      if (localStorage.getItem(STORAGE_KEYS.FILES) === serialized) return;
      localStorage.setItem(STORAGE_KEYS.FILES, serialized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('localStorageChange', {
          detail: { key: STORAGE_KEYS.FILES }
        }));
      }
    }
  }, '파일 저장');
}

/**
 * 파일들 로드
 * @returns {Object|null} 저장된 파일 객체 또는 null
 */
export function loadFiles() {
  return localStorageWrapper(() => {
    const files = localStorage.getItem(STORAGE_KEYS.FILES);
    if (!files) return null;
    return Object.fromEntries(Object.entries(JSON.parse(files)).filter(([name]) => !name.endsWith('.html')));
  }, '파일 로드');
}

/**
 * 현재 파일 저장
 * @param {string} filename - 현재 파일명
 */
export function saveCurrentFile(filename) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.CURRENT_FILE, filename);
  }, '현재 파일 저장');
}

/**
 * 현재 파일 로드
 * @returns {string|null} 저장된 현재 파일명 또는 null
 */
export function loadCurrentFile() {
  return localStorageWrapper(() => {
    return localStorage.getItem(STORAGE_KEYS.CURRENT_FILE);
  }, '현재 파일 로드');
}

/**
 * 열린 탭들 저장
 * @param {string[]} tabs - 탭 배열
 */
export function saveOpenTabs(tabs) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.OPEN_TABS, JSON.stringify(tabs));
  }, '열린 탭 저장');
}

/**
 * 열린 탭들 로드
 * @returns {string[]|null} 저장된 탭 배열 또는 null
 */
export function loadOpenTabs() {
  return localStorageWrapper(() => {
    const tabs = localStorage.getItem(STORAGE_KEYS.OPEN_TABS);
    return tabs ? JSON.parse(tabs) : null;
  }, '열린 탭 로드');
}

/**
 * 에디터 그룹 저장
 * @param {Array} groups - 에디터 그룹 배열
 */
export function saveEditorGroups(groups) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.EDITOR_GROUPS, JSON.stringify(groups));
  }, '에디터 그룹 저장');
}

/**
 * 에디터 그룹 로드
 * @returns {Array|null} 저장된 에디터 그룹 배열 또는 null
 */
export function loadEditorGroups() {
  return localStorageWrapper(() => {
    const groups = localStorage.getItem(STORAGE_KEYS.EDITOR_GROUPS);
    return groups ? JSON.parse(groups) : null;
  }, '에디터 그룹 로드');
}

/**
 * 활성 그룹 ID 저장
 * @param {number} groupId - 활성 그룹 ID
 */
export function saveActiveGroupId(groupId) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_GROUP_ID, String(groupId));
  }, '활성 그룹 ID 저장');
}

/**
 * 활성 그룹 ID 로드
 * @returns {number|null} 저장된 활성 그룹 ID 또는 null
 */
export function loadActiveGroupId() {
  return localStorageWrapper(() => {
    const id = localStorage.getItem(STORAGE_KEYS.ACTIVE_GROUP_ID);
    return id ? parseInt(id, 10) : null;
  }, '활성 그룹 ID 로드');
}

/**
 * 음악 상태 저장
 * @param {number} trackIndex - 현재 트랙 인덱스
 * @param {boolean} enabled - 사용자가 선택한 재생 여부
 */
export function saveMusicState(trackIndex, enabled) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.MUSIC, JSON.stringify({ trackIndex, enabled }));
  }, '음악 상태 저장');
}

/**
 * 음악 상태 로드
 * @returns {{ trackIndex: number, enabled: boolean }|null} 저장된 음악 상태 또는 null
 */
export function loadMusicState() {
  return localStorageWrapper(() => {
    const musicState = localStorage.getItem(STORAGE_KEYS.MUSIC);
    if (musicState) {
      const parsed = JSON.parse(musicState);
      return {
        trackIndex: typeof parsed.trackIndex === 'number' ? parsed.trackIndex : 0,
        enabled: parsed.enabled !== false,
      };
    }
    return null;
  }, '음악 상태 로드');
}

/**
 * 문제 정보 저장
 * @param {Object} problemInfo - 문제 정보 객체
 */
export function saveProblemInfo(problemInfo) {
  localStorageWrapper(() => {
    localStorage.setItem(STORAGE_KEYS.PROBLEM_INFO, JSON.stringify(problemInfo));
  }, '문제 정보 저장');
}

/**
 * 문제 정보 로드
 * @returns {Object|null} 저장된 문제 정보 또는 null
 */
export function loadProblemInfo() {
  return localStorageWrapper(() => {
    const problem = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROBLEM_INFO));
    if (!problem || (problem.filename != null && (typeof problem.filename !== 'string' || !problem.filename.endsWith('.html')))) return null;
    // Some local versions stored edits alongside code instead of in previewHtml.
    const source = JSON.parse(localStorage.getItem(STORAGE_KEYS.FILES))?.[problem.filename];
    return typeof source === 'string' ? { ...problem, previewHtml: source } : problem;
  }, '문제 정보 로드');
}

export function clearLegacyProfile() {
  localStorageWrapper(() => {
    localStorage.removeItem(STORAGE_KEYS.USER_ID);
    localStorage.removeItem(STORAGE_KEYS.PROFILE_INFO);
    localStorage.removeItem(STORAGE_KEYS.PROFILE_PREVIEW_FILENAME);
  }, '이전 프로필 정보 정리');
}

const chatListeners = new Map();

export function watchChat(memberId, kind, mode, listener) {
  const channel = [memberId, kind, mode].join(':');
  const listeners = chatListeners.get(channel) ?? new Set();
  chatListeners.set(channel, listeners);
  listeners.add(listener);
  function refresh(event) {
    if (event.key === null) return listener();
    if (kind === 'recommendations') {
      if (event.key === recommendationKey(memberId)) listener();
    } else if (event.key.startsWith(chatbotPrefix(memberId))) {
      listener(event.key.slice(chatbotPrefix(memberId).length));
    }
  }
  if (mode === 'restore' && typeof window !== 'undefined') window.addEventListener('storage', refresh);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) chatListeners.delete(channel);
    if (mode === 'restore' && typeof window !== 'undefined') window.removeEventListener('storage', refresh);
  };
}

function notifyChat(memberId, kind, mode) {
  for (const listener of chatListeners.get([memberId, kind, mode].join(':')) ?? []) listener();
}

function chatbotPrefix(memberId) {
  return `${STORAGE_KEYS.CHATBOT_MESSAGES}:member:${memberId}:`;
}

function readChatbotThread(key) {
  const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (Array.isArray(stored)) return { messages: stored, draft: '', title: '', updatedAt: 0 };
  return {
    messages: Array.isArray(stored?.messages) ? stored.messages : [],
    draft: typeof stored?.draft === 'string' ? stored.draft.slice(0, 2000) : '',
    draftStage: isHintStage(stored?.draftStage) ? stored.draftStage : 5,
    hintStage: isHintStage(stored?.hintStage) ? stored.hintStage : 1,
    title: typeof stored?.title === 'string' ? stored.title : '',
    updatedAt: Number.isFinite(stored?.updatedAt) ? stored.updatedAt : 0,
  };
}

function syncedThread(id, thread) {
  const { messages, title = '', hintStage = 1, updatedAt = 0 } = thread;
  const history = recentMessages(messages);
  if (!history.length && hintStage === 1) return null;
  return { id, messages: history, title, hintStage, updatedAt };
}

export function saveChatbotThread(memberId, problemId, { messages, draft, title, hintStage = 1, draftStage = hintStage }) {
  localStorageWrapper(() => {
    const key = chatbotPrefix(memberId) + problemId;
    const previous = readChatbotThread(key);
    const next = { messages, draft, title: title ?? previous.title, hintStage, draftStage, updatedAt: previous.updatedAt };
    // Editing a draft must not change the synced timestamp or start a network request.
    const edited = JSON.stringify(syncedThread(problemId, previous)) !== JSON.stringify(syncedThread(problemId, next));
    if (edited || !previous.updatedAt && !syncedThread(problemId, next)) next.updatedAt = Date.now();
    if (messages.length || draft.trim() || hintStage > 1) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
    if (edited) {
      if (!messages.length && hintStage === 1) localStorage.setItem(chatbotPrefix(memberId) + 'empty', '1');
      notifyChat(memberId, 'hints', 'edit');
    }
  }, '챗봇 대화 저장');
}

function localThreads(memberId) {
  const prefix = chatbotPrefix(memberId);
  const threads = new Map();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (id === 'general' || isProblemId(id)) threads.set(id, readChatbotThread(key));
  }
  return threads;
}

export function readHintHistory(memberId) {
  const threads = Array.from(localThreads(memberId), ([id, thread]) => syncedThread(id, thread)).filter(Boolean);
  threads.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  return threads.length || localStorage.getItem(chatbotPrefix(memberId) + 'empty') ? threads : null;
}

export function restoreHintHistory(memberId, history) {
  const prefix = chatbotPrefix(memberId);
  const local = localThreads(memberId);
  const changes = new Map();
  for (const { id, ...thread } of history) {
    const previous = local.get(id);
    changes.set(prefix + id, JSON.stringify({ ...thread, draft: previous?.draft ?? '', draftStage: previous?.draftStage ?? 5 }));
    local.delete(id);
  }
  for (const [id, thread] of local) {
    changes.set(prefix + id, thread.draft ? JSON.stringify({ ...thread, messages: [], hintStage: 1 }) : null);
  }
  if (!history.length) changes.set(prefix + 'empty', '1');
  const originals = new Map();
  try {
    for (const [key, value] of changes) {
      const before = localStorage.getItem(key);
      if (value === before) continue;
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      originals.set(key, before);
    }
  } catch (error) {
    for (const [key, value] of [...originals].reverse()) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
    throw error;
  }
  notifyChat(memberId, 'hints', 'restore');
}

export function loadChatbotThread(memberId, problemId) {
  return localStorageWrapper(() => readChatbotThread(chatbotPrefix(memberId) + problemId), '챗봇 대화 로드');
}

export function listChatbotThreads(memberId) {
  return localStorageWrapper(() => {
    const prefix = chatbotPrefix(memberId);
    const threads = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (!/^(general|[1-9]\d{0,8})$/.test(id)) continue;
      try {
        const { messages, draft, title, updatedAt } = readChatbotThread(key);
        if (messages.length || draft.trim()) threads.push({ id, title, updatedAt });
      } catch {
        // A damaged entry should not hide the other saved conversations.
      }
    }
    return threads.sort((first, second) => second.updatedAt - first.updatedAt);
  }, '챗봇 대화 목록 로드') ?? [];
}

export function recommendationHistory(messages) {
  if (!Array.isArray(messages)) return [];
  const recent = messages.slice(-40).filter(message =>
    ['user', 'assistant'].includes(message?.role) && typeof message.text === 'string' && message.text.trim()
  );
  return recent.map((message, index) => ({
    role: message.role,
    text: message.text.slice(0, 1500),
    ...(index === recent.length - 1 && Array.isArray(message.seen) && { seen: message.seen.filter(isProblemId).slice(-1500) }),
    search: readSearch(message.search),
    scope: typeof message.scope === 'string' ? message.scope.slice(0, 300) : undefined,
    basis: typeof message.basis === 'string' ? message.basis.slice(0, 80) : undefined,
    problems: Array.isArray(message.problems) ? message.problems.slice(0, 5).flatMap(problem => {
      if (typeof problem?.id !== 'string' || !/^[1-9]\d{0,8}$/.test(problem.id) || typeof problem.title !== 'string') return [];
      return [{
        id: problem.id, title: problem.title.slice(0, 180),
        tier: typeof problem.tier === 'string' ? problem.tier.slice(0, 40) : '',
        reason: typeof problem.reason === 'string' ? problem.reason.slice(0, 300) : '',
        ...(['쉬움', '적정', '도전'].includes(problem.group) && { group: problem.group }),
        status: [null, 'tried', 'partial', 'solved'].includes(problem.status) ? problem.status : undefined,
      }];
    }) : [],
    notice: typeof message.notice === 'string' ? message.notice.slice(0, 400) : undefined,
  }));
}

function recommendationKey(memberId) {
  return STORAGE_KEYS.RECOMMENDATION_MESSAGES + ':member:' + memberId;
}

export function saveRecommendationMessages(memberId, messages, revoked = false) {
  if (!memberId) return;
  localStorageWrapper(() => {
    const key = recommendationKey(memberId);
    const raw = JSON.stringify(recommendationHistory(messages));
    const edited = localStorage.getItem(key) !== raw;
    if (edited) localStorage.setItem(key, raw);
    if (revoked) localStorage.setItem(key + ':revoked', '1');
    else if (messages.length) localStorage.removeItem(key + ':revoked');
    if (edited && !revoked) notifyChat(memberId, 'recommendations', 'edit');
    if (revoked) notifyChat(memberId, 'recommendations', 'restore');
  }, '추천 대화 저장');
}

export function confirmRecommendationGrant(memberId) {
  localStorageWrapper(() => localStorage.removeItem(recommendationKey(memberId) + ':revoked'), '추천 재연결 확인');
}

export function readRecommendationHistory(memberId) {
  const key = recommendationKey(memberId);
  if (localStorage.getItem(key + ':revoked')) return [];
  const raw = localStorage.getItem(key);
  return raw == null ? null : recommendationHistory(JSON.parse(raw));
}

export function restoreRecommendationHistory(memberId, messages) {
  const key = recommendationKey(memberId);
  if (messages.length && localStorage.getItem(key + ':revoked')) throw new Error('풀이 기록 연결이 해제되었습니다.');
  localStorage.setItem(key, JSON.stringify(messages));
  notifyChat(memberId, 'recommendations', 'restore');
}

export function loadRecommendationMessages(memberId) {
  if (!memberId) return [];
  return localStorageWrapper(() => readRecommendationHistory(memberId), '추천 대화 로드') ?? [];
}

function evaluationStorageKey(memberId) {
  return `${STORAGE_KEYS.CODE_EVALUATION}:member:${memberId}`;
}

function readEvaluationCache(memberId) {
  const data = JSON.parse(localStorage.getItem(evaluationStorageKey(memberId)) ?? 'null');
  return Array.isArray(data) ? data.filter(entry => entry && typeof entry.key === 'string'
    && isCodeEvaluationResult(entry.result)).slice(0, 24) : [];
}

export function loadCodeEvaluation(memberId, key) {
  return localStorageWrapper(() => {
    const result = readEvaluationCache(memberId).find(entry => entry.key === key)?.result;
    if (result?.score === 100 && result.improvement === '더 개선할 부분이 안 보여요. ㄷㄷ') {
      return { ...result, improvement: perfectEvaluationComment(key) };
    }
    return result;
  }, '코드 평가 로드');
}

export function evaluationHistory(memberId, problemId, key) {
  return localStorageWrapper(() => {
    const entries = readEvaluationCache(memberId);
    const index = entries.findIndex(entry => entry.key === key);
    return entries.slice(index + 1).filter(entry => entry.problemId === String(problemId));
  }, '평가 이력') ?? [];
}

export function validEvaluations(entries) {
  return Array.isArray(entries) && entries.length <= 24 && entries.every(entry =>
    typeof entry?.key === 'string' && /^[a-f0-9]{64}$/.test(entry.key)
    && Object.keys(entry).every(field => ['key', 'result', 'problemId', 'at'].includes(field))
    && (entry.problemId === undefined || isProblemId(entry.problemId))
    && (entry.at === undefined || (Number.isSafeInteger(entry.at) && entry.at > 0))
    && isCodeEvaluationResult(entry.result))
    && new Set(entries.map(e => e.key)).size === entries.length;
}

export function evaluationAdapter(memberId) {
  const key = evaluationStorageKey(memberId);
  return {
    kind: 'evaluations',
    read() {
      const entries = readEvaluationCache(memberId);
      return entries.length ? entries : null;
    },
    apply(entries) {
      if (!validEvaluations(entries)) throw new Error('평가 형식 오류');
      localStorage.setItem(key, JSON.stringify(entries));
    },
    subscribe(callback) {
      const notify = event => { if (event.detail === key) callback(); };
      window.addEventListener('ks-evaluation', notify);
      return () => window.removeEventListener('ks-evaluation', notify);
    },
    summary: entries => '평가 ' + entries.length + '건' + (entries[0]?.problemId ? ' · 최근 ' + entries[0].problemId + '번' : ''),
  };
}

export function saveCodeEvaluation(memberId, key, result, problemId) {
  localStorageWrapper(() => {
    let entries;
    try {
      entries = readEvaluationCache(memberId);
    } catch {
      entries = [];
    }
    const entry = { key, result, at: Date.now(), ...(problemId && { problemId: String(problemId) }) };
    const next = [entry, ...entries.filter(entry => entry.key !== key)].slice(0, 24);
    localStorage.setItem(evaluationStorageKey(memberId), JSON.stringify(next));
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('ks-evaluation', { detail: evaluationStorageKey(memberId) }));
  }, '코드 평가 저장');
}
