import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Current DEV-141 per-document recovery contract. DEV-134's historical fixture
// assumes removed natural-boundary effects and predates persistent version pins.
const compile = source => ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const transaction = { exports: {} };
vm.runInNewContext(compile(fs.readFileSync('src/services/pwaUpdateTransaction.ts', 'utf8')),
  { module: transaction, exports: transaction.exports });
const tx = transaction.exports;
const results = [];
const check = async (name, work) => {
  try { await work(); results.push({ name, ok: true }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
};
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key), values };
};
const eventTarget = () => {
  const groups = new Map();
  return { addEventListener(name, cb) { const set = groups.get(name) || new Set(); set.add(cb); groups.set(name, set); },
    removeEventListener(name, cb) { groups.get(name)?.delete(cb); },
    dispatchEvent(event) { for (const cb of groups.get(event.type) || []) cb(event); } };
};
function fixture() {
  const localStorage = storage(), sessionStorage = storage(), navigations = [], removed = [], workerCallbacks = new Map();
  let safe = false, paused = false, latest = 'release:B', automatic, sequence = 0;
  const timers = new Map();
  const setTimeout = (callback, delay) => { timers.set(++sequence, { callback, delay }); return sequence; };
  const clearTimeout = id => timers.delete(id);
  const window = Object.assign(eventTarget(), { location: { href: 'https://fixture.invalid/', replace: url => navigations.push(url) },
    history: { replaceState() {} }, setTimeout, clearTimeout, setInterval: () => 0,
    caches: { keys: async () => ['projed-version-files', 'unrelated'], open: async () => ({
      keys: async () => ['A', 'B'].map(id => ({ url: 'https://fixture.invalid/app-releases/release-' + id + '/asset.js' })),
      delete: async request => { removed.push(request.url); return true; },
    }) } });
  const document = Object.assign(eventTarget(), { title: 'ProJED', visibilityState: 'visible', querySelector: () => null });
  const registration = { waiting: null, installing: null, active: null, update: async () => {} };
  const navigator = { onLine: true, serviceWorker: Object.assign(eventTarget(), { controller: null }) };
  const reservationKey = 'projed.pwa-reload.reserved-target.v1';
  const safety = {
    writesPaused: () => paused,
    getPwaReloadSafetySnapshot: () => ({ state: safe ? 'safe' : 'dirty', currentView: 'home', code: null, pendingBoundary: null }),
    getPwaReloadReservation: () => JSON.parse(sessionStorage.getItem(reservationKey) || 'null'),
    clearPwaReloadReservation: () => sessionStorage.removeItem(reservationKey),
    reservePwaReloadForTarget: targetVersion => { sessionStorage.setItem(reservationKey, JSON.stringify({ targetVersion, startedAt: Date.now() })); return true; },
    requestPwaReloadBoundary: async () => safe ? { ok: true, code: null } : { ok: false, code: 'OWNER_ACTION_REQUIRED' },
    setPwaReloadReadiness() {}, subscribePwaReloadSafety: () => () => {},
  };
  const pin = { confirmLoadedAppVersion: () => true, reserveAppVersionNavigation: version => {
    sessionStorage.setItem('projed:pwa:version-navigation:v1', JSON.stringify({ version, createdAt: Date.now() })); return true;
  } };
  const module = { exports: {} };
  const source = fs.readFileSync('src/services/pwaUpdateService.ts', 'utf8').replaceAll('import.meta.env', '__env')
    + '\nexport const fixture = { set: setUpdateState, reconcile: reconcilePendingTransaction, check: checkForAppShellUpdate };';
  vm.runInNewContext(compile(source), { module, exports: module.exports, window, document, navigator, localStorage, sessionStorage,
    __env: { PROD: true, DEV: false, MODE: 'qa', VITE_PROJED_RELEASE_ID: 'A' },
    require: name => name === 'workbox-window' ? { Workbox: class {
      addEventListener(name, cb) { workerCallbacks.set(name, cb); } register() { return Promise.resolve(registration); }
    } } : name.endsWith('pwaUpdateTransaction') ? tx : name.endsWith('pwaVersionPin') ? pin
      : name.endsWith('pwaReloadLocation') ? { capturePwaReloadLocation: () => true, clearPwaReloadLocation() {} }
        : name.endsWith('pwaAutomaticUpdate') ? { installAutomaticPwaUpdate: options => { automatic = options; return { attempt: async () => false }; } } : safety,
    Date, URL, AbortController, AbortSignal, crypto: { randomUUID: () => 'unit' }, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }, console: { warn() {} },
    fetch: async () => { if (!navigator.onLine) throw Error('offline'); return { ok: true, json: async () => ({ schemaVersion: 1, version: latest }) }; },
  });
  module.exports.setupPwaLifecycle();
  localStorage.setItem('business-draft', 'preserve'); sessionStorage.setItem('private-session', 'preserve');
  return { api: module.exports, localStorage, sessionStorage, navigations, removed, navigator,
    safe: value => { safe = value; }, pause: value => { paused = value; }, latest: value => { latest = value; }, automatic: () => automatic,
    emit: name => workerCallbacks.get(name)?.({ isUpdate: true }) };
}
const failed = () => ({ ...tx.claimPwaUpdateTransaction(tx.createPwaUpdateTransaction({ transactionId: 'prior', sourceVersion: 'release:A',
  targetVersion: 'release:B', now: Date.now() - 1000 }), 'tab-unit', 1, Date.now() - 999), phase: 'failed', errorCode: 'APPLY_FAILED', errorMessage: '原始失敗原因' });
