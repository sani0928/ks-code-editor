'use client';

import { useEffect, useRef, useState } from 'react';
import { settingsAdapters } from '../lib/memberSettings.js';
import { examAdapter } from '../lib/mockExam.js';
import { chatAdapters } from '../lib/chatSync.js';
import { evaluationAdapter } from '../lib/storage.js';
import { sharedCaseAdapter } from '../lib/sharedCases.js';
import { watchCollection } from '../lib/memberSync.js';

const labels = { preferences: '편집기 설정', presets: '템플릿과 스니펫', exams: '모의시험',
  hints: '옜다힌트', recommendations: '옜다추천', evaluations: '옜다평가 · 최근 24건', counterexamples: '공유 반례 · 최근 50건' };

export default function useMemberSync(memberId) {
  const controllers = useRef(new Map());
  const [states, setStates] = useState({});
  const optInKey = 'ks:sync:chat:' + memberId;
  const [chatEnabled, setChatEnabled] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!memberId) return;
    function load() {
      try { setChatEnabled(localStorage.getItem(optInKey) === 'on'); }
      catch { setChatEnabled(false); }
    }
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [memberId, optInKey]);

  function toggleChat(enabled) {
    try {
      localStorage.setItem(optInKey, enabled ? 'on' : 'off');
      setChatEnabled(enabled);
      setMessage('');
    } catch { setMessage('브라우저의 저장 권한을 확인해 주세요.'); }
  }

  async function deleteChat() {
    toggleChat(false);
    setMessage('서버 대화 삭제 중…');
    try {
      const query = new URLSearchParams({ memberId, kind: 'chats' });
      const response = await fetch('/api/member-sync?' + query, { method: 'DELETE', signal: AbortSignal.timeout(15000) });
      if (!response.ok || !(await response.json()).deleted) throw new Error();
      setMessage('서버 대화를 삭제했어요. 이 브라우저의 대화는 유지됩니다.');
    } catch { setMessage('서버 삭제를 확인하지 못했어요. 다시 시도해 주세요.'); }
  }

  function refresh() {
    controllers.current.forEach(service => service.run());
  }

  useEffect(() => {
    if (!memberId) return;
    const services = controllers.current;
    const report = row => setStates(previous => ({ ...previous, [row.kind]: row }));
    const adapters = [...settingsAdapters(memberId), examAdapter(memberId), evaluationAdapter(memberId), sharedCaseAdapter(memberId)];
    if (chatEnabled) adapters.push(...chatAdapters(memberId));
    for (const adapter of adapters) {
      services.set(adapter.kind, watchCollection(memberId, adapter, report));
    }
    function visible() {
      if (!document.hidden) refresh();
    }
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      services.forEach(service => service.stop());
      services.clear();
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [memberId, chatEnabled]);

  const rows = Object.entries(labels).map(([kind, label]) => {
    if (!chatEnabled && ['hints', 'recommendations'].includes(kind)) return { kind, label, status: 'off' };
    return { kind, label, status: 'checking', ...states[kind], conflictToken: states[kind]?.status === 'conflict' ? states[kind] : null };
  });
  return { rows, onRefresh: refresh, onToggleChat: toggleChat, chatEnabled, onDeleteChat: deleteChat, message,
    onChoose: (kind, side) => controllers.current.get(kind)?.run(side) };
}
