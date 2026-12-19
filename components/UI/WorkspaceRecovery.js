'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { listVersions, cloudVersion } from '../../lib/workspaceRecovery';
import { fileChange, solutionChanges } from '../../lib/workspaceDiff';
import WorkspaceDiff from './WorkspaceDiff';
import VimToggle from '../Editor/VimToggle';
import WorkspaceFileImport from './WorkspaceFileImport';
import SaveStatusNotice from './SaveStatusNotice';
import CompletionDialog from '../Editor/CompletionDialog';
import styles from './WorkspaceRecovery.module.css';

function content(snapshot, file) {
  return file === 'problem' ? snapshot.problem?.previewHtml : snapshot.files[file];
}

function Preview({ label, snapshot, file }) {
  const problem = snapshot.problem;
  const text = content(snapshot, file);
  return <section>
    <h3>{label}</h3>
    <p>{problem ? problem.problemId + '번 ' + problem.title : '문제 없음'}</p>
    <p>문제 보관함 · {Object.keys(snapshot.solutions ?? {}).join(', ') || '없음'}</p>
    <p>열린 탭 · {snapshot.groups.flatMap(group => group.tabs).join(', ') || '없음'}</p>
    <pre>{text ?? '파일 없음'}</pre>
    {file !== 'input.txt' && <><strong>입력</strong><pre>{snapshot.files['input.txt'] ?? ''}</pre></>}
  </section>;
}

const displayName = name => name === 'input.txt' ? '입력' : name;

function SolutionComparison({ current, other, label }) {
  const changes = solutionChanges(other, current);
  if (!changes.length) return null;
  return <section>
    <h3>문제별 차이 · {label} → 현재 작업</h3>
    {changes.map(({ id, title, files, cases }) => <details key={id}>
      <summary>{id === 'standalone' ? '문제 없음' : id + '번'} {title} · 풀이 {files.length}건 · 테스트{' '}
        {['추가', '삭제', '변경'].map(kind => kind + ' ' + cases.filter(item => item.kind === kind).length).join(' / ')}</summary>
      {[...files, ...cases].map(({ name, before, after, kind }, index) => <div key={index}>
        <strong>{index < files.length ? displayName(name) : '테스트 ' + (index - files.length + 1)} · {kind}</strong>
        <div className={styles.compare}>
          <div>{label}<pre>{before ?? '없음'}</pre></div>
          <div>현재 작업<pre>{after ?? '없음'}</pre></div>
        </div>
      </div>)}
    </details>)}
  </section>;
}

function Comparison({ current, other, label, showOriginals = false }) {
  const [chosen, setChosen] = useState('');
  const files = [...new Set([...Object.keys(current.files), ...Object.keys(other.files)])];
  if (current.problem || other.problem) files.push('problem');
  const changed = name => content(other, name) !== content(current, name);
  const changedCode = name => !['input.txt', 'style.css', 'problem'].includes(name) && changed(name);
  const code = files.includes(current.currentFile) && changedCode(current.currentFile)
    ? current.currentFile : files.find(changedCode);
  const file = files.includes(chosen) ? chosen : code ?? files.find(changed) ?? files[0];
  return <>
    <SolutionComparison current={current} other={other} label={label} />
    <label>비교 파일 <select value={file} onChange={event => setChosen(event.target.value)}>
      {files.map(name => <option key={name} value={name}>
        {name === 'problem' ? '문제 HTML' : displayName(name)} · {fileChange(content(other, name), content(current, name))}
      </option>)}
    </select></label>
    <WorkspaceDiff key={file} label={label} before={content(other, file)} after={content(current, file)} />
    <details open={showOriginals}>
      <summary>양쪽 원본과 작업공간 정보</summary>
      <div className={styles.compare}>
        <Preview label={label} snapshot={other} file={file} />
        <Preview label="이 탭의 초안" snapshot={current} file={file} />
      </div>
    </details>
  </>;
}

