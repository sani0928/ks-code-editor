const typingInterval = 26;
const finishWindow = 1300;

export function createChatTyping(onUpdate, signal) {
  const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let text = '';
  let shown = 0;
  let timer = null;
  let finishAt = null;
  let stopped = false;
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    resolveDone();
  }

  function advance() {
    timer = null;
    if (stopped) return;
    const remaining = text.length - shown;
    if (remaining > 0) {
      const now = performance.now();
      if (reducedMotion.matches || document.hidden || (finishAt !== null && now >= finishAt)) {
        shown = text.length;
      } else {
        const ticksLeft = finishAt === null ? 32 : Math.max(1, Math.ceil((finishAt - now) / typingInterval));
        let count = Math.max(1, Math.ceil(remaining / Math.min(32, ticksLeft)));
        for (const { segment } of segmenter.segment(text.slice(shown))) {
          shown += segment.length;
          if (--count === 0) break;
        }
      }
      onUpdate(text.slice(0, shown));
    }
    if (shown < text.length) timer = setTimeout(advance, typingInterval);
    else if (finishAt !== null) stop();
  }

  function push(value) {
    if (stopped) return;
    text = value;
    if (timer === null) advance();
  }

  function finish(value) {
    finishAt = performance.now() + finishWindow;
    push(value);
    return done;
  }

  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  return { push, finish, stop };
}
