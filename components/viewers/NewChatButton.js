'use client';

import { useState } from 'react';
import { GoPlus } from 'react-icons/go';

export function ConfirmChatButton({ className, label, confirmLabel, disabled, onConfirm, children }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <button type="button" className={`chat-confirm-action ${className}`}
      data-confirming={confirming} title={label}
      aria-label={confirming ? confirmLabel : label} disabled={disabled}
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
      }}>{children}</button>
  );
}

export default function NewChatButton({ disabled, onConfirm }) {
  return (
    <ConfirmChatButton className="chat-new-conversation chat-header-icon" label="새 대화" confirmLabel="새 대화 시작 확인"
      disabled={disabled} onConfirm={onConfirm}>
      <GoPlus aria-hidden="true" />
    </ConfirmChatButton>
  );
}
