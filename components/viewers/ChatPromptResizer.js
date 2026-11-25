'use client';

import { useEffect, useRef, useState } from 'react';

function getBounds(textarea) {
  const form = textarea.form;
  const workspace = form?.parentElement;
  if (!workspace?.clientHeight || !textarea.offsetHeight) return null;

  const min = Math.ceil(parseFloat(getComputedStyle(textarea).minHeight));
  const controls = form.scrollHeight - textarea.offsetHeight;
  const header = workspace.firstElementChild.offsetHeight;
  const available = workspace.clientHeight - header - controls;
  const max = Math.max(min, Math.min(180, Math.floor(workspace.clientHeight / 3), available - 64));
  return { min, max };
}

export default function ChatPromptResizer({ textareaRef, textareaId }) {
  const [range, setRange] = useState(null);
  const preferredHeight = useRef(null);
  const drag = useRef(null);

  function applyHeight(textarea, height, { min, max }) {
    const value = Math.min(max, Math.max(min, height));
    textarea.style.setProperty('--chat-prompt-height', `${value}px`);
    setRange(current => current?.min === min && current.max === max && current.value === value
      ? current : { min, max, value });
  }

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    function fitToWorkspace() {
      const bounds = getBounds(textarea);
      if (bounds) applyHeight(textarea, preferredHeight.current ?? bounds.min, bounds);
    }
    fitToWorkspace();
    const observer = new ResizeObserver(fitToWorkspace);
    observer.observe(textarea.form.parentElement);
    observer.observe(textarea.form);
    return () => observer.disconnect();
  }, [textareaRef]);

  function start(event) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const textarea = textareaRef.current;
    const bounds = getBounds(textarea);
    if (!bounds) return;
    drag.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, height: textarea.offsetHeight, bounds };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function move(event) {
    const pointer = drag.current;
    if (pointer?.id !== event.pointerId || pointer.lastY === event.clientY) return;
    pointer.lastY = event.clientY;
    preferredHeight.current = pointer.height + pointer.startY - event.clientY;
    applyHeight(textareaRef.current, preferredHeight.current, pointer.bounds);
  }

  function finish(event) {
    if (drag.current?.id !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    drag.current = null;
  }

  function resizeWithKeyboard(event) {
    const textarea = textareaRef.current;
    const bounds = getBounds(textarea);
    if (!bounds) return;
    const current = textarea.offsetHeight;
    const sizes = { ArrowUp: current + 16, ArrowDown: current - 16, Home: bounds.min, End: bounds.max };
    if (!Object.hasOwn(sizes, event.key)) return;
    event.preventDefault();
    preferredHeight.current = sizes[event.key];
    applyHeight(textarea, preferredHeight.current, bounds);
  }

  return <div className="chat-prompt-resizer" role="separator" tabIndex={0}
    aria-label="질문 입력창 높이 조절" aria-controls={textareaId} aria-orientation="horizontal"
    aria-valuemin={range?.min} aria-valuemax={range?.max} aria-valuenow={range?.value}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
    onLostPointerCapture={finish} onKeyDown={resizeWithKeyboard} />;
}
