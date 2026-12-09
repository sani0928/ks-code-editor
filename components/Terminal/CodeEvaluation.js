'use client';

import { useEffect, useRef, useState } from 'react';
import { codeEvaluationPoints, evaluationInput, evaluationKey, isCodeEvaluationResult } from '../../lib/codeEvaluation';
import { loadCodeEvaluation, saveCodeEvaluation } from '../../lib/storage';

const evidenceLabels = {
  match: '예제 1건 출력 일치',
  mismatch: '예제 출력 불일치',
  success: '직접 입력 실행 완료 · 기대 출력 미확인',
  compile_error: '컴파일 오류',
  runtime_error: '실행 오류',
  timeout: '실행 시간 초과',
};

function scoreBand(score) {
  if (score >= 90) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 40) return 'fair';
  return 'low';
}

function EvaluationDialog({ view, close, retry }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);

  const { filename, problem, result, fromCache, error } = view;
  const title = problem.title.replace(/\b([A-Za-z])\s*\+\s*(?=[A-Za-z]\b)/g, '$1 + ');
  return (
    <dialog ref={dialog} className="code-evaluation-dialog" aria-labelledby="code-evaluation-title" onClose={close}>
      <header>
        <div>
          <h2 id="code-evaluation-title">옜다평가</h2>
          <p>문제 {problem.problemId}번: {title} / {filename}</p>
        </div>
        <button type="button" onClick={() => dialog.current.close()}>닫기</button>
      </header>
      <div className="code-evaluation-content">
        {result ? <>
          <div className="code-evaluation-summary" role="status">
            <strong data-score-band={scoreBand(result.score)}>{result.score}<small> / 100점</small></strong>
            <span>{evidenceLabels[result.evidence]}{fromCache && ' · 저장된 평가'}</span>
          </div>
          <dl className="code-evaluation-points">
            <div><dt>실행</dt><dd>{result.points.execution}/{codeEvaluationPoints.execution}</dd></div>
            <div><dt>로직</dt><dd>{result.points.logic}/{codeEvaluationPoints.logic}</dd></div>
            <div><dt>효율</dt><dd>{result.points.efficiency}/{codeEvaluationPoints.efficiency}</dd></div>
            <div><dt>가독성</dt><dd>{result.points.clarity}/{codeEvaluationPoints.clarity}</dd></div>
          </dl>
          {result.contextLimited && <p className="code-evaluation-context">일부 문제 자료를 확인하지 못해 확인 가능한 내용으로 평가했어요.</p>}
          <dl className="code-evaluation-comments">
            <div data-feedback="strength"><dt>좋은 점</dt><dd>{result.strength}</dd></div>
            <div data-feedback="improvement"><dt>개선할 점</dt><dd>{result.improvement}</dd></div>
          </dl>
        </> : error ? <>
          <p role="alert">{error}</p>
          {retry && <button type="button" onClick={retry}>다시 시도</button>}
        </> : <p role="status">코드와 실행 결과를 종합해서 평가중이에요<span className="chat-loading-dots" aria-hidden="true">...</span></p>}
      </div>
    </dialog>
  );
}

export default function CodeEvaluation({ accountId, problem, execution, unavailableReason, dailyUsage }) {
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef(null);
  const unavailable = Boolean(unavailableReason || !accountId || !problem || !execution?.run);
  useEffect(() => () => request.current?.abort(), []);

  async function evaluate() {
    if (unavailable || request.current) return;
    const run = execution.run;
    const context = { filename: run.filename, problem };
    const controller = new AbortController();
    request.current = controller;
    setOpen(true);
    setPending(true);
    setView(context);
    let contactedServer = false;
    try {
      const input = evaluationInput(run, problem, execution);
      const key = await evaluationKey(input, run, execution).catch(() => null);
      if (controller.signal.aborted) return;
      const cached = key && loadCodeEvaluation(accountId, key);
      if (cached) {
        setView({ ...context, result: cached, fromCache: true });
        return;
      }
      if (dailyUsage.usage?.remaining === 0) {
        setView({ ...context, error: '오늘의 AI 사용 한도를 모두 사용했어요.', quota: true });
        return;
      }
      contactedServer = true;
      const response = await fetch('/api/code-evaluation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(55000)]),
      });
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        const quota = result?.code === 'DAILY_LIMIT';
        if (quota) dailyUsage.markExhausted(result.quota);
        setView({ ...context, error: result?.error || '평가 서버가 응답하지 않았어요. 다시 시도해 주세요.', quota });
      } else if (isCodeEvaluationResult(result)) {
        if (key && (!result.contextLimited || input.problem.contextLimited)) saveCodeEvaluation(accountId, key, result);
        setView({ ...context, result });
      } else {
        throw new Error('평가 결과를 읽지 못했습니다. 다시 시도해 주세요.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setView({ ...context,
        error: error.name === 'TimeoutError' ? '평가 시간이 초과됐습니다.' : error.message || '평가를 가져오지 못했습니다.' });
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(false);
        if (contactedServer) void dailyUsage.refresh();
      }
    }
  }

  return <>
    <span className="execution-evaluation-control" title={unavailableReason || undefined}>
      <button type="button" className="execution-evaluation" disabled={unavailable || pending} onClick={evaluate}>
        옜다평가
      </button>
    </span>
    {open && view && <EvaluationDialog view={view} close={() => setOpen(false)}
      retry={view.error && !view.quota && !pending && !unavailable ? evaluate : undefined} />}
  </>;
}
