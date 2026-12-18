'use client';

import dynamic from 'next/dynamic';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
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
  value,
  language,
  onChange,
  onMount,
  height = '100%',
  options = {},
  onMobileCursorChange,
  editorKey,
  completionScope
}) {
  const [mounted, setMounted] = useState(null);
  useMobileEditor(mounted?.editor, onMobileCursorChange);
  const { enabled } = useSyncExternalStore(
    subscribeCompletionPreferences, getCompletionPreferences, getDefaultCompletionPreferences,
  );
  useLayoutEffect(() => {
    if (mounted?.monaco) attachCompletions(mounted.editor, mounted.monaco, completionScope);
  }, [mounted, completionScope]);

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
    cursorStyle: 'line',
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
        height={height}
        language={language}
        theme="custom-theme"
        value={value}
        onChange={onChange}
        beforeMount={prepareJavaScript}
        onMount={handleEditorDidMount}
        options={defaultOptions}
      />
      {onMobileCursorChange && mounted && <MobileEditKeys editor={mounted.editor} />}
    </>
  );
}

