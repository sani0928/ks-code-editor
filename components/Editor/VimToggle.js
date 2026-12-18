'use client';

import { useSyncExternalStore } from 'react';
import { vimPreferences } from '../../lib/vimPreferences';
import styles from './Vim.module.css';

export function useVim(memberId) {
  const store = vimPreferences(memberId);
  const state = useSyncExternalStore(store.subscribe, store.read, store.server);
  return { ...state, save: store.save };
}

export default function VimToggle({ memberId, quick }) {
  const { enabled, temporary, save } = useVim(memberId);
  return <>
    {quick ? enabled && <button type="button" onClick={() => save(false)}>Vim 끄기</button> :
    <button type="button" className={styles.toggle} role="switch" aria-label="Vim 키 바인딩"
      title="Vim 키 바인딩 설정 · i 입력 · Esc 일반 모드 · 다시 누르면 기본 키로 전환"
      aria-checked={enabled} onClick={() => save(!enabled)}>
      Vim <span>{enabled ? '켜짐' : '꺼짐'}</span>
    </button>}
    {temporary && <span role="status">Vim 설정은 이 탭에만 적용됩니다.</span>}
  </>;
}
