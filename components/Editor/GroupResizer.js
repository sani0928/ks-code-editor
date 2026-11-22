"use client";

import { useEffect, useRef, useState } from "react";

export default function GroupResizer({ leftGroupId, rightGroupId, leftPercent, onResize }) {
  const drag = useRef(null);
  const frame = useRef(null);
  const [resizing, setResizing] = useState(false);

  function cancelFrame() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }

  useEffect(() => cancelFrame, []);

  function resize(handle, leftPixels) {
    const available = handle.parentElement.clientWidth - handle.offsetWidth;
    if (available <= 0) return;
    const minimum = Math.min(50, Math.max(15, 200 / available * 100));
    const percent = Math.min(100 - minimum, Math.max(minimum, leftPixels / available * 100));
    onResize(leftGroupId, rightGroupId, percent, 100 - percent);
  }

  function resizeAtPointer(handle, pointer) {
    resize(handle, pointer.x - handle.parentElement.getBoundingClientRect().left - pointer.grabOffset);
  }

  function handlePointerDown(event) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const handle = event.currentTarget;
    const grabOffset = event.clientX - handle.getBoundingClientRect().left;
    handle.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, startX: event.clientX, grabOffset };
    setResizing(true);
    event.preventDefault();
  }

  function handlePointerMove(event) {
    const pointer = drag.current;
    if (pointer?.id !== event.pointerId) return;
    pointer.x = event.clientX;
    if (frame.current !== null) return;
    const handle = event.currentTarget;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      resizeAtPointer(handle, pointer);
    });
  }

  function finish(event) {
    const pointer = drag.current;
    if (pointer?.id !== event.pointerId) return;
    const handle = event.currentTarget;
    cancelFrame();
    drag.current = null;
    if (event.type === "pointerup" && (pointer.x !== pointer.startX || event.clientX !== pointer.startX)) {
      resizeAtPointer(handle, { ...pointer, x: event.clientX });
    }
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    setResizing(false);
  }

  function handleKeyDown(event) {
    const handle = event.currentTarget;
    const current = handle.offsetLeft;
    const positions = { ArrowLeft: current - 16, ArrowRight: current + 16, Home: 0, End: handle.parentElement.clientWidth };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    resize(handle, positions[event.key]);
  }

  return (
    <div
      className="workspace-group-resizer"
      role="separator"
      tabIndex={0}
      aria-label="편집기 너비 조절"
      aria-orientation="vertical"
      aria-valuenow={Math.round(leftPercent)}
      data-resizing={resizing}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onKeyDown={handleKeyDown}
    />
  );
}
