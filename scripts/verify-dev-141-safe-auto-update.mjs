import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { MessageChannel } from 'node:worker_threads';
import ts from 'typescript';
import { createSafePwaUpdateSource } from './pwa-safe-update-source.mjs';

const type = 'PROJED_PWA_SAFE_UPDATE_V1';
const results = [];
const check = async (name, work) => {
  try { await work(); results.push({ name, ok: true }); }
  catch (error) { results.push({ name, ok: false, error: error.stack }); }
};
// Keep worker/participant scenarios below for old installed clients. New clients
// must neither participate in nor initiate a round on behalf of the user.
await check('DEV-152 lifecycle has no automatic update participant or initiating timer', () => {
  const service = fs.readFileSync('src/services/pwaUpdateService.ts', 'utf8');
  assert.doesNotMatch(service, /installAutomaticPwaUpdate|scheduleAutomaticUpdate/);
});
await check('DEV-152 a deferred, busy or failed update stays counted until adopted', () => {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/pwaUpdatePresentation.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module, exports: module.exports });
  const view = state => module.exports.getPwaCheckPresentation({
    status: 'update-available', currentVersion: 'release:A', targetVersion: 'release:B',
    updateAvailable: true, ...state,
  }, { pending: false, result: null });
  assert.equal(view({ dismissedAt: 1234 }).showBadge, true);
  assert.equal(view({ localUpdateBusy: true }).showBadge, true);
  assert.equal(view({ status: 'failed', updateAvailable: false, failureKind: 'update' }).showBadge, true);
  assert.equal(view({ status: 'idle', currentVersion: 'release:B', updateAvailable: false }).showBadge, false);
});
const flush = async () => { for (let n = 0; n < 20; n++) await Promise.resolve(); };
const target = () => {
  const listeners = new Map();
  return { addEventListener: (name, cb) => { const set = listeners.get(name) || new Set(); set.add(cb); listeners.set(name, set); },
    removeEventListener: (name, cb) => listeners.get(name)?.delete(cb),
    dispatch: (name, event) => { for (const cb of listeners.get(name) || []) cb(event); } };
};
async function workerFixture({ bad, addedAt, changedAt, offline, metadata = 'release:B', abortAt, legacy } = {}) {
  const messages = [], replies = [];
  let listener, lifetime, inventoryCount = 0, activations = 0;
  const clients = ['main', 'quick'].map(id => ({ id, url: 'https://projed.test/' + (id === 'quick' ? 'quick-task/' : ''),
    postMessage(message, ports) {
      messages.push({ id, phase: message.phase });
      if (!ports?.[0]) return;
      if (legacy && id === 'quick') return;
      ports[0].postMessage({ ...message, ok: !(bad === message.phase && id === 'quick') });
      ports[0].close();
      if (abortAt === message.phase && id === 'quick') listener({ data: { type, phase: 'abort', roundId: message.roundId } });
    } }));
  const self = { registration: { scope: 'https://projed.test/' },
    clients: { matchAll: async options => {
      assert.equal(options.includeUncontrolled, true);
      inventoryCount++;
      const census = clients.map(client => ({ ...client }));
      if (inventoryCount === addedAt) census.push({ id: 'new', url: 'https://projed.test/new' });
      if (inventoryCount === changedAt) census[1].url += '?navigated';
      return [...census, { id: 'other-origin', url: 'https://old.test/', postMessage() { throw Error('cross-origin touched'); } }];
    } },
    addEventListener: (_name, cb) => { listener = cb; }, skipWaiting: async () => { activations++; } };
  vm.runInNewContext(createSafePwaUpdateSource('release:B'), { self, MessageChannel, Date, setTimeout, clearTimeout, AbortSignal,
    fetch: async () => { if (offline) throw Error('offline'); return { ok: true, json: async () => ({ version: metadata }) }; } });
  const done = new Promise(resolve => {
    listener({ data: { type, phase: 'request', roundId: 'round', targetVersion: 'release:B' }, source: clients[0],
      ports: [{ postMessage: message => replies.push(message), close() {} }], waitUntil: promise => { lifetime = promise; resolve(); } });
  });
  await done; await lifetime;
  return { messages, activations, granted: replies.some(reply => reply.phase === 'result' && reply.ok) };
}
await check('two live Main/Quick clients acknowledge prepare and commit; other origins untouched', async () => {
  const f = await workerFixture(); assert.equal(f.granted, true); assert.equal(f.activations, 1);
  assert.equal(f.messages.filter(m => m.phase === 'prepare').length, 2);
  assert.equal(f.messages.filter(m => m.phase === 'commit').length, 2);
});
for (const phase of ['prepare', 'commit']) await check('dirty client blocks at ' + phase, async () => {
  const f = await workerFixture({ bad: phase }); assert.equal(f.granted, false); assert.equal(f.activations, 0);
});
await check('unresponsive legacy client blocks without activation', async () => {
  const f = await workerFixture({ legacy: true }); assert.equal(f.granted, false); assert.equal(f.activations, 0);
});
for (const stage of [2, 3, 4]) await check('new client invalidates census at readback ' + stage, async () => {
  const f = await workerFixture({ addedAt: stage }); assert.equal(f.granted, false);
});
await check('navigation of existing client invalidates census', async () => assert.equal((await workerFixture({ changedAt: 2 })).granted, false));
await check('offline metadata blocks all automatic effects', async () => assert.equal((await workerFixture({ offline: true })).activations, 0));
await check('publication changed after detection blocks old target', async () => assert.equal((await workerFixture({ metadata: 'release:C' })).activations, 0));
await check('a user event revokes the round at commit', async () => assert.equal((await workerFixture({ abortAt: 'commit' })).granted, false));

