'use client';

import Skeleton from '../UI/Skeleton.js';
import { useEffect, useMemo, useState } from 'react';
import { useCodeExecution } from '../../hooks/useCodeExecution';
import { executionNotice } from '../../lib/execution';
import { loadExamProblem, written } from '../../lib/mockExam';
import { detectThemeMode, editorTypography, resolveTheme } from '../../lib/theme';
import MonacoEditor from '../Editor/MonacoEditor';
import ProblemViewer from '../viewers/ProblemViewer';
import { languages } from './ExamSetup';
import styles from './MockExam.module.css';

function Answer({ answer, language, scope, edit, problem, typography }) {
  const [plain, setPlain] = useState(false);
  const { id, code, input } = answer;
  const remote = language !== 'python';
  const unavailable = remote && scope === 'guest' ? '로그인 후 원격 실행 가능' : !code.trim() ? '코드를 입력해 주세요.' : '';
  const runner = useCodeExecution({ problemId: id, filename: id, code, language }, problem, unavailable);
  const { activeRun, execution, stop, runSingle } = runner;
  const comparison = execution?.comparison;
  const message = executionNotice(remote ? 'remote' : 'python', activeRun?.phase, execution).message;
  const stale = runner.stale || (execution?.run && execution.run.inputText !== input);
  const label = `${id}번 ${languages[language]} 답안`;

  return <div className={styles.answer}>
    <div className={styles.toolbar}>
      <b>{languages[language]} · {remote ? '원격 실행' : '브라우저 실행'}</b>
      <button type="button" aria-pressed={plain} onClick={() => setPlain(!plain)}>간편 편집</button>
      {activeRun ? <button onClick={stop}>중지</button>
        : <button className={styles.primary} disabled={Boolean(unavailable)} onClick={() => runSingle(input)}>실행</button>}
    </div>
    <div className={styles.editor}>
      {plain ? <textarea spellCheck="false" aria-label={label} value={code} onChange={e => edit({ code: e.target.value })} />
        : <MonacoEditor value={code} language={language} editorKey={'exam-' + id} memberId={scope === 'guest' ? null : scope}
          options={{ ...typography, minimap: { enabled: false }, ariaLabel: label, tabFocusMode: true }}
          onChange={value => edit({ code: value ?? '' })} />}
    </div>
    <div className={styles.io}>
      <div>
        <div className={styles.toolbar}>
          <label htmlFor="exam-input">입력</label>
          {problem?.sampleInputs?.length > 0 && <select aria-label="예제 입력 불러오기" value=""
            onChange={e => edit({ input: problem.sampleInputs[Number(e.target.value)] })}>
            <option disabled value="">예제 선택</option>
            {problem.sampleInputs.map((_, i) => <option key={i} value={i}>예제 {i + 1}</option>)}
          </select>}
        </div>
        <textarea id="exam-input" value={input} spellCheck="false" onChange={e => edit({ input: e.target.value })} />
      </div>
      <div>
        <div className={styles.toolbar} role="status">
          {activeRun ? (activeRun.phase === 'preparing' ? '준비 중…' : '실행 중…')
            : stale ? '수정 전 결과' : comparison ? `예제 ${comparison.number} ${comparison.matches ? '일치' : '불일치'}` : '출력'}
        </div>
        <pre tabIndex={0}>{message || execution?.stdout || (!activeRun && (unavailable || (execution ? '출력 없음' : '실행 결과가 여기에 표시됩니다.')))}
          {comparison && !comparison.matches && `\n예상 출력\n${comparison.expected}`}</pre>
      </div>
    </div>
  </div>;
}

export default function ExamWorkspace({ exam, scope, styleCss, problems, edit, select }) {
  const typography = useMemo(() => editorTypography(resolveTheme(styleCss).variables), [styleCss]);
  const [cache, setCache] = useState(problems);
  const [error, setError] = useState(null);
  const [pane, setPane] = useState('problem');
  const answer = exam.answers[exam.index];
  const { id } = answer;
  const data = cache.get(id);
  const failed = error?.id === id;

  useEffect(() => {
    if (data || failed) return;
    const controller = new AbortController();
    loadExamProblem(id, controller.signal).then(problem => {
      if (!controller.signal.aborted) setCache(previous => new Map(previous).set(id, problem));
    }).catch(() => {
      if (!controller.signal.aborted) setError({ id });
    });
    return () => controller.abort();
  }, [id, data, failed]);

  return <>
    <nav className={styles.nav} aria-label="시험 문제">
      {exam.answers.map((item, index) => <button key={item.id} aria-current={index === exam.index ? 'true' : undefined}
        onClick={() => select(index)}>
        {item.flagged && '★ '}{item.id} · {written(exam, item) ? '작성' : '미작성'}
      </button>)}
    </nav>
    <div className={styles.toolbar}>
      <a href={'https://www.acmicpc.net/problem/' + id} target="_blank" rel="noopener noreferrer">
        {id} · {answer.title} ↗
      </a>
      {exam.ended === null && <button aria-pressed={answer.flagged} onClick={() => edit({ flagged: !answer.flagged })}>
        {answer.flagged ? '★' : '☆'} 다시 보기
      </button>}
      <button className={styles.switch} onClick={() => setPane(pane === 'problem' ? 'code' : 'problem')}>
        {pane === 'problem' ? '답안 보기' : '문제 보기'}
      </button>
    </div>
    <div className={styles.panes} data-pane={pane}>
      <section aria-label="문제 본문" className={styles.problem}>
        {data ? <ProblemViewer key={id} html={data.problemHtml} css={styleCss} problemNumber={id}
          themeMode={styleCss ? detectThemeMode(styleCss) : 'dark'} />
          : failed ? <p role="alert">문제 조회에 실패했습니다. 답안은 유지됩니다. <button onClick={() => setError(null)}>다시 시도</button></p>
            : <Skeleton variant="article" label="문제 불러오는 중" />}
      </section>
      <Answer typography={typography} key={id} scope={scope} language={exam.language} answer={answer} edit={edit} problem={data?.problemInfo} />
    </div>
  </>;
}
