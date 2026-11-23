'use client';

import { useRef, useState } from 'react';
import { parseWorkspaceBackup, workspaceMaxBytes } from '../../lib/workspaceSnapshot';

export default function WorkspaceFileImport({ memberId, onRestore, onDownloadCurrent }) {
  const input = useRef(null);
  const [backup, setBackup] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setBackup(null);
    if (file.size > workspaceMaxBytes * 2) {
      setError('작업 파일이 너무 커요.');
      return;
    }
    setBusy(true);
    try {
      const result = parseWorkspaceBackup(await file.text(), memberId);
      if (result.error) setError(result.error);
      else setBackup({ name: file.name, snapshot: result.snapshot });
    } catch {
      setError('작업 파일을 읽지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!backup || busy) return;
    setBusy(true);
    setError('');
    try {
      await onRestore(backup.snapshot);
    } catch (failure) {
      setError(failure.message || '작업 파일을 불러오지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workspace-file-import">
      <input ref={input} type="file" accept=".json,application/json" aria-label="작업공간 JSON 파일" hidden onChange={selectFile} />
      {backup ? (
        <>
          <p><strong>{backup.name}</strong>의 작업을 편집기에 불러올까요?</p>
          {onDownloadCurrent && <button type="button" disabled={busy} onClick={onDownloadCurrent}>현재 작업 내려받기</button>}
          <button type="button" disabled={busy} onClick={restore}>{busy ? '불러오는 중…' : '편집기에 불러오기'}</button>
          <button type="button" disabled={busy} onClick={() => { setBackup(null); setError(''); }}>취소</button>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()}>작업 JSON 불러오기</button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
