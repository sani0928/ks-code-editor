'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeWorkspace } from '../lib/workspaceSnapshot.js';

const draftKey = id => `kscode_workspace_draft:${id}`;

export function readWorkspaceDraft(id) {
  try {
    const draft = JSON.parse(window.localStorage.getItem(draftKey(id)));
    const snapshot = normalizeWorkspace(draft?.snapshot);
    return snapshot && Number.isInteger(draft.revision) && draft.revision >= 0
      ? { revision: draft.revision, snapshot } : null;
  } catch {
    return null;
  }
}

function writeDraft(id, body) {
  try { window.localStorage.setItem(draftKey(id), body); }
  catch { /* The cloud save remains available when browser storage is full. */ }
}

function forgetDraft(id, body) {
  try {
    if (window.localStorage.getItem(draftKey(id)) === body) window.localStorage.removeItem(draftKey(id));
  } catch { /* Storage may be disabled. */ }
}

export function useCloudWorkspace(id, initial, snapshot, ready) {
  const [revision, setRevision] = useState(initial?.revision ?? 0);
  const [status, setStatus] = useState({ phase: initial?.conflict != null ? 'conflict' : 'idle' });
  const [remoteRevision, setRemoteRevision] = useState(initial?.conflict);
  const [saved, setSaved] = useState(undefined);
  const currentDraft = useRef(null);
  const controllerRef = useRef(null);
  const json = useMemo(() => ready && snapshot ? JSON.stringify(snapshot) : null, [ready, snapshot]);
  if (json !== null && saved === undefined) setSaved(initial.pending ? null : json);
  const hasPendingSave = json !== null && json !== saved;

  useEffect(() => () => controllerRef.current?.abort(), []);

  useEffect(() => {
    if (!id || json === null || saved === undefined) return;
    if (json === saved) {
      if (currentDraft.current && !controllerRef.current) {
        forgetDraft(id, currentDraft.current);
        currentDraft.current = null;
      }
      return;
    }
    const body = JSON.stringify({ memberId: id, revision, snapshot: JSON.parse(json) });
    currentDraft.current = body;
    writeDraft(id, body);
    if (status.phase === 'conflict' || status.phase === 'error' || controllerRef.current) return;

    const timer = setTimeout(async () => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setStatus({ phase: 'saving' });
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        const response = await fetch('/api/workspace', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, signal,
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 409 && JSON.stringify(normalizeWorkspace(result.snapshot)) !== json) {
          setRemoteRevision(result.revision);
          setStatus({ phase: 'conflict' });
          return;
        }
        if (!response.ok && response.status !== 409) throw new Error(result.error);
        setSaved(json);
        forgetDraft(id, body);
        setRevision(result.revision);
        setStatus({ phase: 'saved' });
      } catch (error) {
        if (!controller.signal.aborted) setStatus({ phase: 'error', message: error.message });
      } finally {
        controllerRef.current = null;
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [id, json, revision, status, saved]);

  function keepDraft() {
    setRevision(remoteRevision);
    setStatus({ phase: 'idle' });
  }

  function discardDraft() {
    forgetDraft(id, currentDraft.current);
  }

  function openSaved() {
    discardDraft();
    window.location.reload();
  }

  return {
    status, revision, hasPendingSave, keepDraft, openSaved, discardDraft,
    canImport: () => saved === json && !controllerRef.current,
    retry: () => setStatus({ phase: 'idle' }),
  };
}
