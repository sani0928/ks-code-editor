'use client';

import { useEffect, useRef, useState } from 'react';
import { settingsAdapters } from '../../lib/memberSettings.js';
import { examAdapter } from '../../lib/mockExam.js';
import { watchCollection } from '../../lib/memberSync.js';
import MemberSyncPanel from './MemberSyncPanel';

const labels = { preferences: '편집기 설정', presets: '템플릿과 스니펫', exams: '모의시험' };

export default function MemberSync({ tools, memberId }) {
  const controllers = useRef(new Map());
  const [states, setStates] = useState({});

  function refresh() {
    controllers.current.forEach(service => service.run());
  }

  useEffect(() => {
    const services = controllers.current;
    const report = row => setStates(previous => ({ ...previous, [row.kind]: row }));
    const adapters = [...settingsAdapters(memberId), examAdapter(memberId)];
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
  }, [memberId]);

  const rows = Object.entries(labels).map(([kind, label]) => ({ kind, label, status: 'checking', ...states[kind] }));
  return <MemberSyncPanel tools={tools} rows={rows} onRefresh={refresh}
    onChoose={(kind, side) => controllers.current.get(kind)?.run(side)} />;
}
