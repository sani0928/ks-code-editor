'use client';

import { useState } from 'react';

export default function NewChatButton({ disabled, onConfirm }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <button type="button" className="chat-new-conversation" data-confirming={confirming}
      aria-label={confirming ? '새 대화 시작 확인' : undefined} disabled={disabled}
      onBlur={() => setConfirming(false)}
      onKeyDown={event => {
        if (event.repeat && event.key === 'Enter') event.preventDefault();
      }}
      onClick={event => {
        if (confirming) {
          setConfirming(false);
          onConfirm(event);
        } else {
          setConfirming(true);
          event.currentTarget.focus();
        }
      }}>새 대화</button>
  );
}
