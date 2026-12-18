import { useMemo } from 'react';
import { workspaceDiff } from '../../lib/workspaceDiff';
import styles from './WorkspaceDiff.module.css';

export default function WorkspaceDiff({ label, before, after }) {
  const result = useMemo(() => workspaceDiff(before, after), [before, after]);
  if (result.message) return <p role="status">{result.message}</p>;
  return <section className={styles.diff} aria-label="줄별 변경 내용">
    <div className={styles.summary} role="status">
      <strong>{label} → 현재 작업</strong>
      <span className={styles.added}>+ {result.added}줄 추가</span>
      <span className={styles.removed}>− {result.removed}줄 삭제</span>
    </div>
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="변경 코드">
      <table>
        <thead><tr><th scope="col">이전</th><th scope="col">현재</th><th scope="col">코드</th></tr></thead>
        <tbody>
          {result.rows.map((row, index) => row.skipped
            ? <tr key={index}><td colSpan={3} className={styles.skipped}>⋯ 동일한 {row.skipped}줄 생략</td></tr>
            : <tr key={index} className={styles[row.kind]}>
              <td>{row.oldLine}</td><td>{row.newLine}</td>
              <td><span>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' '}</span><code>{row.text || ' '}</code></td>
            </tr>)}
        </tbody>
      </table>
    </div>
  </section>;
}
