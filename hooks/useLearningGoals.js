'use client';

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { addDays, kstDate } from '../lib/curriculum.js';
import { goalProgress } from '../lib/learningGoals.js';
import { requestLearning } from '../lib/learningClient.js';

// The containing Workspace remounts for every account change. Settings are
// fetched independently so the editor doesn't download notes to show a widget.
export function useLearningGoals(memberId, handleError, tab, data, external, refreshSolves) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const today = kstDate(now);
  const generation = useRef(0);
  const saving = useRef(false);
  const settings = record?.settings;
  const widget = Boolean(settings?.enabled && settings.showWidget);
  const showing = tab === 'dashboard' || tab === 'goals';

  const reload = useCallback(async () => {
    if (!memberId || saving.current) return;
    const request = ++generation.current;
    try {
      const next = await requestLearning(memberId, null, '/goals');
      if (generation.current !== request) return;
      setRecord(current => current?.revision === next.revision && current.notifiedWeek === next.notifiedWeek ? current : next);
      setError('');
    } catch (error) {
      if (generation.current !== request) return;
      handleError(error);
      setError('주간 목표를 동기화하지 못했어요. 최신 설정과 다를 수 있어요.');
    }
  }, [memberId, handleError]);

  const sync = useEffectEvent(() => {
    setNow(Date.now());
    void reload();
    if (tab || widget) void refreshSolves();
  });

  useEffect(() => {
    // Include activities and solves received since the previous snapshot.
    if (data || external) queueMicrotask(() => setNow(Date.now()));
  }, [data, external]);

  useEffect(() => {
    if (!memberId) return;
    let active = true;
    const refresh = () => sync();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    queueMicrotask(() => { if (active) void reload(); });
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [memberId, reload]);

  useEffect(() => {
    if (!memberId) return;
    const midnight = Date.parse(addDays(today, 1) + 'T00:00:00+09:00');
    const timer = window.setTimeout(() => sync(), Math.max(1, midnight - Date.now()));
    return () => window.clearTimeout(timer);
  }, [memberId, today]);

  const loadWidget = useEffectEvent(() => {
    if (!tab) void refreshSolves();
  });
  useEffect(() => {
    if (widget) loadWidget();
  }, [widget]);

  async function onSave(value) {
    if (saving.current || !record) throw new Error('잠시 뒤 다시 저장해 주세요.');
    const request = ++generation.current;
    saving.current = true;
    setBusy(true);
    try {
      const next = await requestLearning(memberId, { kind: 'settings', revision: record.revision, value }, '/goals');
      if (request === generation.current) {
        setRecord(next);
        if (next.settings.enabled && (showing || widget)) void refreshSolves();
        setError('');
      }
    } catch (error) {
      handleError(error);
      if (error.status === 409) {
        saving.current = false;
        await reload();
      }
      throw new Error(error.status ? error.message : '연결을 확인하고 다시 저장해 주세요.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const progress = useMemo(() => settings && (showing || widget)
    ? goalProgress(settings, data ?? {}, external, now) : null,
  [settings, showing, widget, data, external, now]);

  return { settings, progress, busy, onSave, reload, error, widget, record };
}