function clientFixture({ safe = true, reserved = false } = {}) {
  const browser = target(), sw = target(), values = new Map();
  if (reserved) values.set('projed:pwa:version-navigation:v1', '{"version":"release:C"}');
  const worker = { scriptURL: 'https://projed.test/sw.js', messages: [], postMessage(message) { this.messages.push(message); } };
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/pwaAutomaticUpdate.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module, exports: module.exports, require: name => name.endsWith('pwaVersionPin')
    ? { APP_VERSION_NAVIGATION_KEY: 'projed:pwa:version-navigation:v1' } : { PWA_RELOAD_RESERVATION_KEY: 'projed.pwa-reload.reserved-target.v1' },
  navigator: { onLine: true, serviceWorker: sw }, location: { origin: 'https://projed.test' }, document: { visibilityState: 'visible' },
  sessionStorage: { getItem: key => values.get(key) || null }, window: browser, URL, Date, crypto: { randomUUID: () => 'unit' },
  MessageChannel, setTimeout, clearTimeout });
  const api = module.exports.installAutomaticPwaUpdate({ currentVersion: () => 'release:A', targetVersion: () => 'release:B',
    eligible: () => true, safe: async () => safe, worker: async () => worker, navigate() { throw Error('unexpected navigation'); } });
  const ask = async (phase, extras = {}) => {
    let reply;
    sw.dispatch('message', { data: { type, phase, roundId: 'round', targetVersion: 'release:B', expiresAt: Date.now() + 7000, ...extras },
      source: worker, ports: [{ postMessage: value => { reply = value; }, close() {} }] });
    await flush(); return reply;
  };
  return { api, ask, browser, worker };
}
await check('existing navigation reservation vetoes participant', async () => {
  const f = clientFixture({ reserved: true }); assert.equal((await f.ask('prepare')).ok, false); f.api.dispose();
});
await check('dirty participant never prepares or persists content automatically', async () => {
  const f = clientFixture({ safe: false }); assert.equal((await f.ask('prepare')).ok, false); f.api.dispose();
});
await check('commit without matching prepare is refused', async () => {
  const f = clientFixture(); assert.equal((await f.ask('commit')).ok, false); f.api.dispose();
});
await check('expired or excessively future reservations are refused', async () => {
  const f = clientFixture();
  assert.equal((await f.ask('prepare', { expiresAt: Date.now() - 1 })).ok, false);
  assert.equal((await f.ask('prepare', { expiresAt: Date.now() + 10000 })).ok, false); f.api.dispose();
});
await check('first user input is preserved while cancelling the round', async () => {
  const f = clientFixture(); assert.equal((await f.ask('prepare')).ok, true);
  let prevented = false;
  f.browser.dispatch('beforeinput', { preventDefault() { prevented = true; }, stopPropagation() { prevented = true; } });
  assert.equal(prevented, false); assert.equal((await f.ask('commit')).ok, false);
  assert.equal(f.worker.messages[0].phase, 'abort'); f.api.dispose();
});
console.log(JSON.stringify({ ok: results.every(r => r.ok), results }, null, 2));
if (results.some(r => !r.ok)) process.exitCode = 1;
