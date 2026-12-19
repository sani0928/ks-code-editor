'use client';

import { useEffect, useState } from 'react';
import { PiCheckBold } from 'react-icons/pi';

const doneMs = 1500;

// 복사 성공은 별도 알림 대신 같은 버튼 자리에서 잠시 보여 준다.
// copied는 성공할 때마다 증가하는 값이며, 연속 복사하면 표시 시간을 다시 센다.
export default function CopyButton({ copied = 0, className, children, ...props }) {
  const [settled, setSettled] = useState(0);
  const visible = copied > 0 && copied !== settled;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setSettled(copied), doneMs);
    return () => clearTimeout(timer);
  }, [copied]);
  return <>
    <button type="button" {...props} className={[className, 'copy-button'].filter(Boolean).join(' ')} data-copied={visible || undefined}>
      <span className="copy-button-label" aria-hidden={visible || undefined}>{children}</span>
      <span className="copy-button-done" aria-hidden={!visible || undefined}><PiCheckBold aria-hidden="true" /> 복사됨</span>
    </button>
    <span className="copy-button-status" role="status">{visible ? '코드를 복사했습니다.' : ''}</span>
  </>;
}
