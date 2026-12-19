'use client';

import { useEffect, useRef, useState } from 'react';
import { skeletonCodes } from '../../constants/skeletonCode';
import { getLanguageFromFile } from '../../lib/fileManager';
import { getUserCodePresets } from '../../lib/userCodePresets';
import { createExam, historyLimit, loadExamProblem, parseExamIds } from '../../lib/mockExam';
import styles from './MockExam.module.css';

export const languages = { python: 'Python', javascript: 'JavaScript', c: 'C', cpp: 'C++', java: 'Java' };

export default function ExamSetup({ initialProblem, scope, onStart, blocked }) {
  const [templates] = useState(() => getUserCodePresets(scope).templates);
  const [numbers, setNumbers] = useState(initialProblem || '1000, 1001');
  const [minutes, setMinutes] = useState('60');
  const [language, setLanguage] = useState('python');
  const [choice, setChoice] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  const available = templates.filter(item => item.language === language);
  const filename = Object.keys(skeletonCodes).find(file => getLanguageFromFile(file) === language);
  const template = choice === 'default' ? skeletonCodes[filename]
    : available.find(item => 'user-' + item.id === choice)?.body ?? '';

  async function submit(event) {
    event.preventDefault();
    if (pending.current || blocked) return;
    const controller = new AbortController();
    pending.current = controller;
    setError('');
    let current;
    try {
      const ids = parseExamIds(numbers);
      const problems = new Map();
      for (const id of ids) {
        current = id;
        setProgress(`문제 확인 중 · ${problems.size + 1}/${ids.length}`);
        const data = await loadExamProblem(id, controller.signal);
        if (controller.signal.aborted) return;
        problems.set(id, data);
      }
      onStart(createExam({ ids, minutes: Number(minutes), language, template, problems }), problems);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(current ? `${current}번 조회 실패 · ${err.name === 'TimeoutError' ? '응답 시간이 초과되었습니다.' : err.message}` : err.message);
      }
    } finally {
      pending.current = null;
      setProgress('');
    }
  }

  return (
    <form className={styles.setup} onSubmit={submit}>
      <h3>새 시험</h3>
      <fieldset disabled={Boolean(progress) || blocked}>
        <label className={styles.full}>백준 문제 번호
          <input value={numbers} onChange={e => setNumbers(e.target.value)} required maxLength={120}
            aria-describedby="exam-numbers" placeholder="1000, 1001" />
          <small id="exam-numbers">쉼표나 공백으로 최대 10문제를 구분해 주세요.</small>
        </label>
        <label>제한 시간 (분)
          <input type="number" min="1" max="360" required value={minutes} onChange={e => setMinutes(e.target.value)} />
        </label>
        <label>언어
          <select value={language} onChange={e => { setLanguage(e.target.value); setChoice(''); }}>
            {Object.entries(languages).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        <label className={styles.full}>모든 문제에 적용할 템플릿
          <select value={choice} onChange={e => setChoice(e.target.value)}>
            <option value="">빈 파일</option>
            <option value="default">기본 예제 · {filename}</option>
            {available.map(item => <option key={item.id} value={'user-' + item.id}>{item.name}</option>)}
          </select>
        </label>
      </fieldset>
      {scope === 'guest' && language !== 'python' && <p>비회원은 Python만 실행할 수 있습니다. 선택한 언어로 답안 작성은 가능합니다.</p>}
      <p>문제를 모두 불러오면 시험이 시작됩니다. 창을 닫아도 시간은 계속 흐릅니다.</p>
      <p>진행 중인 시험과 최근 결과 {historyLimit}개를 {scope === 'guest' ? '이 브라우저에 저장합니다.' : '계정에 동기화합니다. 다른 기기에서 열어도 마감 시각은 같아요.'}</p>
      {error && <p role="alert">{error}</p>}
      <div className={styles.row}>
        <button className={styles.primary} disabled={Boolean(progress) || blocked} type="submit" aria-live="polite">
          {progress || '모의시험 시작'}
        </button>
        {progress && <button type="button" onClick={() => pending.current?.abort()}>조회 취소</button>}
      </div>
    </form>
  );
}
