// Keep the native modal and its focus trap until the exit transition ends.
export function dismissDialog(event, afterClose) {
  event.preventDefault();
  const dialog = event.currentTarget.closest('dialog');
  if (!dialog?.open || dialog.hasAttribute('data-closing')) return;

  dialog.setAttribute('data-closing', '');
  function finish() {
    dialog.removeAttribute('data-closing');
    if (!dialog.isConnected || !dialog.open) return;
    dialog.close();
    afterClose?.();
  }

  // Reduced motion and browsers without transitions close synchronously.
  const fade = dialog.getAnimations?.().find(animation => animation.transitionProperty === 'opacity');
  if (fade) fade.finished.then(finish, finish);
  else finish();
}
