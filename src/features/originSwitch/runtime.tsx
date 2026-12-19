import { Source, Destination, type EntryOptions } from './EntryViews';
import { createRoot } from 'react-dom/client';
import { httpApiClient } from '../../services/httpApi/backend';
import { setupPwaInstallPromptListener } from '../../services/pwaInstallService';
import { OriginSwitchGuide } from './guide';
import { createHttpGuideDraftInspector } from './httpDraftInspector';
import { createHttpOriginSwitchAdapter, createSourceOriginSwitchConnection } from './httpOriginSwitch';
import { readOriginSwitchLocator } from './locator';

/** Called only after normal auth has bound an actor. Config lookup and the
 * React island never delay the cached editor or replace its DOM/lifecycle. */
export async function installOriginSwitchEntry(options: EntryOptions): Promise<() => void> {
  const adapter = createHttpOriginSwitchAdapter(httpApiClient);
  if (adapter.actor.accountId !== options.accountId || !options.current()) return () => undefined;
  const current = () => {
    try {
      const actor = httpApiClient.snapshotExpectedActor();
      return options.current() && actor.accountId === adapter.actor.accountId && actor.contextId === adapter.actor.contextId;
    } catch { return false; }
  };
  const config = await adapter.config();
  if (!config || !current()) return () => undefined;
  const scoped = { ...options, current };
  const locator = readOriginSwitchLocator(options.entry, sessionStorage);
  const targets = config.routes.filter(route => route.entry === options.entry && route.targetOrigin === window.location.origin);
  const sources = config.routes.filter(route => route.entry === options.entry && route.sourceOrigin === window.location.origin);
  let guide: OriginSwitchGuide | undefined;
  if (!(locator && targets.length) && sources.length !== 1) return () => undefined;
  const host = document.createElement('div');
  host.dataset.originSwitchEntry = options.entry;
  document.body.append(host);
  const root = createRoot(host);
  if (locator && targets.length) {
    setupPwaInstallPromptListener();
    root.render(<Destination id={locator} config={config} options={scoped} />);
  } else {
    const route = sources[0];
    const scope = { ...route, campaign: config.campaign, accountId: options.accountId };
    const connection = createSourceOriginSwitchConnection(scope, httpApiClient, sessionStorage, url => {
      if (!current()) throw new Error('ORIGIN_SWITCH_ACTOR_CHANGED');
      window.location.assign(url);
    });
    const inspectDrafts = createHttpGuideDraftInspector(scope, route.sourceSessionEntry, httpApiClient,
      () => ({ ...options.activity(), current: current() && options.activity().current }));
    guide = new OriginSwitchGuide(scope, [route.targetOrigin], { ...connection, inspectDrafts }, sessionStorage);
    root.render(<Source guide={guide} label={options.accountLabel} />);
  }
  let disposed = false;
  const onPageHide = () => { guide?.defer(); };
  window.addEventListener('pagehide', onPageHide);
  const dispose = () => {
    if (disposed) return;
    disposed = true; unsubscribe(); window.removeEventListener('pagehide', onPageHide); guide?.dispose(); root.unmount(); host.remove();
  };
  const unsubscribe = httpApiClient.subscribeExpectedActor(() => { if (!current()) dispose(); });
  return dispose;
}
