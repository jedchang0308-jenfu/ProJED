let paused = false;
let serviceNotice = '';
let collapsedNotice = '';
export const getCollapsedNotice = () => collapsedNotice;
const noticeObservers = new Set<() => void>();
export const getServiceNotice = () => serviceNotice;
export function subscribeServiceNotice(listener: () => void) {
  noticeObservers.add(listener);
  return () => { noticeObservers.delete(listener); };
}
function publishServiceNotice(value: string, collapsed: boolean) {
  const next = collapsed ? value : '';
  if (serviceNotice === value && collapsedNotice === next) return;
  collapsedNotice = next;
  serviceNotice = value;
  for (const listener of noticeObservers) listener();
}

export function writesPaused() { return paused; }
const observers = new Set<() => void>();
export function watchWrites(listener: () => void) {
  observers.add(listener);
  return () => { observers.delete(listener); };
}
export function setWritesPaused(value: boolean) {
  if (paused === value) return;
  paused = value;
  for (const listener of observers) listener();
}
export function noticeMaintenance(retry: number) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('projet:maintenance', { detail: retry }));
}

export function installServiceStatus() {
  const message = document.createElement('div');
  message.setAttribute('role', 'status');
  message.hidden = true;
  message.style.cssText = 'position:fixed;z-index:2147483647;top:var(--view-top,0px);inset-inline:0;box-sizing:border-box;max-height:35dvh;overflow:auto;background:#fff4cc;color:#302200;padding:calc(10px + env(safe-area-inset-top,0px)) 10px 10px;text-align:center';
  document.body.append(message);
  // Reserve the banner's actual height even after wrapping or rotation.
  // Its own padding uses the device inset, independent of the content offset.
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const height = message.offsetHeight;
      const root = document.documentElement.style;
      if (height) root.setProperty('--safe-top', height + 'px');
      else root.removeProperty('--safe-top');
    }).observe(message, { box: 'border-box' });
  }
  let dismissed = dismissedSchedule();
  let shownSchedule: string | null = null;
  function showSchedule(state: {eventId: string; startsAt: string; updatedAt: string; scope: string}) {
    const key = JSON.stringify([state.eventId, state.startsAt, state.scope, state.updatedAt]);
    if (shownSchedule === key) return;
    const when = new Date(state.startsAt).toLocaleString('zh-TW');
    const text = `ProJet 預計維護時間 ${when}，${state.scope === 'writes' ? '暫停儲存' : '全站暫停服務'}，請先儲存目前工作。`;
    display(text, dismissed === key);
    shownSchedule = key;
    if (dismissed === key) return;
    const collapse = document.createElement('button');
    collapse.type = 'button';
    collapse.textContent = '×';
    collapse.title = '關閉維護預告';
    collapse.setAttribute('aria-label', collapse.title);
    collapse.style.cssText = 'margin-inline-start:8px;padding:4px 10px;min-width:32px;min-height:32px;cursor:pointer';
    collapse.onclick = () => {
      if (!message.contains(collapse)) return;
      rememberDismissal(key);
      dismissed = key;
      display(text, true);
    };
    message.append(collapse);
  }
  let timer = 0, after = 0, generation = 0;
  let current: AbortController | undefined;
  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(check, ms);
  };
  function display(text: string, collapsed = false) {
    shownSchedule = null;
    publishServiceNotice(text, collapsed);
    message.hidden = !text || collapsed;
    message.style.background = writesPaused() ? '#ffebe9' : '#fff4cc';
    message.style.color = writesPaused() ? '#912318' : '#302200';
    if (message.textContent === text) return;
    message.textContent = text;
  }
  function suspend() {
    window.clearTimeout(timer);
    generation++;
    current?.abort();
    current = undefined;
  }
  function maintenance(delay: number, readable = false) {
    suspend();
    setWritesPaused(true);
    display(readable ? 'ProJet 可讀取，暫停儲存，請保留目前輸入。' : 'ProJet 維護中，請保留目前輸入。恢復後會再次確認登入。');
    after = Date.now() + delay;
    schedule(delay + 5);
  }
  async function check() {
    if (document.hidden || current) return;
    if (Date.now() < after) { schedule(after - Date.now() + 5); return; }
    const version = ++generation;
    current = new AbortController();
    const signal = AbortSignal.any([current.signal, AbortSignal.timeout(12000)]);
    let delay = 30000;
    try {
      const response = await fetch('/api/service-status', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
      const raw = await response.text();
      if (generation !== version) return;
      const retry = Number(response.headers.get('retry-after'));
      const wait = Number.isSafeInteger(retry) && retry > 0 ? retry * 1000 : 60000;
      if (response.status === 503 && raw === 'ProJED maintenance') return maintenance(wait);
      const state = response.status === 404 ? null : JSON.parse(raw);
      const now = Date.now();
      if (response.status !== 404 && !(state?.version === 1 && typeof state.eventId === 'string' && state.eventId.trim() && ['all','writes'].includes(state.scope)
          && typeof state.updatedAt === 'string' && typeof state.expiresAt === 'string'
          && Date.parse(state.updatedAt) <= now + 2000 && Date.parse(state.updatedAt) < Date.parse(state.expiresAt) && Date.parse(state.expiresAt) > now)) throw Error('invalid status');
      if (response.status === 503 && state.state === 'maintenance' && state.code === 'SERVICE_MAINTENANCE') return maintenance(wait, state.scope === 'writes');
      if (response.status === 200 && state.state === 'degraded') return maintenance(wait, state.scope === 'writes');
      if (response.status !== 404 && !(response.status === 200 &&
          ((state.state === 'ready' && state.scope === 'all') || (state.state === 'scheduled' && Date.parse(state.startsAt) > now && Date.parse(state.startsAt) < Date.parse(state.expiresAt))))) throw Error('unknown status');
      if (writesPaused()) {
        // A legacy 404 or a new schedule does not confirm that writes resumed.
        if (state?.state !== 'ready' || state.scope !== 'all') throw Error('recovery unconfirmed');
        const { httpApiClient } = await import('./backend');
        const actor = httpApiClient.getExpectedActor();
        if (!actor) throw Error('identity unconfirmed');
        const result = await httpApiClient.request<{data:{localUserId:string;authContextId:string}}>('/api/v1/session', { expectedActor: actor, signal });
        if (result.data?.localUserId !== actor.accountId || result.data.authContextId !== actor.contextId) throw Error('identity changed');
        if (generation !== version) return;
        if (signal.aborted || httpApiClient.getExpectedActor() !== actor || Date.parse(state.expiresAt) <= Date.now()) {
          throw Error('recovery expired');
        }
        setWritesPaused(false);
      }
      if (state?.state === 'scheduled') {
        delay = Math.min(delay, Date.parse(state.startsAt) - now + 5);
        showSchedule(state);
      } else {
        display('');
      }
    } catch {
      if (generation !== version) return;
      display(writesPaused() ? '服務或身分尚待確認，請保留輸入。' : '暫時無法確認服務狀態。');
      delay = 15000 + Math.random() * 5000;
    } finally {
      if (version === generation) {
        current = undefined;
        schedule(delay);
      }
    }
  }
  window.addEventListener('projet:maintenance', event => maintenance((event as CustomEvent<number>).detail));
  window.addEventListener('pageshow', check);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('offline', () => {
    suspend();
    if (!writesPaused()) display('目前離線，請保留輸入。連線恢復後會重新確認服務狀態。');
  });
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : void check());
  schedule(1000);
}

const dismissalKey = "jenfu.projet.dismissedSchedule.v1";
function dismissedSchedule() {
  try { return window.localStorage.getItem(dismissalKey) ?? ""; }
  catch { return ""; }
}
function rememberDismissal(key: string) {
  try { window.localStorage.setItem(dismissalKey, key); }
  catch { /* Storage is optional. Keep the page-local dismissal. */ }
}
