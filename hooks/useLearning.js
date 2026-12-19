'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { learningVersion, makeActivity, normalizeLearningWrite } from '../lib/learning.js';
import { requestLearning, readRecovery, storeRecovery, withActivity, withDocument } from '../lib/learningClient.js';
import { kstDate } from '../lib/curriculum.js';
import { useLearningGoals } from './useLearningGoals.js';
import { clearSolveStatus, checkSubmission } from '../components/viewers/ProblemSolveStatus.js';

// Workspace is keyed by member ID. Each mount owns its own requests and recovery keys.
export function useLearning(memberId, onExpired) {
  const prefix = 'ksc:learning:1:' + memberId;
  const [tab, setTab] = useState(null);
  const [draftAttempt, setDraft] = useState(null);
  const [data, setData] = useState(null);
  const [external, setExternal] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(() => {
    const write = memberId && readRecovery(prefix + ':write');
    return write && ['plan', 'review'].includes(write.kind) && normalizeLearningWrite({ ...write, version: learningVersion }) ? write : null;
  });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [volatile, setVolatile] = useState(false);
  const [events] = useState(() => {
    const queue = memberId && readRecovery(prefix + ':events');
    const events = new Map();
    for (const value of Array.isArray(queue) ? queue : []) {
      const write = normalizeLearningWrite({ kind: 'activity', version: learningVersion, value });
      if (write) events.set(value.id, write.value);
    }
    return events;
  });
  const [studyDay, setStudyDay] = useState(null);
  const sending = useRef(false);
  const duringLoad = useRef(null);
  const sourceRequest = useRef(0);
  const writing = useRef(false);
  const mounted = useRef(false);

  const handleError = useCallback(error => {
    if (mounted.current && [401, 403].includes(error.status)) onExpired();
  }, [onExpired]);

  const flush = useCallback(async () => {
    if (!memberId || sending.current || !events.size) return;
    sending.current = true;
    try {
      for (const [id, value] of events) {
        if (!mounted.current) return;
        await requestLearning(memberId, { kind: 'activity', value });
        if (!mounted.current) return;
        setStudyDay(kstDate(Date.parse(value.at)));
        events.delete(id);
        duringLoad.current?.push(value);
        storeRecovery(prefix + ':events', events.size ? [...events.values()] : null);
        setData(previous => withActivity(previous, value));
      }
      setFailed(false);
    } catch (error) {
      handleError(error);
      setFailed(true);
    } finally {
      sending.current = false;
    }
  }, [memberId, events, handleError, prefix]);

  useEffect(() => {
    mounted.current = true;
    const retry = () => { void flush(); };
    window.addEventListener('online', retry);
    queueMicrotask(retry);
    return () => {
      mounted.current = false;
      window.removeEventListener('online', retry);
    };
  }, [flush]);

  function record(problem, outcome, kind) {
    if (!memberId) return;
    const event = makeActivity(problem, outcome, kind);
    if (!event) return;
    events.set(event.id, event);
    storeRecovery(prefix + ':events', [...events.values()]);
    void flush();
  }

  const [syncing, setSyncing] = useState(false);
  const feedRequest = useRef(null);
  async function refreshSolves(force = false, background = false) {
    if (!memberId || (!force && feedRequest.current)) return;
    const request = ++sourceRequest.current;
    feedRequest.current = request;
    setSyncing(true);
    try {
      const result = await requestLearning(memberId, null, '?source=solved&week=1' +
        (force ? '&refresh=1' : background ? '&background=1' : ''));
      if (request === sourceRequest.current && !result.skipped) {
        setExternal(result);
        if (result.shared) window.dispatchEvent(new Event('ks-solves-updated'));
      }
    } catch (error) {
      handleError(error);
    } finally {
      if (feedRequest.current === request) {
        feedRequest.current = null;
        setSyncing(false);
      }
    }
  }

  const startup = useEffectEvent(() => refreshSolves(false, true));
  const afterSubmit = useEffectEvent(() => refreshSolves(true));
  useEffect(() => {
    if (!memberId) return;
    let active = true;
    queueMicrotask(() => { if (active) void startup(); });
    const disconnected = () => {
      sourceRequest.current++;
      setExternal(null);
    };
    const returned = () => checkSubmission(memberId, () => afterSubmit());
    window.addEventListener('focus', returned);
    document.addEventListener('visibilitychange', returned);
    window.addEventListener('ks-solves-disconnected', disconnected);
    return () => {
      active = false;
      clearSolveStatus(memberId);
      window.removeEventListener('focus', returned);
      document.removeEventListener('visibilitychange', returned);
      window.removeEventListener('ks-solves-disconnected', disconnected);
    };
  }, [memberId]);

  const goals = useLearningGoals(memberId, handleError, tab, data, external, refreshSolves);

  async function refresh() {
    if (loading || writing.current) return;
    setLoading(true);
    setError('');
    void refreshSolves();
    const completed = [];
    duringLoad.current = completed;
    try {
      const next = await requestLearning(memberId);
      setData(completed.reduce(withActivity, next));
    } catch (error) {
      handleError(error);
      setError(error.status ? error.message : '학습 기록을 불러오지 못했습니다. 연결을 확인해 주세요.');
    } finally {
      duringLoad.current = null;
      setLoading(false);
    }
  }

  function open(next = 'dashboard') {
    setTab(next);
    if (next === 'profile') return;
    const progress = next === 'dashboard' || next === 'goals';
    if (progress) void goals.reload();
    if (!data && !loading) void refresh();
    else if (data && progress) void refreshSolves();
  }

  function recordMistake(attempt) {
    if (!memberId) return;
    if (draftAttempt && !window.confirm('작성 중인 오답 대신 새 시도를 열까요?')) return;
    setDraft(attempt);
    open('reviews');
  }

  function remember(write) {
    setPending(write);
    setVolatile(!storeRecovery(prefix + ':write', write));
  }

  async function save(write) {
    if (writing.current || loading || !data) throw new Error('잠시 뒤 다시 저장해 주세요.');
    if (pending && pending !== write && (pending.kind !== write.kind ||
      pending.value.problemId !== write.value.problemId || pending.revision !== write.revision)) {
      throw new Error('저장 대기 중인 변경을 먼저 확인해 주세요.');
    }
    writing.current = true;
    setSaving(true);
    setError('');
    remember(write);
    try {
      const result = await requestLearning(memberId, write);
      if (!mounted.current) return;
      setData(previous => withDocument(previous, write, result));
      if (write.kind === 'review') {
        setDraft(current => result.value.attempts.some(item => item.id === current?.id) ? null : current);
      }
      remember(null);
      return result.value;
    } catch (error) {
      handleError(error);
      const message = error.status ? error.message : '연결을 확인하고 다시 저장해 주세요.';
      setError(message);
      throw new Error(message);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function saveDocument(kind, value, planAction) {
    const key = kind === 'plan' ? 'plan' : value.problemId;
    return save({ kind, value, planAction, revision: data?.revisions[key] ?? 0 });
  }

  return {
    studyDay, tab, setTab, open, recordMistake, record, data, loading, error, refresh, external, saving, pending, goals,
    syncing, refreshSolves,
    failed, flush, volatile, retrySave: () => save(pending),
    discard: () => { remember(null); setDraft(null); void refresh(); },
    screenProps: {
      draftAttempt, onClearDraft: () => setDraft(null),
      onSaveReview: value => saveDocument('review', value),
      planHistory: data?.planHistory ?? [],
      onSavePlan: (value, action) => saveDocument('plan', value, action),
    },
  };
}
