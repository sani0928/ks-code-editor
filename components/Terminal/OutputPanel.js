'use client';

import { PiCaretDown, PiCaretUp, PiPlayFill, PiStopFill } from 'react-icons/pi';
import MusicPlayer from './MusicPlayer';
import CodeEvaluation from './CodeEvaluation';
import { compileTimeoutMs, executionNotice, providerTimeoutMs } from '../../lib/execution';

export default function OutputPanel({ environment, runPhase, runUnavailableReason, onRunCode,
  isCollapsed, onCollapseChange, filename, evaluation, onRecordMistake, children }) {
  const runDisabled = !runPhase && Boolean(runUnavailableReason);
  const notice = executionNotice(environment, runPhase);
  return (
    <section className="execution-panel" aria-label="실행 결과">
      <div className="execution-toolbar">
        <strong className="execution-file" title={filename}>{filename}</strong>
        <div className="execution-actions">
          <button type="button" onClick={onRunCode} aria-keyshortcuts="Control+Enter Meta+Enter" className="execution-run"
            disabled={runDisabled} title={runDisabled ? runUnavailableReason : runPhase ? "중지 (Ctrl+Enter)" : "모든 테스트 실행 (Ctrl+Enter)"}>
            {runPhase ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}{runPhase ? '중지' : '실행'}
          </button>
          <CodeEvaluation key={evaluation?.problem?.problemId} {...evaluation} onRecordMistake={evaluation?.accountId && !runPhase ? onRecordMistake : undefined} />
        </div>
        <div className="execution-tools">
          <MusicPlayer />
          <button type="button" aria-expanded={!isCollapsed} aria-label={isCollapsed ? '출력 펼치기' : '출력 접기'}
            onClick={() => onCollapseChange(!isCollapsed)}>
            {isCollapsed ? <PiCaretUp /> : <PiCaretDown />}
          </button>
        </div>
      </div>
      <div className="execution-content" hidden={isCollapsed}>
        {runUnavailableReason && <small>{runUnavailableReason}</small>}
        {runPhase && <small role="status">{environment === 'python' ? '브라우저 Python' : '원격 실행'} · {runPhase === 'preparing' ? '준비 중' : '실행 중'}</small>}
        {environment === 'remote' && (
          <details>
            <summary>원격 요청과 중지 범위</summary>
            컴파일 {compileTimeoutMs / 1000}초, 실행 {notice.limits.timeMs / 1000}초를 요청합니다.
            실제 적용은 제공자에 따라 다릅니다. 서버는 응답을 최대 {providerTimeoutMs / 1000}초 동안 기다리고
            1 MiB까지만 받습니다. 요청을 중단해도 원격 작업은 계속될 수 있습니다.
          </details>
        )}
        {children}
      </div>
    </section>
  );
}
