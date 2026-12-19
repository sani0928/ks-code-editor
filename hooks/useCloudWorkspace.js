'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDraft, describeChanges, pendingWorkspace, prepareRestore, preserveConflict, rememberConfirmed, rememberVersion,
  readEmergencyBackup, saveCloud, saveEmergencyBackup, saveGuest, storageError, cloudVersion,
} from '../lib/workspaceRecovery.js';
import { fitsWorkspaceFiles } from '../lib/workspaceSnapshot.js';

export function useCloudWorkspace(id, initial, snapshot, ready, onExpired, onOpen, backup) {
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const [missingSolutions, setMissingSolutions] = useState(initial?.missingSolutions ?? false);
  const [conflict, setConflict] = useState(initial?.conflict);
  const [failure, setFailure] = useState(null);
  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState('');
  const [saved, setSaved] = useState(undefined);
  const previous = useRef(initial?.snapshot);
  const confirmed = useRef(initial);
  const [draft] = useState(() => createDraft(id, initial?.source));
  const [emergency] = useState(() => readEmergencyBackup(id));
  const firstCapture = useRef(true);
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
    if (!ready || !backup) return;
    if (!snapshot && (!firstCapture.current || !emergency)) saveEmergencyBackup(id, backup);
    firstCapture.current = false;
  }, [id, ready, snapshot, emergency, backup]);
  useEffect(() => {
    if (!ready || (snapshot && !(pending && warning))) return;
    const guard = event => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [ready, snapshot, pending, warning]);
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
    if (!ready) return;
    if (json === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWarning('작업공간 형식을 확인할 수 없어요. 페이지를 닫기 전에 현재 편집본을 JSON으로 내려받아 주세요.');
      return;
    }
    if (saved === undefined) return;
    if (!pending && !controllerRef.current && !conflict && !unconfirmed.current) {
      draft.clear();
      setWarning('');
      return;
    }
    // Write before debouncing the network request, even while a request is in
    // flight and even when an edit has reverted to the last confirmed version.
    // Monaco can dispatch an edit before React commits the previous save's state.
    // Only advance the guest base from this tab's acknowledgement, never from shared storage.
    const localRevision = () => confirmed.current?.revision ?? revision;
    const { revision: base, snapshot: current } = pendingWorkspace(id ? revision : localRevision(), JSON.parse(json), missingSolutions);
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
          : await saveGuest(localRevision(), current);
        if (controller.signal.aborted) return;
        if (result.expired) return onExpired();
        unconfirmed.current = false;
        if (result.conflict && JSON.stringify(result.snapshot) !== json) {
          setConflict(result);
          return;
        }
        failures.current = 0;
        confirmed.current = { snapshot: result.snapshot ?? JSON.parse(json), revision: result.revision, restoreProof: result.restoreProof };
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

  async function restore(next, { imported = false, restoreProof } = {}) {
    if (!snapshot || !next) throw new Error('작업공간의 파일과 형식을 확인해 주세요.');
    const legacy = id && !fitsWorkspaceFiles(snapshot);
    const verify = id && !imported && !fitsWorkspaceFiles(next, snapshot);
    if ((legacy || verify) && (pending || saving || failure || conflict || controllerRef.current)) {
      throw new Error('현재 작업을 클라우드에 저장한 뒤 다시 시도해 주세요.');
    }
    if (verify && !restoreProof) throw new Error('이 버전의 저장 기록을 확인할 수 없어요. 선택한 버전을 내려받아 주세요.');
    const restored = prepareRestore(next, id, imported ? null : verify ? next : snapshot);
    if (legacy) rememberConfirmed(id, confirmed.current, '복원 직전');
    else rememberVersion(id, snapshot, '복원 직전');
    // The local checkpoint remains available even if archiving is offline.
    if (id && !pending && !failure && !saving && !missingSolutions && !conflict) {
      void cloudVersion(id, null, { snapshot, beforeRestore: true, restoreProof: confirmed.current?.restoreProof })
        .catch(() => {});
    }
    if (verify) {
      // Do not mount an untrusted oversized history entry or let early edits
      // change its contents before the server has verified the original.
      const controller = new AbortController();
      controllerRef.current = controller;
      try {
        const result = await saveCloud(id, revision, next, controller.signal, restoreProof);
        if (controller.signal.aborted) return;
        if (result.expired) return onExpired();
        if (result.conflict && JSON.stringify(result.snapshot) !== JSON.stringify(next)) {
          throw new Error('클라우드 작업이 바뀌었어요. 최신 작업을 다시 열고 복원해 주세요.');
        }
        draft.clear();
        onOpen({ snapshot: next, revision: result.revision, restoreProof: result.restoreProof });
      } finally {
        controllerRef.current = null;
      }
      return;
    }
    // A JSON file has no trusted base revision. An insert-only request either
    // creates a first workspace or returns the latest cloud copy for comparison.
    draft.clear();
    onOpen({ snapshot: restored, revision: id && (imported || missingSolutions) ? 0 : revision, pending: true });
  }

  function resolve(useSaved, exported = false) {
    if (useSaved) prepareRestore(conflict.snapshot, id, conflict.snapshot);
    if (!exported) {
      try { preserveConflict(id, draft, revision, snapshot, conflict, missingSolutions); }
      catch (cause) {
        if (cause.code !== 'HISTORY_WRITE') throw cause;
        throw Object.assign(new Error('양쪽 작업을 이력에 보관하지 못했어요. 저장 공간을 확보하거나 두 사본을 백업해 주세요.', { cause }),
          { code: 'CONFLICT_HISTORY' });
      }
    }
    else if (!useSaved && id && !fitsWorkspaceFiles(conflict.snapshot)) rememberConfirmed(id, conflict, '충돌 상대본');
    if (useSaved) {
      draft.clear();
      onOpen({ snapshot: conflict.snapshot, revision: conflict.revision, restoreProof: conflict.restoreProof });
    } else {
      draft.write(conflict.revision, snapshot);
      if (!id) confirmed.current = conflict;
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
  return { state, scope, retry, resolve, conflict, draftTime: draft.time, restore, warning, emergency, message: failure?.message };
}
