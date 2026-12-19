'use client';

import Skeleton from '../UI/Skeleton.js';
import dynamic from 'next/dynamic';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { attachVim } from '../../lib/editorVim';
import { useVim } from './VimToggle';
import styles from './Vim.module.css';
import fallbackStyles from './EditorFallback.module.css';
import { useMobileEditor } from '../../hooks/useMobileWorkspace';
import MobileEditKeys from './MobileEditKeys';
import { attachCompletions, completionOptions, prepareJavaScript } from '../../lib/editorCompletions';
import { editorPreferences } from '../../lib/completionPreferences';

// Monaco Editor를 동적으로 로드 (SSR 방지)
const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <Skeleton variant="code" label="편집기 로딩 중" />,
});

const slowLoadMs = 8000;

// 같은 페이지의 모든 편집기가 공유하는 Monaco 로드 상태.
// 로더를 직접 다시 호출하지 않고, 로더가 넣은 스크립트의 오류와 전역 monaco 등록만 관찰한다.
// 로더는 한 번 실패하면 같은 페이지에서 다시 시도할 수 없으므로 재시도는 새로고침으로 처리한다.
const monacoLoad = { status: 'pending', listeners: new Set(), stop: null };

function setMonacoStatus(status) {
  if (monacoLoad.status !== 'pending') return;
  monacoLoad.status = status;
  monacoLoad.stop?.();
  for (const listener of monacoLoad.listeners) listener();
}

function watchMonacoLoad() {
  if (window.monaco?.editor) return setMonacoStatus('loaded');
  const failed = event => {
    const src = event.target?.src;
    if (typeof src === 'string' && /\/vs\/(?:loader|editor\/)/.test(src)) setMonacoStatus('failed');
  };
  window.addEventListener('error', failed, true);
  const poll = setInterval(() => { if (window.monaco?.editor) setMonacoStatus('loaded'); }, 500);
  monacoLoad.stop = () => {
    window.removeEventListener('error', failed, true);
    clearInterval(poll);
    monacoLoad.stop = null;
  };
}

function subscribeMonacoLoad(listener) {
  monacoLoad.listeners.add(listener);
  if (monacoLoad.status === 'pending' && !monacoLoad.stop) watchMonacoLoad();
  return () => monacoLoad.listeners.delete(listener);
}

function useMonacoLoad() {
  const status = useSyncExternalStore(subscribeMonacoLoad, () => monacoLoad.status, () => 'pending');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), slowLoadMs);
    return () => clearTimeout(timer);
  }, []);
  return status === 'pending' ? slow ? 'slow' : 'loading' : status;
}

function insertIndent(event) {
  const area = event.currentTarget;
  const { selectionStart: start, selectionEnd: end, value } = area;
  const next = value.slice(0, start) + '    ' + value.slice(end);
  return { next, caret: start + 4 };
}

// Monaco를 불러오지 못해도 같은 파일 내용을 그대로 편집해 코드가 사라지지 않게 한다.
function EditorFallback({ phase, value, readOnly, onChange, simple, onSimple, onEditor, height }) {
  const escaped = useRef(false);
  const area = useRef(null);
  const message = phase === 'failed'
    ? '편집기를 불러오지 못했어요. 네트워크나 확장 프로그램이 편집기 파일을 막았을 수 있어요.'
    : phase === 'loaded' ? '편집기가 준비됐어요.' : '편집기를 불러오는 데 시간이 걸리고 있어요.';
  return <div className={fallbackStyles.fallback} data-simple={simple || undefined} style={simple ? { height } : undefined}>
    <div className={fallbackStyles.notice} role={phase === 'failed' ? 'alert' : 'status'}>
      <p>{message}{simple && ' 간편 편집 중에도 작성한 코드는 그대로 저장돼요.'}</p>
      <div>
        {phase === 'loaded'
          ? <button type="button" onClick={onEditor}>편집기로 전환</button>
          : <>
            {!simple && <button type="button" onClick={onSimple}>간편 편집으로 계속</button>}
            <button type="button" onClick={() => window.location.reload()}
              title="저장되지 않은 변경이 있으면 브라우저가 먼저 확인합니다.">새로고침해 다시 시도</button>
          </>}
      </div>
    </div>
    {simple && <textarea ref={area} className={fallbackStyles.editor} aria-label="간편 코드 편집" spellCheck={false}
      autoCapitalize="off" autoCorrect="off" value={value ?? ''} readOnly={readOnly}
      onChange={event => onChange?.(event.target.value)}
      onKeyDown={event => {
        // Tab은 들여쓰기, Esc 다음 Tab은 다음 요소로 이동한다.
        if (event.key === 'Escape') { escaped.current = true; return; }
        if (event.key === 'Tab' && !event.shiftKey && !escaped.current && !readOnly) {
          event.preventDefault();
          const { next, caret } = insertIndent(event);
          onChange?.(next);
          requestAnimationFrame(() => area.current?.setSelectionRange(caret, caret));
        }
        escaped.current = false;
      }} />}
  </div>;
}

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
  const loadPhase = useMonacoLoad();
  const [simple, setSimple] = useState(false);
  const fallbackVisible = !mounted && (simple || loadPhase === 'slow' || loadPhase === 'failed');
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
    bar.setAttribute('aria-busy', 'true');
    bar.replaceChildren();
    import('monaco-vim').then(module => {
      if (cancelled || !mounted.hasModel()) return;
      bar.removeAttribute('aria-busy');
      bar.replaceChildren();
      detach = attachVim(mounted, bar, module);
    }).catch(() => {
      if (!cancelled) {
        bar.removeAttribute('aria-busy');
        bar.textContent = 'Vim 로드 실패 · 기본 키 사용 중';
      }
    });
    return () => {
      cancelled = true;
      detach?.();
    };
  }, [mounted, useBindings]);
  useMobileEditor(mounted, onMobileCursorChange);
  const preferences = editorPreferences(memberId);
  const { enabled } = useSyncExternalStore(
    preferences.subscribe, preferences.read, preferences.server,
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

  const simpleEditing = simple || loadPhase === 'failed';
  return (
    <>
      {fallbackVisible && <EditorFallback phase={loadPhase} value={value} readOnly={options.readOnly}
        onChange={text => onChange?.(text)} simple={simpleEditing} height={height}
        onSimple={() => { setMounted(null); setSimple(true); }} onEditor={() => setSimple(false)} />}
      {!simpleEditing && <MonacoEditor
        loading={<Skeleton variant="code" label="편집기 로딩 중" />}
        key={editorKey}
        height={useBindings ? `calc(${typeof height === 'number' ? height + 'px' : height} - 2rem)` : height}
        language={language}
        theme="custom-theme"
        defaultValue={value}
        onChange={handleChange}
        beforeMount={prepareJavaScript}
        onMount={handleEditorDidMount}
        options={defaultOptions}
      />}
      {useBindings && <div className={styles.bar}>
        <div className={styles.mode} ref={status} role="status" aria-label="Vim 모드"
          title="더보기 → 편집기 설정에서 Vim을 해제할 수 있습니다." />
      </div>}
      {onMobileCursorChange && mounted && <MobileEditKeys editor={mounted} />}
    </>
  );
}

