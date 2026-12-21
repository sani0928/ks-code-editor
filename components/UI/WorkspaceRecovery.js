'use client';

import { PiDownloadSimple, PiX } from 'react-icons/pi';
import { dismissDialog } from '../../lib/dialogMotion.js';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { listVersions, cloudVersion } from '../../lib/workspaceRecovery';
import { fileChange, solutionChanges } from '../../lib/workspaceDiff';
import WorkspaceDiff from './WorkspaceDiff';
import MemberSyncPanel, { CopyChoices } from './MemberSyncPanel';
import SolvedAcLogin from './SolvedAcLogin';
import WorkspaceFileImport from './WorkspaceFileImport';
import SaveStatusNotice from './SaveStatusNotice';
import CompletionDialog from '../Editor/CompletionDialog';
import { useProblemSolveStatus } from '../viewers/ProblemSolveStatus.js';
import styles from './WorkspaceRecovery.module.css';

function ArchiveSolveBadge({ id, memberId }) {
  const marker = useRef(null);
  const [visible, setVisible] = useState(false);
  const status = useProblemSolveStatus(id, memberId, visible);
  useEffect(() => {
    if (!memberId) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [memberId]);
  return memberId && <span ref={marker} className={styles.solved}>
    {status === '해결' && '✓ 해결'}
  </span>;
}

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

function SolutionComparison({ changes, label }) {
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

function Comparison({ current, other, label, conflict = false }) {
  const [chosen, setChosen] = useState('');
  const changes = solutionChanges(other, current);
  const files = [...new Set([...Object.keys(current.files), ...Object.keys(other.files)])];
  if (current.problem || other.problem) files.push('problem');
  const changed = name => content(other, name) !== content(current, name);
  const changedCode = name => !['input.txt', 'style.css', 'problem'].includes(name) && changed(name);
  const code = files.includes(current.currentFile) && changedCode(current.currentFile)
    ? current.currentFile : files.find(changedCode);
  const file = files.includes(chosen) ? chosen : code ?? files.find(changed) ?? files[0];
  return <>
    {!conflict && <SolutionComparison changes={changes} label={label} />}
    {conflict && <h3 className={styles.changes}>변경 사항
      <span>파일 {files.filter(changedCode).length}개 · 입력 {changes.filter(c => c.files.some(f => ['input.txt', '선택 예제', '직접 입력'].includes(f.name))).length}건 · 풀이 {changes.filter(c => c.files.length).length}건 · 테스트 {changes.reduce((n, c) => n + c.cases.length, 0)}건</span>
    </h3>}
    <label className={conflict ? styles.file : undefined}>비교 파일 <select value={file} onChange={event => setChosen(event.target.value)}>
      {files.map(name => <option key={name} value={name}>
        {name === 'problem' ? '문제 HTML' : displayName(name)} · {fileChange(content(other, name), content(current, name))}
      </option>)}
    </select></label>
    <WorkspaceDiff key={file} label={label} before={content(other, file)} after={content(current, file)} />
    <details>
      <summary>양쪽 원본과 작업공간 정보</summary>
      <div className={styles.compare}>
        <Preview label={label} snapshot={other} file={file} />
        <Preview label="이 탭의 초안" snapshot={current} file={file} />
      </div>
    </details>
    {conflict && changes.length > 0 && <details>
      <summary>문제별 풀이·입력과 테스트 상세</summary>
      <SolutionComparison changes={changes} label={label} />
    </details>}
  </>;
}

function copySummary(snapshot, time) {
  const date = time && new Date(time);
  const files = Object.keys(snapshot.files).filter(name => !['input.txt', 'style.css'].includes(name));
  const count = Object.values(snapshot.testCases ?? {}).reduce((n, tests) => n + tests.length, 0);
  return <>
    {date && Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>
      {date.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })}
    </time>}
    <span>{snapshot.problem ? snapshot.problem.problemId + '번 · ' : ''}{displayName(snapshot.currentFile)}</span>
    <span>파일 {files.length}개 · 보관함 {Object.keys(snapshot.solutions ?? {}).length}개 · 추가 테스트 {count}개</span>
  </>;
}

