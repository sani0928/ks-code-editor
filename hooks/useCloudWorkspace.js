'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDraft, describeChanges, pendingWorkspace, prepareRestore, preserveConflict, rememberVersion,
  saveCloud, saveGuest, storageError,
} from '../lib/workspaceRecovery.js';

export function useCloudWorkspace(id, initial, snapshot, ready, onExpired, onOpen) {
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const [missingSolutions, setMissingSolutions] = useState(initial?.missingSolutions ?? false);
  const [conflict, setConflict] = useState(initial?.conflict);
  const [failure, setFailure] = useState(null);
  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState('');
  const [saved, setSaved] = useState(undefined);
  const previous = useRef(initial?.snapshot);
  const [draft] = useState(() => createDraft(id, initial?.source));
  const controllerRef = useRef(null);
  const unconfirmed = useRef(initial?.unconfirmed ?? false);
  const failures = useRef(0);
  const json = useMemo(() => ready && snapshot ? JSON.stringify(snapshot) : null, [ready, snapshot]);
  // Compare the hydrated state (including skeleton files) against subsequent edits.
  if (json !== null && saved === undefined) setSaved(initial?.pending || (!id && !revision) ? null : json);
  const pending = json !== null && json !== saved;
  const scope = id ? 'cloud' : 'browser';
  const retry = () => setFailure(null);

  useEffect(() => () => controllerRef.current?.abort(), []);
  useEffect(() => {
    if (!failure || !id) return;
    window.addEventListener('online', retry);
    const timer = failure.attempt <= 3 ? setTimeout(retry, 2000 * 2 ** failure.attempt) : null;
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', retry);
    };
  }, [failure, id]);

  useEffect(() => {
    if (!ready || saved === undefined) return;
    if (json === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWarning('작업공간 형식을 확인해 주세요.');
      return;
    }
    if (!pending && !controllerRef.current && !conflict && !unconfirmed.current) {
      draft.clear();
      setWarning('');
      return;
    }
    // Write before debouncing the network request, even while a request is in
    // flight and even when an edit has reverted to the last confirmed version.
    const { revision: base, snapshot: current } = pendingWorkspace(revision, JSON.parse(json), missingSolutions);
    const backedUp = draft.write(base, current, unconfirmed.current);
    setWarning(backedUp ? '' : storageError);
    if (conflict || failure || controllerRef.current) return;
    const timer = setTimeout(async () => {
      const controller = new AbortController();
      controllerRef.current = controller;
      if (id) {
        unconfirmed.current = true;
        draft.write(base, current, true);
      }
      setSaving(true);
      try {
        const result = id ? await saveCloud(id, base, current, controller.signal)
          : await saveGuest(revision, current);
        if (controller.signal.aborted) return;
        if (result.expired) return onExpired();
        unconfirmed.current = false;
        if (result.conflict && JSON.stringify(result.snapshot) !== json) {
          setConflict(result);
          return;
        }
        failures.current = 0;
        setMissingSolutions(false);
        setSaved(json);
        setRevision(result.revision);
        setFailure(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          // The server may have committed the request even if its response
          // never arrived. Reverting to the old JSON is still a pending edit.
          if (id) setSaved(null);
          const message = error instanceof TypeError ? '연결을 확인해 주세요. 다시 연결되면 저장을 재시도합니다.'
            : error.name === 'TimeoutError' ? '저장 요청 시간이 초과됐습니다.' : error.message;
          setFailure({ attempt: ++failures.current, message: id ? message : storageError });
        }
      } finally {
        controllerRef.current = null;
        if (!controller.signal.aborted) setSaving(false);
      }
    }, id ? 650 : 0);
    return () => clearTimeout(timer);
  }, [id, ready, json, revision, missingSolutions, saved, pending, conflict, failure, draft, onExpired]);

  // Keep checkpoints independent of network availability and retry counts.
  useEffect(() => {
    if (json === null || conflict) return;
    const timer = setTimeout(() => {
      try {
        const current = JSON.parse(json);
        if (JSON.stringify(previous.current) === json) return;
        rememberVersion(id, current, describeChanges(previous.current, current));
        previous.current = current;
      } catch (error) {
        setWarning(error.message);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [id, json, conflict]);

  function restore(next, { imported = false } = {}) {
    if (!snapshot || !next) throw new Error('작업공간의 파일과 형식을 확인해 주세요.');
    const restored = prepareRestore(next, id, imported ? null : snapshot);
    rememberVersion(id, snapshot, '복원 직전');
    // A JSON file has no trusted base revision. An insert-only request either
    // creates a first workspace or returns the latest cloud copy for comparison.
    draft.clear();
    onOpen({ snapshot: restored, revision: id && (imported || missingSolutions) ? 0 : revision, pending: true });
  }

  function resolve(useSaved, exported = false) {
    const restored = useSaved ? prepareRestore(conflict.snapshot, id, conflict.snapshot) : null;
    if (!exported) preserveConflict(id, draft, revision, snapshot, conflict, missingSolutions);
    if (useSaved) {
      draft.clear();
      onOpen({ snapshot: restored, revision: conflict.revision });
    } else {
      draft.write(conflict.revision, snapshot);
      previous.current = snapshot;
      setMissingSolutions(false);
      setSaved(null);
      setRevision(conflict.revision);
      setConflict(null);
      setFailure(null);
    }
  }

  const state = conflict ? 'conflict' : failure || (ready && !snapshot) ? 'failed'
    : pending || saving ? 'saving' : revision ? 'saved' : 'idle';
  return { state, scope, retry, resolve, conflict, restore, warning, message: failure?.message };
}
