import { useEffect, useState } from 'react';
import { aiProgressEnabled } from '../../lib/aiProgress.js';
import styles from './AiProgress.module.css';

const messages = {
  hint: ['질문을 읽어 볼게요.', '어디서 막혔는지 살펴볼게요.', '지금 단계에 맞춰 설명을 정리할게요.'],
  evaluation: ['작성한 코드를 읽어 볼게요.', '코드와 실행 결과를 함께 살펴볼게요.', '피드백을 정리하고 있어요.'],
  counterexample: ['문제 조건을 살펴볼게요.', '놓치기 쉬운 입력을 찾아볼게요.', '기존 테스트와 다른 경우를 살펴볼게요.'],
  recommend: ['어떤 문제를 찾고 있는지 살펴볼게요.', '추천 조건을 정리해 볼게요.', '조건에 맞는 문제를 살펴보고 있어요.'],
  curriculum: ['학습 목표를 살펴볼게요.', '주차별로 풀 문제를 찾아볼게요.', '학습 시간에 맞춰 계획을 정리할게요.'],
};

export default function AiProgress({ kind, text, children }) {
  const [index, setIndex] = useState(0);
  const phrases = messages[kind];
  useEffect(() => {
    if (!aiProgressEnabled || text || index >= phrases.length - 1) return;
    const timer = setTimeout(() => setIndex(i => i + 1), 4000);
    return () => clearTimeout(timer);
  }, [text, index, phrases]);
  if (!aiProgressEnabled) return children ?? null;
  const message = text || phrases[index];
  return <>
    <span className={styles.status} data-ai={kind} role="status" aria-atomic="true">
      <span key={message}>{message}</span>
    </span>
    {children && <span aria-hidden="true">{children}</span>}
  </>;
}
