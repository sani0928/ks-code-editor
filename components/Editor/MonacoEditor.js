'use client';

import dynamic from 'next/dynamic';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { attachVim } from '../../lib/editorVim';
import { useVim } from './VimToggle';
import styles from './Vim.module.css';
import { useMobileEditor } from '../../hooks/useMobileWorkspace';
import MobileEditKeys from './MobileEditKeys';
import { attachCompletions, completionOptions, prepareJavaScript } from '../../lib/editorCompletions';
import {
  getCompletionPreferences, getDefaultCompletionPreferences, subscribeCompletionPreferences,
} from '../../lib/completionPreferences';

// Monaco Editor를 동적으로 로드 (SSR 방지)
const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
});

/**
 * Monaco Editor 래퍼 컴포넌트
 * 각 파일별로 고유한 key를 사용하여 에디터 인스턴스를 유지하고,
 * undo/redo 히스토리를 보존합니다.
 */
export default function MonacoEditorWrapper({
  memberId,
  value,
  language,
  onChange,
  onMount,
  height = '100%',
  options = {},
  onMobileCursorChange,
  editorKey,
}) {
  const [binding, setMounted] = useState(null);
  const mounted = binding?.editor;
  // React may commit an intermediate keystroke after Monaco has already
  // composed the next one. Only replay changes originating outside the editor.
  const pending = useRef(new Set());
  const applying = useRef(false);
  function handleChange(text, event) {
    if (applying.current || !onChange) return;
    pending.current.add(text);
    onChange(text, event);
  }
  useLayoutEffect(() => {
    if (!mounted?.hasModel() || value === undefined) return;
    if (value === mounted.getValue()) {
      pending.current.clear();
      return;
    }
    if (pending.current.delete(value)) return;
    pending.current.clear();
    applying.current = true;
    try {
      mounted.executeEdits('workspace', [{
        range: mounted.getModel().getFullModelRange(), text: value, forceMoveMarkers: true,
      }]);
      mounted.pushUndoStop();
    } finally {
      applying.current = false;
    }
  }, [mounted, value]);
  const vim = useVim(memberId);
  const status = useRef(null);
  const useBindings = vim.enabled && !options.readOnly;
  useEffect(() => {
    if (!mounted || !useBindings) return;
    const bar = status.current;
    let cancelled = false;
    let detach;
    bar.textContent = 'Vim 로딩 중…';
    import('monaco-vim').then(module => {
      if (cancelled || !mounted.hasModel()) return;
      bar.replaceChildren();
      detach = attachVim(mounted, bar, module);
    }).catch(() => {
      if (!cancelled) bar.textContent = 'Vim 로드 실패 · 기본 키 사용 중';
    });
    return () => {
      cancelled = true;
      detach?.();
    };
  }, [mounted, useBindings]);
  useMobileEditor(mounted, onMobileCursorChange);
  const { enabled } = useSyncExternalStore(
    subscribeCompletionPreferences, getCompletionPreferences, getDefaultCompletionPreferences,
  );
  useLayoutEffect(() => {
    if (binding?.monaco) attachCompletions(binding.editor, binding.monaco, String(memberId ?? 'guest'));
  }, [binding, memberId]);

  const defaultOptions = {
    fontSize: 14,
    minimap: { enabled: true },
    scrollBeyondLastLine: false,
    automaticLayout: true,
    wordWrap: 'on',
    lineNumbers: 'on',
    renderLineHighlight: 'all',
    selectOnLineNumbers: true,
    roundedSelection: false,
    readOnly: false,
    fontFamily: "'Consolas', 'Courier New', monospace",
    tabSize: 4,
    insertSpaces: true,
    detectIndentation: false,
    links: true,
    colorDecorators: true,
    undoRedo: 'full',
    mouseWheelZoom: true, // Ctrl + 마우스 휠로 확대/축소 활성화
    ...options,
    ...completionOptions(language, enabled),
  };

  const handleEditorDidMount = (editor, monaco) => {
    setMounted({ editor, monaco });
    // 테마 설정
    if (monaco) {
      monaco.editor.setTheme('custom-theme');
    }
    
    if (onMount) {
      onMount(editor, monaco);
    }
  };

  return (
    <>
      <MonacoEditor
        key={editorKey}
        height={useBindings ? `calc(${typeof height === 'number' ? height + 'px' : height} - 2rem)` : height}
        language={language}
        theme="custom-theme"
        defaultValue={value}
        onChange={handleChange}
        beforeMount={prepareJavaScript}
        onMount={handleEditorDidMount}
        options={defaultOptions}
      />
      {useBindings && <div className={styles.bar}>
        <div className={styles.mode} ref={status} role="status" aria-label="Vim 모드" />
        <span className={styles.hint}>i 입력 · Esc 일반</span>
        <button type="button" onClick={() => vim.save(false)}>Vim 끄기</button>
      </div>}
      {onMobileCursorChange && mounted && <MobileEditKeys editor={mounted} />}
    </>
  );
}

