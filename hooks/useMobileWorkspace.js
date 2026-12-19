'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

const mobileQuery = '(max-width: 768px), (pointer: coarse) and (max-width: 1024px)';
const splitQuery = '(min-width: 680px)';

function screenMode() {
  if (!window.matchMedia(mobileQuery).matches) return 'desktop';
  return window.matchMedia(splitQuery).matches ? 'wide' : 'phone';
}

function subscribe(listener) {
  const queries = [mobileQuery, splitQuery].map(query => window.matchMedia(query));
  for (const query of queries) query.addEventListener('change', listener);
  return () => {
    for (const query of queries) query.removeEventListener('change', listener);
  };
}

export function fitMobileViewport(root, viewport, fallbackHeight) {
  const height = Math.round(viewport?.height || fallbackHeight);
  root.style.setProperty('--mobile-height', `${height}px`);
  root.style.setProperty('--mobile-top', `${Math.max(0, viewport?.offsetTop || 0)}px`);
  // 화면 키보드가 열리면 visualViewport만 줄어든다. 편집 영역을 위해 상단 도구를 접는다.
  const keyboard = Math.round(fallbackHeight) - height > 120;
  root.toggleAttribute('data-compact', height < 560 || keyboard);
  root.toggleAttribute('data-short', height < 350);
  root.toggleAttribute('data-keyboard', keyboard);
}

// Keep Monaco's own model, selections and undo stack. A hidden automaticLayout
// editor can report a temporary zero-sized viewport during a tab switch.
export function watchMobileEditor(editor, positions, onCursorChange) {
  let composing = false;
  const node = editor.getDomNode();
  const visible = () => node.isConnected && node.clientHeight > 0;
  const reveal = () => {
    if (!composing && visible() && editor.hasTextFocus()) {
      const position = editor.getPosition();
      if (position) editor.revealPositionInCenterIfOutsideViewport(position);
    }
  };
  const resize = new ResizeObserver(reveal);
  resize.observe(node);
  editor.layout();
  const previous = positions.get(editor);
  if (previous) editor.setScrollPosition(previous);
  const syncCursor = () => {
    const position = editor.getPosition();
    if (position) onCursorChange(`Ln ${position.lineNumber}, Col ${position.column}`);
  };
  syncCursor();
  const subscriptions = [
    editor.onDidChangeCursorPosition(syncCursor),
    editor.onDidScrollChange(({ scrollTop, scrollLeft }) => {
      if (visible()) positions.set(editor, { scrollTop, scrollLeft });
    }),
    editor.onDidCompositionStart(() => { composing = true; }),
    editor.onDidCompositionEnd(() => { composing = false; reveal(); }),
    editor.onDidFocusEditorText(reveal),
  ];
  return () => {
    resize.disconnect();
    for (const subscription of subscriptions) subscription.dispose();
  };
}

export function useMobileWorkspace() {
  const mode = useSyncExternalStore(subscribe, screenMode, () => 'desktop');
  const isMobile = mode !== 'desktop';
  const workspaceRef = useRef(null);
  const [mobileView, setMobileView] = useState('code');

  useLayoutEffect(() => {
    if (!isMobile) return;
    const root = workspaceRef.current;
    const viewport = window.visualViewport;
    const fit = () => fitMobileViewport(root, viewport, window.innerHeight);
    fit();
    window.addEventListener('resize', fit);
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      window.removeEventListener('resize', fit);
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      root.style.removeProperty('--mobile-height');
      root.style.removeProperty('--mobile-top');
      root.removeAttribute('data-compact');
      root.removeAttribute('data-short');
      root.removeAttribute('data-keyboard');
    };
  }, [isMobile]);

  return { workspaceRef, isMobile, wide: mode === 'wide', mobileView, setMobileView };
}

export function useMobileEditor(editor, onCursorChange) {
  const positions = useRef(new WeakMap());
  useLayoutEffect(() => {
    if (editor && onCursorChange) return watchMobileEditor(editor, positions.current, onCursorChange);
  }, [editor, onCursorChange]);
}
