'use client';

import { useId } from 'react';
import styles from './CompletionSettings.module.css';

const options = [
  { key: 'enabled', label: '자동완성', description: '입력 중에 완성 후보를 표시합니다.' },
  { key: 'snippetsEnabled', label: '알고리즘 스니펫', description: 'BFS, 이분 탐색 같은 기본 코드 틀을 제안합니다.' },
];

export default function CompletionSettings({ enabled, snippetsEnabled, onChange }) {
  const id = useId();
  const values = { enabled, snippetsEnabled };

  return (
    <fieldset className={styles.group}>
      <legend className={styles.heading}>편집기 제안</legend>
      {options.map(({ key, label, description }) => (
        <label className={styles.option} key={key}>
          <span className={styles.copy}>
            <span className={styles.label} id={`${id}-${key}-label`}>{label}</span>
            <span className={styles.description} id={`${id}-${key}-description`}>{description}</span>
          </span>
          <input
            className={styles.toggle}
            type="checkbox"
            role="switch"
            checked={values[key]}
            aria-labelledby={`${id}-${key}-label`}
            aria-describedby={`${id}-${key}-description`}
            onChange={(event) => onChange({ ...values, [key]: event.currentTarget.checked })}
          />
        </label>
      ))}
    </fieldset>
  );
}
