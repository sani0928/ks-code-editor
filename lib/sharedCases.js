import { counterexampleCase, duplicateInput, suggestedCase } from './codeEvaluation.js';
import { judgeCase } from './testBatch.js';

const fields = ['id', 'problemId', 'codeKey', 'origin', 'input', 'expected', 'reason', 'actual', 'at'];
const optionalOutput = s => s === null || (typeof s === 'string' && s.length <= 4000);

export function validSharedCases(entries) {
  return Array.isArray(entries) && entries.length <= 50 && entries.every(e =>
    typeof e?.id === 'string' && /^ai:[\da-f-]{36}$/.test(e.id)
    && typeof e.problemId === 'string' && /^[1-9]\d{0,8}$/.test(e.problemId)
    && typeof e.codeKey === 'string' && /^[a-f0-9]{64}$/.test(e.codeKey)
    && ['search', 'evaluation'].includes(e.origin) && Number.isSafeInteger(e.at) && e.at > 0
    && typeof e.input === 'string' && e.input.length <= 4000 && optionalOutput(e.expected)
    && typeof e.reason === 'string' && e.reason.length <= 300 && optionalOutput(e.actual)
    && Object.keys(e).every(k => fields.includes(k)))
    && new Set(entries.map(e => e.id)).size === entries.length;
}

export async function caseCodeKey({ language, code }) {
  const bytes = new TextEncoder().encode(JSON.stringify([language, code]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function sharedCaseAdapter(memberId) {
  const key = 'ks:counterexamples:v1:' + memberId;
  return {
    kind: 'counterexamples',
    read() {
      const entries = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (!validSharedCases(entries)) throw new Error('반례 목록을 읽지 못했어요.');
      return entries.length ? entries : null;
    },
    apply(entries) {
      if (!validSharedCases(entries)) throw new Error('반례 형식 오류');
      localStorage.setItem(key, JSON.stringify(entries));
      window.dispatchEvent(new CustomEvent('ks-counterexamples-view', { detail: key }));
    },
    subscribeView(callback) {
      const notify = event => { if (event.detail === key || event.key === key) callback(); };
      window.addEventListener('ks-counterexamples-view', notify);
      window.addEventListener('storage', notify);
      return () => {
        window.removeEventListener('ks-counterexamples-view', notify);
        window.removeEventListener('storage', notify);
      };
    },
    subscribe(callback) {
      const notify = event => { if (event.detail === key || event.key === key) callback(); };
      window.addEventListener('ks-counterexamples', notify);
      window.addEventListener('storage', notify);
      return () => {
        window.removeEventListener('ks-counterexamples', notify);
        window.removeEventListener('storage', notify);
      };
    },
    summary: entries => '반례 ' + entries.length + '건',
    save(entries) {
      this.apply(entries);
      window.dispatchEvent(new CustomEvent('ks-counterexamples', { detail: key }));
    },
  };
}

export function problemCases(entries, problemId, codeKey) {
  const list = [];
  const matches = entries.filter(e => e.problemId === String(problemId));
  matches.sort((a, b) => Number(b.codeKey === codeKey) - Number(a.codeKey === codeKey));
  for (const e of matches) {
    if (!list.some(item => duplicateInput(item.input, [e.input]))) list.push(e);
  }
  return list;
}

export function rememberCase(view, item, origin, row) {
  const proposal = suggestedCase(item);
  if (!proposal || !view.codeKey) return null;
  proposal.reason = proposal.reason.slice(0, 300);
  const adapter = sharedCaseAdapter(view.accountId);
  const entries = adapter.read() ?? [];
  const problemId = String(view.problem.problemId);
  const previous = entries.find(e => e.problemId === problemId && e.codeKey === view.codeKey
    && duplicateInput(proposal.input, [e.input]));
  if (previous && !row) return previous;
  const actual = ['passed', 'failed', 'unverified'].includes(row?.status)
    && typeof row.actual === 'string' && row.actual.length <= 4000 ? row.actual : null;
  const entry = { ...proposal, id: previous?.id ?? 'ai:' + crypto.randomUUID(), problemId,
    codeKey: view.codeKey, origin, actual, at: previous?.at ?? Date.now() };
  adapter.save([entry, ...entries.filter(e => e !== previous)].slice(0, 50));
  return entry;
}

// Recompute trust from current examples and user tests. Never sync a verdict.
export function replayCase(entry, codeKey, problem, references) {
  if (!entry || entry.codeKey !== codeKey || entry.problemId !== String(problem.problemId)
    || typeof entry.actual !== 'string') return null;
  const { test } = counterexampleCase(entry, problem, references, entry.id);
  return judgeCase(test, { status: 'success', stdout: entry.actual });
}

export function sharedEvidence(entries, codeKey, problem, references, batch) {
  return entries.map(e => replayCase(e, codeKey, problem, references)).filter(row => row?.verified
    && !batch.some(r => !r.stale && (r.id === row.id || duplicateInput(row.input, [r.input]))));
}
