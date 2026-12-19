'use client';

import { useDrop, useDragLayer } from 'react-dnd';

const ItemTypes = {
  TAB: 'tab',
  FILE: 'file',
};

/**
 * 새 그룹 생성 드롭 영역 컴포넌트
 */
export default function NewGroupDropZone({ onDrop, isVisible }) {
  const [{ isOver }, drop] = useDrop({
    accept: [ItemTypes.TAB, ItemTypes.FILE],
    drop: (item) => {
      onDrop(item);
    },
    collect: (monitor) => ({
      isOver: monitor.isOver(),
    }),
  });

  const isDragging = useDragLayer((monitor) => monitor.isDragging());

  if (!isVisible || !isDragging) return null;

  return <div ref={drop} className="workspace-drop-zone" data-over={isOver || undefined} />;
}