function ConflictPanel({ snapshot, storage, remote, onDownload, close, restoring, apply, error }) {
  const { conflict, resolve, draftTime } = storage;
  const [source, setSource] = useState(null);
  const [downloads, setDownloads] = useState({});
  const [exported, setExported] = useState(false);
  const historyFailed = error?.code === 'CONFLICT_HISTORY';
  const peer = source === 'remote';
  const destination = storage.scope === 'cloud' ? '클라우드' : '이 브라우저';
  function backup(side) {
    onDownload(side === 'local' ? snapshot : conflict.snapshot, side === 'local' ? '이-탭의-초안' : '충돌-상대본');
    setDownloads(previous => ({ ...previous, [side]: true }));
  }
  return <>
    <p className={styles.pause}>자동 저장이 멈췄어요. 계속 사용할 작업공간을 선택해 주세요.</p>
    <CopyChoices label="작업공간 선택" selected={source} onSelect={setSource} disabled={restoring} copies={[
      { source: 'local', title: '이 탭의 초안', summary: copySummary(snapshot, draftTime?.()), download: () => backup('local') },
      { source: 'remote', title: remote, summary: copySummary(conflict.snapshot, conflict.time), download: () => backup('remote') },
    ]} />
    <Comparison current={snapshot} other={conflict.snapshot} label={remote} conflict />
    <footer className={styles.decision}>
      {error && <p role="alert">{error.message}</p>}
      {historyFailed && <label><input type="checkbox" disabled={!downloads.local || !downloads.remote}
        checked={exported} onChange={event => setExported(event.target.checked)} />
        두 JSON 백업을 확인했어요. 이력 보관을 건너뜁니다.</label>}
      <p>{historyFailed && exported ? '이력 보관 없이' : '이 브라우저 이력에 양쪽을 보관한 뒤'} 문제 보관함을 포함한 작업공간 전체에 적용해요.</p>
      <button type="button" disabled={restoring} onClick={close}>나중에 결정</button>
      <button type="button" disabled={!source || restoring} onClick={() => apply(() => resolve(peer, historyFailed && exported))}>
        {!source ? '선택한 작업 적용' : peer ? remote + '으로 이 탭 교체' : '이 탭의 초안을 ' + destination + '에 저장'}
      </button>
    </footer>
  </>;
}

const tabs = ['동기화', '작업공간 이력', '백업·복원'];

