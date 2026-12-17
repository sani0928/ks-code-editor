'use client';

import { useRef, useSyncExternalStore } from 'react';
import {
  getCompletionPreferences, getDefaultCompletionPreferences, saveCompletionPreferences, subscribeCompletionPreferences,
} from '../../lib/completionPreferences';
import CompletionSettings from './CompletionSettings';
import styles from './CompletionDialog.module.css';

export default function CompletionDialog() {
  const dialog = useRef(null);
  const { enabled, snippetsEnabled, temporary } = useSyncExternalStore(
    subscribeCompletionPreferences, getCompletionPreferences, getDefaultCompletionPreferences,
  );

  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
      자동완성 설정
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-label="자동완성 설정">
      <CompletionSettings enabled={enabled} snippetsEnabled={snippetsEnabled}
        onChange={saveCompletionPreferences} />
      <div className={styles.footer}>
        <span role="status">{temporary ? '저장할 수 없어 이 탭에서만 적용됩니다.'
          : enabled ? '이 브라우저에 자동 저장됩니다.' : '자동완성을 켜면 제안이 다시 표시됩니다.'}</span>
        <button type="button" onClick={() => dialog.current.close()}>닫기</button>
      </div>
    </dialog>
  </>;
}
