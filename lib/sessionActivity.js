const fiveMinutes = 300_000;
const day = 86_400_000;
const maxDelay = 2_147_000_000;
const channelName = 'ksc-session-change';

export function notifySessionChange() {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(channelName);
  channel.postMessage('verify');
  channel.close();
}

// Keep the deadline local to this account. A response never installs another
// workspace, and neither timers nor messages from other tabs count as activity.
export function watchSession(account, serverOffset, onExpired, win = window) {
  const doc = win.document;
  const controller = new AbortController();
  const { signal } = controller;
  const channel = win.BroadcastChannel && new win.BroadcastChannel(channelName);
  let deadline = Date.parse(account.expiresAt) - serverOffset;
  let nextActivity = 0;
  let timer;
  let pending = false;
  let queued = false;
  let queuedVisit = false;

  function schedule() {
    win.clearTimeout(timer);
    const left = deadline - Date.now();
    timer = win.setTimeout(() => {
      if (deadline > Date.now()) schedule();
      else void check(false);
    }, Math.min(maxDelay, Math.max(0, left)));
  }

  async function check(visit) {
    if (signal.aborted || win.navigator.onLine === false || (visit && doc.hidden)) return;
    if (pending) {
      queued = true;
      queuedVisit ||= visit;
      return;
    }
    pending = true;
    if (visit) nextActivity = Date.now() + fiveMinutes;
    try {
      const response = await win.fetch('/api/auth/session', {
        method: visit ? 'POST' : 'GET', cache: 'no-store',
        headers: visit ? { 'X-Member-Id': account.id } : {},
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      });
      if (signal.aborted) return;
      if (response.status === 401 || response.status === 403) return expire();
      if (!response.ok) throw new Error();
      const { user, serverNow } = await response.json();
      if (signal.aborted) return;
      // A second tab may have replaced the cookie while this POST was in
      // flight. Read the current cookie before closing the original workspace.
      if (visit && !user) {
        queued = true;
        queuedVisit = false;
        return;
      }
      if (user?.id !== account.id) return expire();
      const now = Date.now();
      const serverTime = Date.parse(serverNow) || now;
      const remaining = Date.parse(user.expiresAt) - serverTime;
      if (!Number.isFinite(remaining) || remaining <= 0) return expire();
      const previous = deadline;
      deadline = now + remaining;
      schedule();
      if (visit) {
        // Allow the first real input after KST midnight to count for the new day.
        const untilMidnight = day - (serverTime + 9 * 3600000) % day;
        nextActivity = now + Math.min(fiveMinutes, untilMidnight);
        if (deadline > previous + 1000) channel?.postMessage('verify');
      }
    } catch {
      if (signal.aborted) return;
      // A failed request is not proof of logout. Retry reads only, without
      // replaying old input after a disconnect.
      if (visit) nextActivity = Date.now() + 15000;
      if (deadline <= Date.now()) {
        win.clearTimeout(timer);
        timer = win.setTimeout(() => void check(false), 60000);
      }
    } finally {
      pending = false;
      if (queued && !signal.aborted) {
        const visitAgain = queuedVisit && !doc.hidden && Date.now() >= nextActivity;
        queued = queuedVisit = false;
        void check(visitAgain);
      }
    }
  }

  function stop() {
    controller.abort();
    win.clearTimeout(timer);
    channel?.close();
  }
  function expire() {
    stop();
    onExpired();
  }
  function visible() {
    if (!doc.hidden) void check(Date.now() >= nextActivity);
  }
  function input(event) {
    if (event.isTrusted && !doc.hidden && Date.now() >= nextActivity) void check(true);
  }
  // Wheel, touch and keyboard cover user scrolling without counting layout
  // changes or scrollIntoView() as input. Never inspect keys or coordinates.
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel']) {
    win.addEventListener(type, input, { capture: true, passive: true, signal });
  }
  doc.addEventListener('visibilitychange', visible, { signal });
  win.addEventListener('pageshow', visible, { signal });
  win.addEventListener('online', () => void check(false), { signal });
  if (channel) channel.onmessage = () => void check(false);
  schedule();
  if (!doc.hidden) void check(true);
  return stop;
}