export default function WorkspaceRecovery({ tools, archiveSlot, statusSlot, storage, sync, memberId, loginAvailable, snapshot, onDownload, onImportBrowser, onProblem, loading }) {
  const dialog = useRef(null);
  const opener = useRef(null);
  const [panel, setPanel] = useState(null);
  const [versions, setVersions] = useState([]);
  const [cloud, setCloud] = useState(false);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const { state, scope, retry, conflict, warning, message, restore } = storage;
  const selected = versions[index];
  const solutions = Object.entries(snapshot?.solutions ?? {});
  const remote = memberId ? '클라우드 작업' : '다른 탭의 작업';
  const comparing = panel === '충돌 해결';
  const backup = panel === '백업·복원';
  const archive = panel === '문제 보관함';
  const management = !archive && !comparing;
  const issues = memberId && sync?.rows.filter(row => ['conflict', 'error'].includes(row.status));
  const syncConflict = issues?.some(row => row.status === 'conflict');
  const issueCount = (issues?.length ?? 0) + Number(Boolean(conflict || state === 'failed' || !snapshot));
  const inProgress = sync?.rows.some(row => ['checking', 'saving'].includes(row.status)) || state === 'saving';

  useEffect(() => {
    if (panel && !dialog.current.open) {
      const active = document.activeElement;
      opener.current = tools?.menu.contains(active) ? document.querySelector('[popovertarget="workspace-more"]') : active;
      if (tools?.menu.matches(':popover-open')) tools.menu.hidePopover();
      dialog.current.showModal();
    }
    if (panel) dialog.current.scrollTop = 0;
  }, [panel, tools]);

  function open(name) {
    setCloud(false);
    setError('');
    setIndex(0);
    setVersions(name === '작업공간 이력' ? listVersions(memberId) : []);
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
      setError(comparing ? failure : failure.message);
    } finally {
      setRestoring(false);
    }
  }

  function navigate(event) {
    const keys = { ArrowLeft: -1, ArrowRight: 1, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(keys, event.key) || restoring) return;
    event.preventDefault();
    const offset = keys[event.key];
    const next = event.key.startsWith('Arrow') ? (tabs.indexOf(panel) + offset + tabs.length) % tabs.length : offset;
    open(tabs[next]);
    event.currentTarget.children[next].focus();
  }

  const manageButton = <button type="button" aria-haspopup="dialog" onClick={() => open(memberId ? '동기화' : '작업공간 이력')}>데이터 관리</button>;
  const syncStatus = issues?.length ? {
    labels: issues.map(row => row.label ?? '기기'),
    conflict: syncConflict,
    onOpen: () => open('동기화'),
  } : undefined;
  // 백업 내려받기는 '작업 선택'·'다시 저장' 옆에 두고, 별도 안내 행은 만들지 않는다.
  // 헤더에서는 아이콘과 짧은 문구로 보여 주고, 접근 가능한 이름과 툴팁에는 전체 동작을 둔다.
  const download = (label, short, action, compact) => <button type="button" className="workspace-download" aria-label={label} title={label} onClick={action}>
    <PiDownloadSimple aria-hidden="true" />
    <span aria-hidden="true">{short}</span>
    {compact && <span className="workspace-download-compact" aria-hidden="true">{compact}</span>}
  </button>;
  const downloads = <>
    {(!snapshot || state === 'failed' || conflict || warning) && download('현재 작업 JSON 내려받기', '현재 작업 JSON', () => onDownload(), conflict && '현재본')}
    {conflict?.snapshot && download(remote + ' 내려받기', remote, () => onDownload(conflict.snapshot, '충돌-상대본'), memberId ? '클라우드' : '다른 탭')}
    {storage.emergency && download('이전 미저장본 내려받기', '이전 미저장본', () => onDownload(storage.emergency, '이전-미저장본'))}
  </>;
  const note = [...new Set([message, warning].filter(Boolean))].join(' ');
  const saveNotice = <SaveStatusNotice state={snapshot ? state : 'failed'} scope={scope} onRetry={snapshot ? retry : undefined}
    onResolve={() => open('충돌 해결')} sync={panel ? undefined : syncStatus} note={note} actions={downloads} />;
  const empty = Boolean(statusSlot && tools) && !(state === 'idle' && memberId) && !(!panel && error);
  return <div className="workspace-notices workspace-cloud" data-empty={empty || undefined}>
    {statusSlot ? createPortal(saveNotice, statusSlot) : saveNotice}
    {state === 'idle' && memberId && <>
      <span>이 계정의 첫 작업공간입니다.</span>
      <button type="button" onClick={() => apply(() => restore(onImportBrowser()))}>브라우저 작업 가져오기</button>
    </>}
    {snapshot && archiveSlot && createPortal(
      <button type="button" aria-label="문제 보관함" aria-haspopup="dialog" onClick={() => open('문제 보관함')}>
        <span className="workspace-problem-prefix">문제 </span>보관함
      </button>, archiveSlot)}
    {tools ? createPortal(manageButton, tools.data) : manageButton}
    <CompletionDialog tools={tools?.settings} scope={String(memberId ?? 'guest')} memberId={memberId} />
    {!panel && error && <p role="alert">{error}</p>}
    {panel && <dialog ref={dialog} className={styles.dialog} aria-labelledby="recovery-heading"
      onCancel={event => { if (restoring) event.preventDefault(); else dismissDialog(event); }} onClose={() => {
        setPanel(null);
        setVersions([]);
        setError('');
        opener.current?.focus();
      }}>
      <div data-window-sticky="">
        <header data-window-head="">
          <h2 id="recovery-heading">{management ? '데이터 관리' : comparing ? '작업공간 저장 충돌' : panel}</h2>
          <button type="button" disabled={restoring} data-window-close="" aria-label="닫기" onClick={dismissDialog}><PiX aria-hidden="true" /></button>
        </header>
        {management && <div data-window-nav="" role="tablist" aria-label="데이터 관리" className={styles.tabs} onKeyDown={navigate}>
          {tabs.map((name, i) => <button type="button" key={name} role="tab" id={'data-tab-' + i}
            aria-selected={panel === name} aria-controls="data-content" disabled={restoring}
            tabIndex={panel === name ? 0 : -1} onClick={() => { if (panel !== name) open(name); }}>{name}</button>)}
        </div>}
      </div>
      {management && <section role="tabpanel" id="data-content" aria-labelledby={'data-tab-' + tabs.indexOf(panel)} tabIndex={0}>
        {panel === '동기화' && !memberId && <div className={styles.guestSync}>
          <h3>로그인하면 다른 기기에서도 이어서 작업할 수 있어요</h3>
          <p>같은 solved.ac 계정으로 로그인하면 코드와 편집기 설정, 모의시험, 평가 이력을 동기화할 수 있어요. 브론즈 이상이면 에디터 펫도 동기화돼요.</p>
          <p>로그인할 때 맞춤 추천과 학습 분석을 위해 풀이 기록 조회 권한도 요청해요.</p>
          <SolvedAcLogin available={loginAvailable} />
          {!loginAvailable && <p role="status">지금은 로그인을 사용할 수 없어요. 잠시 후 다시 시도해 주세요.</p>}
          <p>비회원 작업은 이 브라우저에만 저장돼요. 작업공간 이력과 JSON 백업은 로그인 없이 사용할 수 있어요.</p>
        </div>}
        {panel === '동기화' && memberId && <>
          <div className={styles.summary}>
            <strong role="status">{issueCount ? issueCount + '개 항목 확인 필요' :
              inProgress ? '동기화 중…' : '회원 계정으로 자동 동기화'}</strong>
            <p>다른 기기에서 같은 계정으로 로그인하면 이어서 사용할 수 있어요.</p>
            {conflict && <button type="button" onClick={() => open('충돌 해결')}>작업공간 충돌 해결</button>}
            {state === 'failed' && snapshot && <button type="button" onClick={retry}>작업공간 다시 저장</button>}
          </div>
          <MemberSyncPanel {...sync} />
        </>}
        {backup && <div className={styles.backup}>
          <h3>작업공간 JSON 파일</h3>
          <p>코드·입력·테스트와 보관한 풀이를 JSON으로 저장합니다. 학습 기록과 모의시험은 별도로 저장됩니다.</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => onDownload()}>작업공간 백업</button>
            {snapshot && !conflict && <WorkspaceFileImport memberId={memberId} onRestore={file => apply(() => restore(file, { imported: true }))} />}
            {storage.emergency && <button type="button" onClick={() => onDownload(storage.emergency, '이전-미저장본')}>이전 미저장본 내려받기</button>}
          </div>
          {conflict && <p>백업 파일을 열기 전에 충돌을 해결해 주세요.</p>}
        </div>}
        {panel === '작업공간 이력' && <>
          {memberId && <div role="group" aria-label="이력 위치">
            <button type="button" disabled={restoring || !cloud} onClick={() => open('작업공간 이력')}>이 브라우저</button>
            <button type="button" disabled={restoring || cloud} onClick={() => loadHistory()}>클라우드</button>
          </div>}
          <p>{restoring ? '처리 중…' : cloud ? '계정에 보관한 최근 20개 버전입니다.' : '이 브라우저에 저장한 최근 버전 최대 20개와 저장 대기 중인 초안입니다. 복원하면 직전 작업도 보관합니다.'}</p>
          {!selected ? <p>아직 보관한 버전이 없어요.</p> : <>
            <select aria-label="저장 버전" value={index} disabled={restoring} onChange={event => cloud ? loadHistory(Number(event.target.value)) : setIndex(Number(event.target.value))}>
              {versions.map((entry, i) => <option key={entry.key} value={i}>
                {new Date(entry.time).toLocaleString('ko-KR')} · {(entry.problem || entry.snapshot?.problem?.problemId) && (entry.problem || entry.snapshot?.problem?.problemId) + '번 · '}{entry.reason?.replaceAll('input.txt', '입력')}
              </option>)}
            </select>
            {snapshot && <Comparison key={String(cloud) + selected.key} current={snapshot} other={selected.snapshot} label="선택한 버전" />}
            <footer>
              {memberId && !cloud && !selected.isDraft && <button type="button" disabled={restoring} onClick={() => loadHistory(0, true)}>클라우드에 보관</button>}
              {!snapshot ? <span>현재 작업을 먼저 백업해 주세요.</span> : conflict ? <span>충돌을 먼저 해결해 주세요.</span>
                : <button type="button" disabled={restoring} onClick={() => apply(() =>
                  restore(selected.snapshot, { restoreProof: selected.restoreProof }))}>{restoring ? '복원 중…' : '이 버전 복원'}</button>}
              <button type="button" onClick={() => onDownload(selected.snapshot, '이력-' + selected.time)}>선택한 버전 내려받기</button>
            </footer>
          </>}
        </>}
      </section>}
      {comparing && conflict && snapshot && <ConflictPanel key={conflict.revision} snapshot={snapshot} storage={storage}
        remote={remote} onDownload={onDownload} close={dismissDialog} restoring={restoring} apply={apply} error={error} />}
      {archive && <section className={styles.archive}>
        <p>문제를 다시 열면 보관한 코드와 입력을 가져옵니다.</p>
        {snapshot.problem && <p className={styles.current}><span>현재 작업</span> {snapshot.problem.problemId}번 {snapshot.problem.title}
          <ArchiveSolveBadge id={snapshot.problem.problemId} memberId={memberId} />
        </p>}
        {!solutions.length && <p className={styles.empty}>다른 문제로 이동하면 이전 풀이가 여기에 남아요.</p>}
        {solutions.map(([id, solution]) => <details key={id}>
          <summary>{id}번 {solution.title}<ArchiveSolveBadge id={id} memberId={memberId} /></summary>
          <button type="button" disabled={loading} onClick={() => apply(() => onProblem(id))}>문제와 풀이 열기</button>
          {Object.entries(solution.files).map(([name, text]) => <div key={name}><strong>{displayName(name)}</strong><pre>{text}</pre></div>)}
        </details>)}
      </section>}
      {!comparing && error && <p role="alert">{error}</p>}
    </dialog>}
  </div>;
}
