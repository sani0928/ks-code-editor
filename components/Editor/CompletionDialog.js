'use client';

import { PiX } from 'react-icons/pi';
import { dismissDialog } from '../../lib/dialogMotion.js';
import { createPortal } from 'react-dom';
import { useCallback, useId, useRef, useState, useSyncExternalStore } from 'react';
import { editorPreferences, sharedPreferences } from '../../lib/completionPreferences';
import { getEmptyCodePresets, getUserCodePresets, subscribeUserCodePresets } from '../../lib/userCodePresets';
import VimToggle from './VimToggle.js';
import CompletionSettings from './CompletionSettings';
import PresetSettings from './PresetSettings';
import styles from './CompletionDialog.module.css';

const sections = [
  ['completion', '자동완성'],
  ['templates', '코드 템플릿'],
  ['snippets', '사용자 스니펫'],
];

export default function CompletionDialog({ scope, memberId, tools }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [section, setSection] = useState('completion');
  const preferences = editorPreferences(memberId);
  const { enabled, snippetsEnabled, temporary } = useSyncExternalStore(
    preferences.subscribe, preferences.read, preferences.server,
  );
  const subscribe = useCallback(listener => subscribeUserCodePresets(scope, listener), [scope]);
  const snapshot = useCallback(() => getUserCodePresets(scope), [scope]);
  const presets = useSyncExternalStore(subscribe, snapshot, getEmptyCodePresets);

  const trigger = <button type="button" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
      편집기 설정
    </button>;
  return <>
    {tools ? createPortal(trigger, tools) : trigger}
    <dialog ref={dialog} onCancel={dismissDialog} className={styles.dialog} aria-labelledby={titleId}>
      <div data-window-sticky="">
        <header data-window-head="" className={styles.header}>
          <div>
            <h2 id={titleId}>편집기 설정</h2>
            <p>{scope === 'guest' ? '비회원 · 이 브라우저에 저장' : '현재 계정 · 설정과 프리셋 동기화'}</p>
          </div>
          <button type="button" data-window-close="" aria-label="닫기" autoFocus onClick={dismissDialog}><PiX aria-hidden="true" /></button>
        </header>
        <div data-window-nav="" className={styles.sections} role="group" aria-label="설정 항목">
          {sections.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={value === section} onClick={() => setSection(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <section hidden={section !== 'completion'} aria-label="자동완성 설정">
        <CompletionSettings enabled={enabled} snippetsEnabled={snippetsEnabled} onChange={preferences.save} />
        <p role="status" className={styles.help}>{temporary ? '저장할 수 없어 이 탭에서만 적용됩니다.'
          : enabled ? '제안 설정은 이 브라우저에 자동 저장됩니다.' : '자동완성을 켜면 제안이 다시 표시됩니다.'}</p>
        {memberId != null && <ImportPreferences key={scope} save={preferences.save} />}
      </section>
      <PresetSettings key={scope + ':templates'} scope={scope} kind="templates" entries={presets.templates}
        hidden={section !== 'templates'} />
      {section === 'snippets' && (!enabled || !snippetsEnabled) &&
        <button type="button" onClick={() => setSection('completion')}>스니펫 제안이 꺼져 있어요 · 자동완성 설정</button>}
      <PresetSettings key={scope + ':snippets'} scope={scope} kind="snippets" entries={presets.snippets}
        hidden={section !== 'snippets'} />
      <div className={styles.keymap}><strong>키 바인딩</strong><VimToggle memberId={memberId} /></div>
    </dialog>
  </>;
}

function ImportPreferences({ save }) {
  const [message, setMessage] = useState('');
  function importShared() {
    const patch = sharedPreferences();
    const items = ['enabled' in patch && '자동완성·스니펫 제안', 'language' in patch && '힌트 언어'].filter(Boolean);
    if (!items.length) return setMessage('이 브라우저에 가져올 공용 설정이 없습니다.');
    if (!window.confirm('현재 계정의 ' + items.join(', ') + ' 설정을 공용 설정으로 덮어쓸까요?')) return;
    save(patch);
    setMessage('공용 설정을 적용했습니다.');
  }
  return <>
    <button type="button" onClick={importShared}>공용 설정 가져오기</button>
    <span role="status">{message}</span>
  </>;
}
