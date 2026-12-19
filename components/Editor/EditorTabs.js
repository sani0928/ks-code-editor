'use client';

import { useDrag } from 'react-dnd';
import { adminTabId, adminTabLabel } from '../../lib/editorTabs';

export const editorTabId = (groupId, filename) => `tab-${groupId}-${encodeURIComponent(filename)}`;

export default function DraggableTab({ filename, groupId, isActive, onClose, onClick, onDoubleClick }) {
  const label = filename === adminTabId ? adminTabLabel : filename;
  const [{ isDragging }, drag] = useDrag({
    type: 'tab',
    item: { filename, groupId, type: 'tab' },
    canDrag: filename !== adminTabId,
    collect: monitor => ({ isDragging: monitor.isDragging() }),
  });
  const id = editorTabId(groupId, filename);

  function close(event) {
    const list = event.currentTarget.closest('[role="tablist"]');
    onClose(event);
    if (event.type === 'keydown' || event.detail === 0) {
      requestAnimationFrame(() => {
        (list?.querySelector('[aria-selected="true"]') || document.querySelector('.workspace-editor-group[data-active="true"] [aria-selected="true"]'))?.focus();
      });
    }
  }

  function navigate(event) {
    if (event.key === 'Delete') {
      event.preventDefault();
      close(event);
      return;
    }
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const tabs = [...event.currentTarget.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(event.currentTarget);
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[target]?.focus();
    tabs[target]?.click();
  }

  return (
    <div ref={drag} className="workspace-tab" data-active={isActive} data-dragging={isDragging || undefined}>
      <button type="button" role="tab" title={label} id={id} aria-controls={`${id}-panel`} aria-selected={isActive}
        tabIndex={isActive ? 0 : -1} onClick={onClick} onDoubleClick={onDoubleClick} onKeyDown={navigate}>
        {label}
      </button>
      <button className="workspace-tab-close" type="button" aria-label={`${label} 닫기`}
        tabIndex={isActive ? 0 : -1} onClick={close}>×</button>
    </div>
  );
}