const key = 'projed.pwa-update.transaction.v1';
await check('maintenance blocks manual update without queueing it for recovery', async () => {
  const f = fixture();
  f.safe(true); f.pause(true);
  f.api.fixture.set({ latestVersion: 'release:B', updateAvailable: true, targetVersion: 'release:B' });
  assert.equal(await f.api.applyPwaUpdate('release:B'), false);
  assert.match(f.api.getPwaUpdateState().errorMessage, /維護/);
  f.pause(false); await f.api.fixture.check();
  assert.equal(f.navigations.length, 0);
  assert.equal(f.api.getPwaUpdateState().updateAvailable, true);
});
await check('unresolved or malformed shared update transaction blocks automatic adoption', () => {
  const f = fixture(); f.api.fixture.set({ latestVersion: 'release:B', updateAvailable: true, targetVersion: 'release:B' });
  assert.equal(f.automatic(), undefined);
  f.localStorage.setItem(key, '{bad'); assert.equal(f.automatic(), undefined);
  f.localStorage.setItem(key, JSON.stringify({ ...failed(), ownerTabId: 'closed-tab' }));
  assert.equal(f.automatic(), undefined); assert.equal(f.navigations.length, 0);
});
await check('owned failed update replay retains reason and cannot restart automatically', async () => {
  const f = fixture(); f.api.fixture.set({ latestVersion: 'release:B' }); f.localStorage.setItem(key, JSON.stringify(failed()));
  f.api.fixture.reconcile(); await f.api.fixture.check();
  assert.equal(f.api.getPwaUpdateState().errorMessage, '原始失敗原因'); assert.equal(f.automatic(), undefined);
  assert.equal(f.navigations.length, 0); assert.equal(JSON.parse(f.localStorage.getItem(key)).errorCode, 'APPLY_FAILED');
});
await check('old failure without message still offers a visible retry reason', () => {
  const f = fixture(), failure = failed(); delete failure.errorMessage;
  f.api.fixture.set({ latestVersion: 'release:B' }); f.localStorage.setItem(key, JSON.stringify(failure)); f.api.fixture.reconcile();
  assert.match(f.api.getPwaUpdateState().errorMessage, /重試/); assert.equal(f.automatic(), undefined);
});
await check('load failure survives worker events and metadata detection until explicit retry', async () => {
  const f = fixture(); f.api.handleRecoverableAppLoadError(Error('chunk failure')); f.safe(true);
  f.latest('release:A'); f.emit('waiting'); f.emit('activated'); await f.api.fixture.check();
  assert.equal(f.api.getPwaUpdateState().failureKind, 'load'); assert.equal(f.automatic(), undefined);
  assert.equal(f.navigations.length, 0);
});
await check('dirty retry and cache recovery cannot navigate or touch business storage', async () => {
  const f = fixture(); f.api.handleRecoverableAppLoadError(Error('chunk failure')); f.latest('release:A');
  assert.equal(await f.api.retryPwaUpdate(), false); assert.equal(await f.api.clearPwaApplicationCacheAndReload(), false);
  assert.equal(f.navigations.length, 0); assert.equal(f.removed.length, 0);
  assert.equal(f.localStorage.getItem('business-draft'), 'preserve'); assert.equal(f.sessionStorage.getItem('private-session'), 'preserve');
});
await check('explicit same-version load retry reloads exactly once after safe readback', async () => {
  const f = fixture(); f.api.handleRecoverableAppLoadError(Error('chunk failure')); f.latest('release:A'); f.safe(true);
  assert.equal(await f.api.retryPwaUpdate(), true); assert.equal(f.navigations.length, 1);
  assert.match(f.navigations[0], /projed_update_latest=release%3AA/);
  assert.equal(f.localStorage.getItem('business-draft'), 'preserve');
});
await check('manual cache recovery only removes current-version files and preserves other data', async () => {
  const f = fixture(); f.safe(true); assert.equal(await f.api.clearPwaApplicationCacheAndReload(), true);
  assert.equal(f.navigations.length, 1); assert.equal(f.removed.length, 1); assert.match(f.removed[0], /release-A/);
  assert.equal(f.localStorage.getItem('business-draft'), 'preserve'); assert.equal(f.sessionStorage.getItem('private-session'), 'preserve');
});
await check('target change preserves manual confirmation and cannot silently adopt replacement', async () => {
  const f = fixture(); f.safe(true); f.latest('release:C'); f.api.fixture.set({ updateAvailable: true, targetVersion: 'release:B', latestVersion: 'release:B' });
  assert.equal(await f.api.applyPwaUpdate('release:B'), false); assert.equal(f.navigations.length, 0);
  assert.equal(f.api.getPwaUpdateState().targetVersion, 'release:C'); assert.equal(f.automatic(), undefined);
});
await check('foreign completion and failed transaction cannot erase this document load failure', () => {
  const f = fixture(); f.api.handleRecoverableAppLoadError(Error('local chunk failure'));
  f.localStorage.setItem(key, JSON.stringify({ ...failed(), ownerTabId: 'other-tab', targetVersion: 'release:A' }));
  f.api.fixture.reconcile(); assert.equal(f.api.getPwaUpdateState().failureKind, 'load'); assert.equal(f.navigations.length, 0);
});
console.log(JSON.stringify({ ok: results.every(r => r.ok), results }, null, 2));
if (results.some(r => !r.ok)) process.exitCode = 1;