export default function WorkspaceRecovery({ tools, archiveSlot, storage, memberId, snapshot, onDownload, onImportBrowser, onProblem, loading }) {
  const dialog = useRef(null);
  const [panel, setPanel] = useState(null);
  const [versions, setVersions] = useState([]);
  const [cloud, setCloud] = useState(false);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [exported, setExported] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const { state, scope, retry, conflict, warning, message, restore, resolve } = storage;
  const selected = versions[index];
  const solutions = Object.entries(snapshot?.solutions ?? {});
  const remote = memberId ? '클라우드 작업' : '다른 탭의 작업';
  const comparing = panel === '충돌 해결';
  const backup = panel === '백업·복원';
  const archive = panel === '문제 보관함';

  useEffect(() => {
    if (panel && !dialog.current.open) dialog.current.showModal();
  }, [panel]);

  function open(name) {
    setCloud(false);
    setError('');
    setExported(false);
    setIndex(0);
    setVersions(name === '저장 이력' ? listVersions(memberId) : []);
    setPanel(name);
  }

  async function loadHistory(position = 0, upload = false) {
    setRestoring(true);
    setError('');
    try {
      if (upload) await cloudVersion(memberId, null, { snapshot: selected.snapshot, restoreProof: selected.restoreProof });
      const entries = cloud ? versions : (await cloudVersion(memberId)).versions;
      const entry = entries[position];
      const detail = entry && await cloudVersion(memberId, entry.key);
      setVersions(entries.map(({ key, time, reason, problem }, i) => ({
        key, time, reason, problem, ...(i === position ? detail : {}),
      })));
      setIndex(position);
      setCloud(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRestoring(false);
    }
  }

  async function apply(action) {
    try {
      setRestoring(true);
      await action();
      dialog.current?.close();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRestoring(false);
    }
  }

  const backupButton = <button type="button" aria-haspopup="dialog" onClick={() => open('백업·복원')}>백업·복원</button>;
  return <div className="workspace-notices workspace-cloud">
    <SaveStatusNotice state={snapshot ? state : 'failed'} scope={scope} onRetry={snapshot ? retry : undefined}
      onResolve={() => open('충돌 해결')} />
    {state === 'idle' && memberId && <>
      <span>이 계정의 첫 작업공간입니다.</span>
      <button type="button" onClick={() => apply(() => restore(onImportBrowser()))}>브라우저 작업 가져오기</button>
    </>}
    {snapshot && archiveSlot && createPortal(
      <button type="button" aria-label="문제 보관함" aria-haspopup="dialog" onClick={() => open('문제 보관함')}>
        <span className="workspace-problem-prefix">문제 </span>보관함
      </button>, archiveSlot)}
    {tools ? createPortal(backupButton, tools) : backupButton}
    <CompletionDialog tools={tools} scope={String(memberId ?? 'guest')} memberId={memberId} />
    <VimToggle memberId={memberId} quick />
    {(!snapshot || state === 'failed' || conflict || warning) &&
      <button type="button" onClick={() => onDownload()}>현재 작업 JSON 내려받기</button>}
    {conflict?.snapshot && <button type="button" onClick={() => onDownload(conflict.snapshot, '충돌-상대본')}>{remote} 내려받기</button>}
    {storage.emergency && <button type="button" onClick={() => onDownload(storage.emergency, '이전-미저장본')}>
      이전 미저장본 내려받기
    </button>}
    {(message || warning) && <p role="alert">{[...new Set([message, warning].filter(Boolean))].join(' ')}</p>}
    {!panel && error && <p role="alert">{error}</p>}
    {panel && <dialog ref={dialog} className={styles.dialog} aria-labelledby="recovery-heading"
      onCancel={event => { if (restoring) event.preventDefault(); }} onClose={() => setPanel(null)}>
      <header>
        <h2 id="recovery-heading">{panel}</h2>
        <button type="button" disabled={restoring} onClick={() => dialog.current.close()}>닫기</button>
      </header>
      {backup && <>
        <p>코드·입력·테스트와 보관한 풀이를 JSON으로 저장합니다. 학습 기록과 모의시험은 별도로 저장됩니다.</p>
        <button type="button" onClick={() => onDownload()}>작업공간 백업</button>
        {snapshot && <button type="button" onClick={() => open('저장 이력')}>저장 이력</button>}
        {snapshot && !conflict && <WorkspaceFileImport memberId={memberId} onRestore={file => restore(file, { imported: true })} />}
        {conflict && <p>백업 파일을 열기 전에 충돌을 해결해 주세요.</p>}
      </>}
      {comparing && conflict && snapshot && <>
        <p>자동 저장을 멈췄어요. 선택하면 두 작업을 이 브라우저의 저장 이력에 보관합니다.</p>
        {JSON.stringify(snapshot.solutions) !== JSON.stringify(conflict.snapshot.solutions) &&
          <p>문제 보관함이 달라요. 선택한 작업의 보관함만 남으니 덮어쓰기 전에 양쪽을 확인해 주세요.</p>}
        <Comparison current={snapshot} other={conflict.snapshot} label={remote} showOriginals />
        <footer>
          <button type="button" onClick={() => apply(() => resolve(false, exported))}>현재 작업으로 덮어쓰기</button>
          <button type="button" onClick={() => apply(() => resolve(true, exported))}>{remote} 열기</button>
          <button type="button" onClick={() => onDownload()}>현재 작업 내려받기</button>
          <button type="button" onClick={() => onDownload(conflict.snapshot, '충돌-상대본')}>{remote} 내려받기</button>
        </footer>
        {error && <label>
          <input type="checkbox" checked={exported} onChange={event => setExported(event.target.checked)} />
          두 JSON 파일을 모두 내려받아 확인했어요. 브라우저 이력 보관을 건너뛰고 선택할게요.
        </label>}
      </>}
      {archive && <>
        <p>문제를 다시 열면 보관한 코드와 입력을 가져옵니다.</p>
        {snapshot.problem && <p>현재 작업 · {snapshot.problem.problemId}번 {snapshot.problem.title}</p>}
        {!solutions.length && <p>다른 문제로 이동하면 이전 풀이가 여기에 남아요.</p>}
        {solutions.map(([id, solution]) => <details key={id}>
          <summary>{id}번 {solution.title}</summary>
          <button type="button" disabled={loading} onClick={() => apply(() => onProblem(id))}>문제와 풀이 열기</button>
          {Object.entries(solution.files).map(([name, text]) => <div key={name}><strong>{displayName(name)}</strong><pre>{text}</pre></div>)}
        </details>)}
      </>}
      {!backup && !archive && !comparing && <>
        {memberId && <div role="group" aria-label="이력 위치">
          <button type="button" disabled={restoring || !cloud} onClick={() => open('저장 이력')}>이 브라우저</button>
          <button type="button" disabled={restoring || cloud} onClick={() => loadHistory()}>클라우드</button>
        </div>}
        <p>{restoring ? '처리 중…' : cloud ? '계정에 보관한 최근 20개 버전입니다.' : '이 브라우저에 저장한 최근 버전 최대 20개와 저장 대기 중인 초안입니다. 복원하면 직전 작업도 보관합니다.'}</p>
        {!selected ? <p>아직 보관한 버전이 없어요.</p> : <>
          <select aria-label="저장 버전" value={index} disabled={restoring} onChange={event => cloud ? loadHistory(Number(event.target.value)) : setIndex(Number(event.target.value))}>
            {versions.map((entry, i) => <option key={entry.key} value={i}>
              {new Date(entry.time).toLocaleString('ko-KR')} · {(entry.problem || entry.snapshot?.problem?.problemId) && (entry.problem || entry.snapshot?.problem?.problemId) + '번 · '}{entry.reason?.replaceAll('input.txt', '입력')}
            </option>)}
          </select>
          <Comparison key={String(cloud) + selected.key} current={snapshot} other={selected.snapshot} label="선택한 버전" />
          <footer>
            {memberId && !cloud && !selected.isDraft && <button type="button" disabled={restoring} onClick={() => loadHistory(0, true)}>클라우드에 보관</button>}
            {conflict ? <span>충돌을 먼저 해결해 주세요.</span>
              : <button type="button" disabled={restoring} onClick={() => apply(() =>
                restore(selected.snapshot, { restoreProof: selected.restoreProof }))}>{restoring ? '복원 중…' : '이 버전 복원'}</button>}
            <button type="button" onClick={() => onDownload(selected.snapshot, '이력-' + selected.time)}>선택한 버전 내려받기</button>
          </footer>
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
    </dialog>}
  </div>;
}
