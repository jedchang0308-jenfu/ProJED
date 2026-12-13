/** Foreground transitions renew once. Polling and hidden tabs never extend a login. */
export function installForegroundSessionRenewal(
  renew: (signal: AbortSignal) => Promise<void | false>,
  events: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  visibility: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document,
): () => void {
  let pending = false;
  let stopped = false;
  let lastSuccess = -Infinity;
  let lastInteractionAttempt = -Infinity;
  const controller = new AbortController();
  const onForeground = () => {
    if (stopped || pending || visibility.visibilityState !== 'visible' || Date.now() - lastSuccess < 12 * 60 * 60_000) return;
    pending = true;
    void renew(controller.signal).then(result => { if (result !== false) lastSuccess = Date.now(); }, () => {
      // Caller distinguishes revoked identity from transient network failures.
    }).finally(() => { pending = false; });
  };
  const onInteraction = () => {
    if (Date.now() - lastInteractionAttempt < 60_000) return;
    lastInteractionAttempt = Date.now();
    onForeground();
  };
  events.addEventListener('pointerdown', onInteraction);
  events.addEventListener('keydown', onInteraction);
  events.addEventListener('focus', onForeground);
  events.addEventListener('online', onForeground);
  visibility.addEventListener('visibilitychange', onForeground);
  onForeground();
  return () => {
    stopped = true;
    controller.abort();
    events.removeEventListener('pointerdown', onInteraction);
    events.removeEventListener('keydown', onInteraction);
    events.removeEventListener('focus', onForeground);
    events.removeEventListener('online', onForeground);
    visibility.removeEventListener('visibilitychange', onForeground);
  };
}
