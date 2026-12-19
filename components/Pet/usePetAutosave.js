import { useEffect, useRef, useState } from 'react';

const conflictMessage = '다른 기기에서 설정이 바뀌었어요.';

// The account-keyed editor owns pending writes so closing the dialog never
// drops an edit. Only one request can consume a given server revision.
export function usePetAutosave(memberId, state, setState) {
  const [pending, setPending] = useState(null);
  const [issue, setIssue] = useState('');
  const queue = useRef({ latest: null, saving: false, conflict: false });
  useEffect(() => {
    const q = queue.current;
    return () => clearTimeout(q.timer);
  }, []);

  async function flush() {
    const q = queue.current;
    clearTimeout(q.timer);
    if (!q.latest || q.saving || q.conflict) return;
    q.saving = true;
    setIssue('');
    try {
      while (q.latest) {
        const settings = q.latest;
        if ([settings.name, ...Object.values(settings.names ?? {})].some(name => /[\p{Cc}\p{Cf}]/u.test(name ?? ''))) {
          setIssue('펫 이름에 보이지 않는 제어 문자를 사용할 수 없어요.');
          return;
        }
        const res = await fetch('/api/editor-pet', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId, settings, revision: q.revision }),
          keepalive: true, signal: AbortSignal.timeout(8000),
        });
        if (res.status === 409) {
          q.conflict = true;
          setIssue(conflictMessage);
          return;
        }
        const data = await res.json();
        if (!res.ok || data.memberId !== memberId || !data.settings) throw new Error();
        q.revision = data.revision;
        setState(prev => !prev || prev.revision > data.revision ? prev :
          { ...prev, settings: data.settings, revision: data.revision });
        if (settings === q.latest) {
          q.latest = null;
          setPending(null);
        }
      }
    } catch {
      setIssue('펫 설정을 저장하지 못했어요. 연결과 로그인 상태를 확인해 주세요.');
    } finally {
      q.saving = false;
    }
  }

  function change(next) {
    const q = queue.current;
    const previous = q.latest ?? state.settings;
    if (!q.latest) q.revision = state.revision;
    q.latest = next;
    setPending(next);
    clearTimeout(q.timer);
    if (next.skin === previous.skin && next.name !== previous.name) q.timer = setTimeout(flush, 350);
    else void flush();
  }

  function discard() {
    clearTimeout(queue.current.timer);
    queue.current = { latest: null, saving: false, conflict: false };
    setPending(null);
    setIssue('');
  }

  return { settings: pending ?? state?.settings, saving: Boolean(pending), change, flush, issue, conflict: issue === conflictMessage, discard };
}
