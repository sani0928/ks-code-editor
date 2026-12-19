import { runnableLanguages } from './codeRunner.js';

export const historyLimit = 5;
export const examKey = scope => 'ks:mock-exam:v1:' + encodeURIComponent(scope);
const validId = id => typeof id === 'string' && /^[1-9]\d{0,8}$/.test(id);
const validMinutes = n => Number.isInteger(n) && n >= 1 && n <= 360;

export function parseExamIds(text) {
  const ids = text.trim().split(/[,\s]+/);
  if (ids.length > 10 || !ids.every(validId)) throw new Error('백준 문제 번호를 1개부터 10개까지 입력해 주세요.');
  if (new Set(ids).size !== ids.length) throw new Error('중복된 문제 번호를 지워 주세요.');
  return ids;
}

export async function loadExamProblem(id, signal) {
  const response = await fetch('/api/crawl-problem', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ problemId: id }), signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  const { success, problemInfo, problemHtml, error } = await response.json();
  if (!response.ok || !success || String(problemInfo?.problemId) !== id
    || typeof problemHtml !== 'string' || !problemHtml.trim()) {
    throw new Error(error || '문제 정보를 확인할 수 없습니다.');
  }
  return { problemInfo, problemHtml };
}

export function createExam({ ids, minutes, language, template, problems }, now = Date.now()) {
  if (!validMinutes(minutes) || !runnableLanguages.includes(language)) throw new Error('시간과 언어를 확인해 주세요.');
  return {
    id: crypto.randomUUID(), started: now, deadline: now + minutes * 60000, ended: null,
    language, template, index: 0,
    answers: ids.map(id => {
      const { title, sampleInputs } = problems.get(id).problemInfo;
      return { id, title: title || '', code: template, input: sampleInputs?.[0] ?? '', flagged: false };
    }),
  };
}

export function changedAnswers(review) {
  if (!review) return [];
  return review.answers.filter((answer, index) => {
    const original = review.originalAnswers[index];
    return answer.code !== original.code || answer.input !== original.input;
  });
}

export const written = (exam, answer) => Boolean(answer.code.trim() && answer.code !== exam.template);

export function remaining(exam, now) {
  const seconds = Math.max(0, Math.ceil((exam.deadline - now) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}

// 시간 확인과 답안 변경을 한 단계에서 처리해 비활성 탭의 늦은 이벤트도 차단합니다.
export function updateExam(exam, action, now) {
  if (exam.ended !== null) return exam;
  if (now >= exam.deadline || action.type === 'finish') {
    return { ...exam, ended: Math.max(exam.started, Math.min(now, exam.deadline)) };
  }
  if (action.type === 'select') return { ...exam, index: action.index };
  if (action.type !== 'edit' || exam.answers[exam.index].id !== action.id) return exam;
  const answers = [...exam.answers];
  answers[exam.index] = { ...answers[exam.index], ...action.patch };
  return { ...exam, answers };
}

function validExam(exam, index) {
  return typeof exam?.id === 'string' && Number.isSafeInteger(exam.started)
    && Number.isSafeInteger(exam.deadline) && validMinutes((exam.deadline - exam.started) / 60000)
    && (exam.ended === null ? index === 0
      : Number.isSafeInteger(exam.ended) && exam.ended >= exam.started && exam.ended <= exam.deadline)
    && runnableLanguages.includes(exam.language) && typeof exam.template === 'string'
    && Array.isArray(exam.answers) && exam.answers.length <= 10
    && Number.isInteger(exam.index) && exam.index >= 0 && exam.index < exam.answers.length
    && exam.answers.every(a => validId(a?.id) && typeof a.title === 'string'
      && typeof a.input === 'string' && typeof a.code === 'string' && typeof a.flagged === 'boolean')
    && new Set(exam.answers.map(a => a.id)).size === exam.answers.length;
}

export function readExams(storage, scope) {
  const raw = storage.getItem(examKey(scope));
  if (raw === null) return [];
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || !entries.every(validExam)) throw new Error('저장된 시험 형식을 확인해 주세요.');
  return entries;
}

export function validExams(entries) {
  return Array.isArray(entries) && entries.length <= historyLimit + Number(entries[0]?.ended === null)
    && entries.every(validExam) && new Set(entries.map(e => e.id)).size === entries.length;
}

export function examAdapter(memberId) {
  const key = examKey(memberId);
  return {
    kind: 'exams',
    read() {
      const entries = readExams(window.localStorage, memberId);
      return entries.length ? entries : null;
    },
    apply(entries) {
      if (!validExams(entries)) throw new Error('시험 형식 오류');
      // Keep the original deadline. useMockExam ends an expired attempt on hydration.
      window.localStorage.setItem(key, JSON.stringify(entries));
      window.dispatchEvent(new CustomEvent('ks-exam-restored', { detail: key }));
    },
    subscribe(listener) {
      const saved = event => { if (event.detail === key) listener(); };
      window.addEventListener('ks-exam-saved', saved);
      return () => window.removeEventListener('ks-exam-saved', saved);
    },
    summary(entries) {
      const exam = entries[0];
      return exam ? (exam.ended === null ? '진행 중' : '종료') + ' · ' +
        new Date(exam.started).toLocaleString('ko-KR') + ' · ' + exam.answers.map(a => a.id).join(', ') : '시험 없음';
    },
  };
}
