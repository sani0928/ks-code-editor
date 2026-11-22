export function handleChatInputKeyDown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing
    || event.nativeEvent.keyCode === 229) return;

  event.preventDefault();
  if (!event.repeat) event.currentTarget.form?.requestSubmit();
}
