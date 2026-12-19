'use client';

import { useId } from 'react';

export function Button({ variant = 'secondary', busy, disabled, type = 'button', ...props }) {
  return <button type={type} data-ks-button={variant} aria-busy={busy || undefined}
    disabled={busy || disabled} {...props} />;
}

export function Tooltip({ children }) {
  return <span data-ks-tooltip="" aria-hidden="true">{children}</span>;
}

export function IconButton({ label, children, ...props }) {
  return <Button aria-label={label} variant="icon" {...props}>
    {children}<Tooltip>{label}</Tooltip>
  </Button>;
}

export function Input(props) {
  return <input data-ks-field="" {...props} />;
}

export function Select(props) {
  return <select data-ks-field="" {...props} />;
}

export function Checkbox(props) {
  return <input type="checkbox" data-ks-check="" {...props} />;
}

export function Switch(props) {
  return <Checkbox role="switch" {...props} />;
}

// Callers own showModal/close so nested confirmations can choose their focus target.
export function Dialog({ size = 'regular', ...props }) {
  return <dialog data-ks-dialog={size} {...props} />;
}

export function Dropdown(props) {
  return <div data-ks-dropdown="" popover="auto" {...props} />;
}

export function Tabs({ label, tabs, selected, onSelect, prefix }) {
  const uid = useId();
  const id = prefix || uid;
  function navigate(event) {
    const next = { ArrowRight: (selected + 1) % tabs.length,
      ArrowLeft: (selected + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    event.currentTarget.children[next].focus();
    onSelect(next);
  }
  return <>
    <div data-ks-tabs="" role="tablist" aria-label={label} onKeyDown={navigate}>
      {tabs.map(([name], i) => <button key={name} type="button" role="tab"
        id={id + '-tab-' + i} aria-controls={id + '-panel-' + i} aria-selected={selected === i}
        tabIndex={selected === i ? 0 : -1} onClick={() => onSelect(i)}>{name}</button>)}
    </div>
    {tabs.map(([name, panel], i) => <div key={name} role="tabpanel" tabIndex={0}
      id={id + '-panel-' + i} aria-labelledby={id + '-tab-' + i} hidden={selected !== i}>{panel}</div>)}
  </>;
}

export function Badge(props) {
  return <span data-ks-badge="" {...props} />;
}

export function Toast({ error, ...props }) {
  return <p data-ks-toast="" role={error ? 'alert' : 'status'} {...props} />;
}

export function ProgressBar({ ratio, label, description, role = 'progressbar', ...props }) {
  const percent = Number.isFinite(ratio) ? Math.max(0, Math.min(100, ratio * 100)) : 0;
  return <span data-ks-meter="" role={role} aria-label={label} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={percent} aria-valuetext={description} {...props}>
    <span style={{ width: percent + '%' }} />
  </span>;
}

export function EmptyState(props) {
  return <p data-ks-empty="" {...props} />;
}
