'use client';

import { useEffect, useState } from 'react';
import { PiCopySimple, PiCaretDown, PiCaretUp } from 'react-icons/pi';
import MusicPlayer from './MusicPlayer';
import CodeEvaluation from './CodeEvaluation';

const statusLabels = {
  success: '실행 완료',
  compile_error: '컴파일 오류',
  runtime_error: '실행 오류',
  timeout: '시간 초과',
  service_error: '실행 환경 오류',
  cancelled: '실행 중지됨',
};

const clockFormatter = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export default function OutputPanel({ result, runPhase, runUnavailableReason, onRunCode, onStopCode,
  onCollapseChange, samples, onApplySample, onAskHint, evaluation }) {
  const [currentTime, setCurrentTime] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [sampleStatus, setSampleStatus] = useState('');
  const canCopy = Boolean(result?.stdout || result?.stderr || result?.compilerOutput);
  const runDisabled = !runPhase && Boolean(runUnavailableReason);
  const statusLabel = runPhase || statusLabels[result?.status];
  const resultStatus = runPhase ? 'idle' : result?.status;

  useEffect(() => {
    const updateTime = () => setCurrentTime(clockFormatter.format(new Date()));
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(result.stdout || [result.compilerOutput, result.stderr].filter(Boolean).join('\n'));
      setCopyStatus('복사했습니다.');
    } catch {
      setCopyStatus('출력을 선택해 직접 복사해 주세요.');
    }
  }

  function runOrStop() {
    setCopyStatus('');
    if (runPhase) {
      onStopCode();
      return;
    }
    if (isCollapsed) {
      setIsCollapsed(false);
      onCollapseChange?.(false);
    }
    onRunCode();
  }

  return (
    <section className="execution-panel" aria-label="실행 결과">
      <div className="execution-toolbar">
        <strong>OUTPUT</strong>
        <div className="execution-actions">
          <button type="button" onClick={runOrStop} className="execution-run"
            disabled={runDisabled} title={runDisabled ? runUnavailableReason : undefined}>
            {runPhase ? '중지' : '▶ 실행'}
          </button>
          <CodeEvaluation {...evaluation} />
        </div>
        <span role="status" data-result={resultStatus}>{statusLabel}</span>
        <button type="button" onClick={copyOutput} disabled={!canCopy} aria-label="출력 복사">
          <PiCopySimple />
        </button>
        <div className="execution-tools">
          <div className="execution-music"><MusicPlayer /></div>
          <time>{currentTime}</time>
          <button type="button" aria-expanded={!isCollapsed} aria-label={isCollapsed ? '출력 펼치기' : '출력 접기'}
            onClick={() => {
              setIsCollapsed(!isCollapsed);
              onCollapseChange?.(!isCollapsed);
            }}>
            {isCollapsed ? <PiCaretUp /> : <PiCaretDown />}
          </button>
        </div>
      </div>
      {!isCollapsed && (
        <div className="execution-content">
          {samples?.length > 0 && (
            <div className="execution-samples">
              {samples.map((sample, index) => (
                <button key={index} type="button" onClick={() => {
                  onApplySample(sample);
                  setSampleStatus(`input.txt에 예제 ${index + 1} 입력을 적용했습니다.`);
                }}>
                  예제 {index + 1} 입력 적용
                </button>
              ))}
              <span role="status">{sampleStatus}</span>
            </div>
          )}
          {copyStatus && <p role="status">{copyStatus}</p>}
          {!result && !runPhase && <p>실행 입력은 input.txt에서 읽습니다.</p>}
          {result?.message && <p>{result.message}</p>}
          {result?.version && <small>런타임 {result.version}</small>}
          {result?.exitCode != null && <small>종료 코드 {result.exitCode}</small>}
          {result?.compilerOutput && <><h3>컴파일 메시지</h3><pre>{result.compilerOutput}</pre></>}
          {result?.stderr && <><h3>표준 오류</h3><pre>{result.stderr}</pre></>}
          {result?.comparison ? (
            <div className="execution-comparison">
              <h3>예제 {result.comparison.number} · {result.comparison.matches ? '출력 일치' : '출력 불일치'}</h3>
              <div className="execution-comparison-grid">
                <div><h4>기대 출력</h4><pre>{result.comparison.expected}</pre></div>
                <div><h4>내 출력</h4><pre>{result.comparison.actual}</pre></div>
              </div>
              {!result.comparison.matches && onAskHint && <button type="button" onClick={() => onAskHint(result.comparison)}>불일치 힌트 받기</button>}
            </div>
          ) : result?.stdout && <><h3>표준 출력</h3><pre>{result.stdout}</pre></>}
          {result?.status === 'success' && !result.stdout && !result.comparison && <p>표준 출력이 없습니다.</p>}
        </div>
      )}
    </section>
  );
}
