let paused = false;
export function writesPaused() { return paused; }
export function setWritesPaused(value: boolean) { paused = value; }
export function noticeMaintenance(retry: number) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('projet:maintenance', { detail: retry }));
}

export function installServiceStatus() {
  const message = document.createElement('div');
  message.setAttribute('role', 'status');
  message.hidden = true;
  message.style.cssText = 'position:fixed;z-index:2147483647;top:0;inset-inline:0;background:#fff4cc;color:#302200;padding:10px;text-align:center';
  document.body.append(message);
  let timer = 0, after = 0, generation = 0;
  let current: AbortController | undefined;
  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(check, ms);
  };
  function display(text: string) {
    message.hidden = !text;
    message.textContent = text;
  }
  function maintenance(delay: number) {
    generation++;
    current?.abort();
    setWritesPaused(true);
    display('ProJet 維護中，請保留目前輸入。恢復後會再次確認登入。');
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
      if (response.status !== 404 && !(state?.version === 1 && state.eventId && ['all','writes'].includes(state.scope)
          && Date.parse(state.updatedAt) <= now + 2000 && Date.parse(state.updatedAt) < Date.parse(state.expiresAt) && Date.parse(state.expiresAt) > now)) throw Error('invalid status');
      if (response.status === 503 && state.state === 'maintenance' && state.code === 'SERVICE_MAINTENANCE') return maintenance(wait);
      if (response.status === 200 && state.state === 'degraded') return maintenance(wait);
      if (response.status !== 404 && !(response.status === 200 &&
          ((state.state === 'ready' && state.scope === 'all') || (state.state === 'scheduled' && Number.isFinite(Date.parse(state.startsAt)))))) throw Error('unknown status');
      if (writesPaused()) {
        // A legacy 404 or a new schedule does not confirm that writes resumed.
        if (state?.state !== 'ready' || state.scope !== 'all') throw Error('recovery unconfirmed');
        const { httpApiClient } = await import('./backend');
        const actor = httpApiClient.getExpectedActor();
        if (!actor) throw Error('identity unconfirmed');
        const result = await httpApiClient.request<{data:{localUserId:string;authContextId:string}}>('/api/v1/session', { expectedActor: actor, signal });
        if (result.data?.localUserId !== actor.accountId || result.data.authContextId !== actor.contextId) throw Error('identity changed');
        if (generation !== version) return;
        if (httpApiClient.getExpectedActor() !== actor || Date.parse(state.expiresAt) <= Date.now()) {
          throw Error('recovery expired');
        }
        setWritesPaused(false);
      }
      display(state?.state === 'scheduled' ? '預計維護時間 ' + new Date(state.startsAt).toLocaleString() : '');
    } catch {
      if (generation !== version) return;
      display(writesPaused() ? '服務或身分尚待確認，請保留輸入。' : '暫時無法確認服務狀態。');
      delay = 15000 + Math.random() * 5000;
    } finally {
      current = undefined;
      if (version === generation) schedule(delay);
    }
  }
  window.addEventListener('projet:maintenance', event => maintenance((event as CustomEvent<number>).detail));
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  schedule(1000);
}
