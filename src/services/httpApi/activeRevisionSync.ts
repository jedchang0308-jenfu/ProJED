const interval = 5_000;
const idleAfter = 2 * interval;

// Only the focused, visible client keeps the live collaboration cadence.
// Returning to a parked board always rechecks revisions before the next tick.
export function installActiveRevisionSync(
  refresh: () => void,
  events: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  page: Pick<Document, 'visibilityState' | 'hasFocus' | 'addEventListener' | 'removeEventListener'> = document,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastInput = 0;
  let offline = globalThis.navigator?.onLine === false;
  const visible = () => page.visibilityState === 'visible';
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const tick = () => {
    timer = undefined;
    if (!visible() || !page.hasFocus() || Date.now() - lastInput >= idleAfter) return;
    refresh();
    timer = setTimeout(tick, interval);
  };
  const resume = () => {
    if (offline || !visible()) return;
    lastInput = Date.now();
    if (timer !== undefined) return;
    refresh();
    timer = setTimeout(tick, interval);
  };
  const visibility = () => {
    if (!visible()) stop();
    else if (page.hasFocus()) {
      resumedFromVisibility = true;
      queueMicrotask(() => { resumedFromVisibility = false; });
      resume();
    }
  };
  const disconnect = () => {
    offline = true;
    stop();
  };
  const reconnect = () => {
    offline = false;
    stop();
    if (page.hasFocus()) resume();
  };
  // A cookie may have changed in another window even if the live timer hasn't fired.
  let resumedFromVisibility = false;
  const focus = () => {
    if (resumedFromVisibility) return;
    stop();
    resume();
  };
  events.addEventListener('focus', focus);
  const activity = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
  for (const name of activity) events.addEventListener(name, resume, { passive: true, capture: true });
  events.addEventListener('blur', stop);
  events.addEventListener('online', reconnect);
  events.addEventListener('offline', disconnect);
  page.addEventListener('visibilitychange', visibility);
  resume();
  const dispose = () => {
    stop();
    for (const name of activity) events.removeEventListener(name, resume, { capture: true });
    events.removeEventListener('focus', focus);
    events.removeEventListener('blur', stop);
    events.removeEventListener('online', reconnect);
    events.removeEventListener('offline', disconnect);
    page.removeEventListener('visibilitychange', visibility);
  };
  return {
    dispose,
    // A remote edit is activity too. Permit recovery from a failed reload
    // without waking a background tab or creating an endless retry loop.
    changed() {
      if (timer !== undefined && visible() && page.hasFocus()) lastInput = Date.now();
    },
  };
}
