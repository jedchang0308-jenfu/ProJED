import { APP_VERSION_NAVIGATION_KEY } from './pwaVersionPin';
import { PWA_RELOAD_RESERVATION_KEY } from './pwaReloadSafety';

const TYPE = 'PROJED_PWA_SAFE_UPDATE_V1';
type Round = { id: string; target: string; expiresAt: number; worker: ServiceWorker; committed: boolean };
type Options = {
  currentVersion(): string | null;
  targetVersion(): string | null;
  eligible(): boolean;
  safe(): Promise<boolean>;
  worker(target: string): Promise<ServiceWorker | null>;
  navigate(target: string): void;
};

/** Live acknowledgements, never heartbeat/TTL inference. No business data is sent. */
export function installAutomaticPwaUpdate(options: Options) {
  let reservation: Round | null = null;
  let initiating: string | null = null;
  let inFlight = false;
  let retryRequested = false;
  let disposed = false;
  let interactionRevision = 0;
  let reservationTimer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => { reservation = null; clearTimeout(reservationTimer); };
  const abort = () => {
    interactionRevision++;
    const round = reservation;
    clear();
    if (round) round.worker.postMessage({ type: TYPE, phase: 'abort', roundId: round.id });
  };
  const hasNavigationReservation = () => {
    try {
      return Boolean(sessionStorage.getItem(PWA_RELOAD_RESERVATION_KEY)
        || sessionStorage.getItem(APP_VERSION_NAVIGATION_KEY));
    } catch { return true; }
  };
  const eligible = () => !disposed && navigator.onLine && options.eligible() && !hasNavigationReservation();
  const onMessage = (event: MessageEvent) => {
    const message = event.data;
    if (message?.type !== TYPE) return;
    if (message.phase === 'release') {
      // The initiator retains its guard until the result port performs readback.
      if (reservation?.id === message.roundId && initiating !== message.roundId) clear();
      return;
    }
    const port = event.ports[0];
    if (!port || !['prepare', 'commit'].includes(message.phase)) return;
    const revision = interactionRevision;
    const reply = (ok: boolean) => {
      port.postMessage({ type: TYPE, phase: message.phase, roundId: message.roundId, targetVersion: message.targetVersion, ok });
      port.close();
    };
    void (async () => {
      if (!event.source || typeof (event.source as ServiceWorker).scriptURL !== 'string'
        || new URL((event.source as ServiceWorker).scriptURL).origin !== location.origin
        || typeof message.roundId !== 'string' || message.roundId.length > 128
        || typeof message.expiresAt !== 'number' || message.expiresAt <= Date.now()
        || message.expiresAt > Date.now() + 8000 || !eligible()) return reply(false);
      // Do not undo an explicit Later decision, even when another tab initiates.
      const current = options.currentVersion();
      const pending = options.targetVersion();
      if (current !== message.targetVersion && pending !== message.targetVersion) return reply(false);
      if (message.phase === 'commit') {
        if (!reservation || reservation.id !== message.roundId || reservation.worker !== event.source
          || reservation.target !== message.targetVersion) return reply(false);
      } else if (reservation) return reply(false);
      if (!await options.safe() || revision !== interactionRevision || !eligible()) return reply(false);
      if (message.phase === 'prepare') {
        reservation = { id: message.roundId, target: message.targetVersion, expiresAt: message.expiresAt,
          worker: event.source as ServiceWorker, committed: false };
        clearTimeout(reservationTimer);
        reservationTimer = setTimeout(abort, Math.max(0, message.expiresAt - Date.now()));
      } else if (reservation) reservation.committed = true;
      reply(true);
    })().catch(() => reply(false));
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  // Cancel the update and let the very first user event proceed unchanged.
  const events = ['beforeinput', 'keydown', 'pointerdown', 'compositionstart', 'submit'] as const;
  events.forEach(name => window.addEventListener(name, abort, true));
  window.addEventListener('offline', abort);
  window.addEventListener('pagehide', abort);

  const attempt = async () => {
    if (inFlight) { retryRequested = true; return false; }
    if (!eligible() || document.visibilityState !== 'visible') return false;
    const target = options.targetVersion();
    if (!target || target === options.currentVersion()) return false;
    inFlight = true;
    const revision = interactionRevision;
    const id = crypto.randomUUID();
    initiating = id;
    try {
      if (!await options.safe() || revision !== interactionRevision || !eligible()) return false;
      const worker = await options.worker(target);
      if (!worker || revision !== interactionRevision || !eligible()) return false;
      const channel = new MessageChannel();
      const granted = await new Promise<boolean>(resolve => {
        const finish = (ok: boolean) => { clearTimeout(timer); channel.port1.close(); resolve(ok); };
        const timer = setTimeout(() => finish(false), 8500);
        channel.port1.onmessage = event => {
          const reply = event.data;
          if (reply?.type !== TYPE || reply.roundId !== id) return;
          if (reply.phase === 'result') finish(reply.ok === true && reply.targetVersion === target);
          else if (reply.phase === 'done') finish(false);
        };
        worker.postMessage({ type: TYPE, phase: 'request', roundId: id, targetVersion: target }, [channel.port2]);
      });
      if (!granted || !reservation?.committed || reservation.id !== id || reservation.expiresAt <= Date.now()
        || revision !== interactionRevision || !eligible() || document.visibilityState !== 'visible'
        || options.targetVersion() !== target || !await options.safe()) return false;
      if (revision !== interactionRevision || !eligible() || document.visibilityState !== 'visible'
        || reservation.expiresAt <= Date.now() || options.targetVersion() !== target) return false;
      if (revision !== interactionRevision || !reservation || reservation.expiresAt <= Date.now()) return false;
      options.navigate(target);
      return true;
    } catch { return false; }
    finally {
      initiating = null; inFlight = false; clear();
      if (retryRequested) {
        retryRequested = false;
        setTimeout(() => { if (!disposed) void attempt(); }, 500);
      }
    }
  };
  return { attempt, isReserved: () => Boolean(reservation), dispose: () => {
    disposed = true; abort(); navigator.serviceWorker.removeEventListener('message', onMessage);
    events.forEach(name => window.removeEventListener(name, abort, true));
    window.removeEventListener('offline', abort); window.removeEventListener('pagehide', abort);
  } };
}
