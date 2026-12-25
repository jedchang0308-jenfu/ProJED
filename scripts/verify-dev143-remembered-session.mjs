/* global window, document, caches, indexedDB */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const cliPlaywright = (process.env.PATH || '').split(path.delimiter)
  .filter(dir => path.basename(dir) === '.bin')
  .map(dir => path.resolve(dir, '..', 'playwright'))
  .find(dir => fs.existsSync(path.join(dir, 'package.json')));
const { chromium } = require(process.env.PROJED_PLAYWRIGHT_MODULE || cliPlaywright || 'playwright');
const output = path.resolve('output/playwright/dev-143', randomUUID());
const dist = process.argv[2] ? path.resolve(process.argv[2]) : path.join(output, 'dist');
const envDir = path.join(output, 'env');
fs.mkdirSync(envDir, { recursive: true });
process.env.PROJED_RELEASE_ID = 'dev143-isolated';
process.env.PROJED_RELEASE_ENV_DIR = envDir;
process.env.VITE_DATA_BACKEND = 'http';
if (!process.argv[2]) await build({ mode: 'production', build: { outDir: dist, emptyOutDir: true } });

const user = { localUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  authContextId: '11111111-1111-4111-8111-111111111111', entry: 'main',
  email: 'remembered@fixture.invalid', displayName: 'Remembered fixture', createdAt: 1,
  expiresAt: Date.now() + 90 * 86_400_000, rememberedDevice: true };
let status = 401;
let renewalStatus = 200;
let domainStatus = 200;
let quickCreateStatus = 503;
const committedCaptures = new Map();
const receiptReads = new Set();
let renewals = 0;
const logins = [];
const checks = [];
const check = (name, condition) => {
  assert.equal(condition, true, name);
  checks.push(name);
  console.log('PASS ' + name);
};
const cleanupOwnedProfile = (profilePath, outputPath) => {
  const ownedProfile = path.resolve(profilePath);
  if (!ownedProfile.startsWith(outputPath + path.sep) || path.basename(ownedProfile) !== 'browser-profile') {
    throw new Error('Unexpected browser profile cleanup target');
  }
  fs.rmSync(ownedProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};
let originUnavailable = false;
const server = http.createServer(async (request, response) => {
  if (originUnavailable) {
    request.socket.destroy();
    return;
  }
  const url = new URL(request.url, 'http://127.0.0.1');
  const json = (code, body) => {
    response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };
  if (url.pathname === '/api/service-status') return json(503, { error: 'unavailable' });
  const receiptPath = /^\/api\/v1\/quick-tasks\/([^/]+)\/receipt$/.exec(url.pathname);
  if (receiptPath && request.method === 'GET') {
    receiptReads.add(receiptPath[1]);
    const receipt = committedCaptures.get(receiptPath[1]);
    return json(200, { data: receipt?.ownerId === user.localUserId ? { ...receipt, created: false } : null });
  }
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/v1/session/login') {
      let body = '';
      for await (const chunk of request) body += chunk;
      logins.push(JSON.parse(body));
      const origin = 'http://' + request.headers.host;
      const query = new URLSearchParams({ client_id: 'projed', redirect_uri: origin + '/api/auth/jenfu-sso/callback',
        response_type: 'code', code_challenge: 'C'.repeat(43), code_challenge_method: 'S256', state: 'S'.repeat(43) });
      return json(200, { data: { authorizationUrl: origin + '/api/sso/authorize?' + query } });
    }
    if (url.pathname === '/api/sso/authorize') {
      response.writeHead(200, { 'Content-Type': 'text/html' });
      return response.end('<title>Synthetic login choice recorded</title>');
    }
    if (url.pathname === '/api/v1/quick-tasks' && request.method === 'POST') {
      let body = '';
      for await (const chunk of request) body += chunk;
      const capture = JSON.parse(body);
      if (quickCreateStatus !== 200) return json(quickCreateStatus, { error: { code: quickCreateStatus === 409 ? 'ACTOR_CHANGED' : 'DEPENDENCY_UNAVAILABLE', requestId: 'quick-fixture' } });
      const existing = committedCaptures.get(capture.captureId);
      const receipt = existing || { status: 'committed', captureId: capture.captureId, ownerId: user.localUserId, titleHash: createHash('sha256').update(capture.title).digest('hex'), created: true, committedAt: Date.now() };
      committedCaptures.set(capture.captureId, receipt);
      return json(200, { data: { ...receipt, created: !existing } });
    }
    if (url.pathname === '/api/v1/session/renew') {
      renewals++;
      if (request.headers['x-projed-expected-account-id'] !== user.localUserId
          || request.headers['x-projed-expected-context-id'] !== user.authContextId) {
        return json(409, { error: { code: 'ACTOR_CHANGED' } });
      }
      return json(renewalStatus, renewalStatus === 200 ? { data: user }
        : { error: { code: renewalStatus === 401 ? 'ACTOR_INVALID' : 'DEPENDENCY_UNAVAILABLE' } });
    }
    if (url.pathname === '/api/v1/session') return json(status, status === 200 ? { data: user }
      : { error: { code: status === 401 ? 'ACTOR_INVALID' : 'DEPENDENCY_UNAVAILABLE' } });
    if (domainStatus !== 200) return json(domainStatus, { error: { code: 'IDENTITY_INVALID', requestId: 'domain-fixture' } });
    if (request.method !== 'GET') return json(503, { error: { code: 'DEPENDENCY_UNAVAILABLE' } });
    return json(200, { data: [] });
  }
  const file = path.resolve(dist, '.' + (url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname));
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404); response.end(); return;
  }
  response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.ico': 'image/x-icon' })[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const profile = path.join(output, 'browser-profile');
let context;
const diagnostics = [];
const timings = {};
const expectedChecks = 25;
try {
  const launch = async () => {
    const browserContext = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true,
      viewport: { width: 390, height: 844 } });
    // No external identity or model calls are allowed in this synthetic test.
    await browserContext.route(url => url.origin !== origin, route => route.abort());
    return browserContext;
  };
  context = await launch();
  const page = context.pages()[0];
  page.on('pageerror', error => diagnostics.push(error.message));
  page.on('console', message => { if (message.type() === 'error') diagnostics.push(message.text()); });
  await page.goto(origin);
  const choice = page.getByRole('checkbox', { name: '在此裝置保持登入', exact: false });
  await choice.waitFor();
  check('main-remember-device-default-on', await choice.isChecked());
  await page.getByRole('button', { name: '目前帳號登入' }).click();
  await page.waitForURL('**/api/sso/authorize?**');
  check('main-login-reuses-platform-without-account-selection', logins.at(-1)?.accountSelection === undefined && logins.at(-1)?.rememberDevice === true && logins.at(-1)?.entry === 'main');

  await page.goto(origin);
  await page.getByRole('checkbox', { name: '在此裝置保持登入', exact: false }).uncheck();
  await page.getByRole('button', { name: '使用其他帳號登入' }).click();
  await page.waitForURL('**/api/sso/authorize?**');
  check('main-other-account-and-device-opt-out', logins.at(-1)?.accountSelection === true && logins.at(-1)?.rememberDevice !== true);

  const firstQuickStart = performance.now();
  await page.goto(origin + '/quick-task/');
  await page.getByRole('textbox', { name: '任務名稱' }).waitFor();
  timings.firstQuickEditableMs = Math.round(performance.now() - firstQuickStart);
  check('quick-remember-device-default-on', await page.getByRole('checkbox', { name: '在此裝置保持登入', exact: false }).isChecked());
  await page.getByRole('button', { name: '登入快速建任務' }).click();
  await page.waitForURL('**/api/sso/authorize?**');
  check('quick-login-forwards-explicit-choice', logins.at(-1)?.rememberDevice === true && logins.at(-1)?.returnPath === '/quick-task/');

  await page.goto(origin + '/quick-task/');
  await page.getByRole('checkbox', { name: '在此裝置保持登入', exact: false }).uncheck();
  await page.getByRole('button', { name: '登入快速建任務' }).click();
  await page.waitForURL('**/api/sso/authorize?**');
  check('quick-shared-device-can-opt-out', logins.at(-1)?.rememberDevice !== true);

  status = 200;
  const mainRenewal = page.waitForResponse(response => response.url() === origin + '/api/v1/session/renew' && response.status() === 200);
  await page.goto(origin);
  await mainRenewal;
  check('remembered-main-renews-without-showing-login', await page.getByRole('button', { name: '目前帳號登入' }).count() === 0);
  // Measure an actual main screen interaction. Browser assets and the HTTP
  // fixture are local and already warm. Opening the picker proves it responds.
  const warning = page.getByText('暫時無法確認服務狀態。', {exact:true});
  await warning.waitFor();
  const toggle = page.locator('[data-main-sidebar-toggle]');
  await toggle.waitFor();
  const bar = await warning.boundingBox();
  check('service-warning-clears-board-switcher', !!bar && (await toggle.boundingBox()).y >= bar.y + bar.height);
  await page.setViewportSize({width:1280,height:800});
  await page.waitForFunction(() => {
    const banner = [...document.querySelectorAll('[role="status"]')].find(node => node.textContent === '暫時無法確認服務狀態。');
    const toggle = document.querySelector('[data-main-sidebar-toggle]');
    return banner && toggle && banner.getBoundingClientRect().bottom <= toggle.getBoundingClientRect().top;
  });
  await page.locator('[data-main-sidebar-toggle]').click();
  await page.getByRole('dialog',{name:'看板',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  timings.rememberedMainPickerMs = [];
  for (let sample = 0; sample < 5; sample++) {
    const opened = performance.now();
    await page.goto(origin, { waitUntil: 'commit' });
    await page.locator('[data-main-sidebar-toggle]').click();
    await page.getByRole('dialog', {name: '看板', exact: true}).waitFor();
    timings.rememberedMainPickerMs.push(Math.round(performance.now() - opened));
  }
  renewalStatus = 503;
  const temporaryFailure = page.waitForResponse(response => response.url() === origin + '/api/v1/session/renew' && response.status() === 503);
  await page.reload();
  await temporaryFailure;
  check('temporary-main-renewal-failure-keeps-current-session', await page.getByRole('button', { name: '目前帳號登入' }).count() === 0);
  domainStatus = 401;
  await page.reload();
  await page.getByRole('button', { name: '目前帳號登入' }).waitFor();
  check('ordinary-api-identity-failure-returns-main-to-login', await page.getByText('登入已失效，請重新登入。', { exact: true }).isVisible());
  domainStatus = 200;
  renewalStatus = 200;
  status = 503;
  await page.reload();
  await page.getByText('暫時無法確認登入狀態', {exact: true}).waitFor();
  const loginCountBeforeRetry = logins.length;
  status = 200;
  await page.getByRole('button', {name: '重試', exact: true}).click();
  await page.locator('[data-main-sidebar-toggle]').waitFor();
  check('unavailable-bootstrap-recovers-same-session-without-login', logins.length === loginCountBeforeRetry);
  status = 503;
  await page.goto(origin + '/quick-task/', {waitUntil:'commit'});
  const quickStatus = page.locator('#quick-task-auth-status');
  await quickStatus.filter({hasText:'登入狀態待確認'}).waitFor({timeout:10000});
  const waitingTitle = page.getByRole('textbox', {name:'任務名稱'});
  await waitingTitle.fill('temporary failure draft');
  status = 200;
  await quickStatus.filter({hasText:'此快速 App 已登入'}).waitFor({timeout:12000});
  check('quick-first-read-recovers-without-focus-login-or-submit', logins.length === loginCountBeforeRetry &&
    await waitingTitle.inputValue() === 'temporary failure draft' && committedCaptures.size === 0);
  await waitingTitle.fill('');
  const before = renewals;
  timings.rememberedQuickInputMs = [];
  for (let sample = 0; sample < 5; sample++) {
    const start = performance.now();
    await page.goto(origin + '/quick-task/', {waitUntil: 'commit'});
    await page.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
    const input = page.getByRole('textbox', {name:'任務名稱'});
    await input.focus();
    assert.ok(await input.isEditable());
    timings.rememberedQuickInputMs.push(Math.round(performance.now()-start));
  }
  try {
    // The product deliberately uses clientsClaim:false; a first installation
    // controls the next normal navigation, never forcibly reloads a live draft.
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations())
      .some(reg => reg.active?.state === 'activated'), undefined, { timeout: 60_000 });
  } catch (error) {
    diagnostics.push(await page.evaluate(async () => ({ secure: window.isSecureContext,
      workers: (await navigator.serviceWorker.getRegistrations()).map(reg => ({ scope: reg.scope,
        installing: reg.installing?.state, waiting: reg.waiting?.state, active: reg.active?.state })),
      caches: await window.caches.keys() })));
    throw error;
  }
  await page.reload();
  await page.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
  await page.waitForTimeout(500);
  check('remembered-quick-renews-on-foreground', renewals > before);
  const after = renewals;
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
  });
  await page.waitForTimeout(300);
  check('foreground-burst-does-not-repeat-renewal', renewals === after);

  user.deviceRenewalDelayMs = 60_000;
  await page.reload();
  await page.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('textbox', { name: '任務名稱' }).click();
  await page.waitForTimeout(300);
  check('fresh-v4-quick-uses-session-without-an-immediate-renewal', renewals === after);
  delete user.deviceRenewalDelayMs;

  renewalStatus = 503;
  await page.reload();
  await page.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
  await page.waitForFunction(async () => Boolean(navigator.serviceWorker.controller
    && (await caches.match('/quick-task/', { ignoreSearch: true })
      || await caches.match('/quick-task/index.html', { ignoreSearch: true }))), undefined, { timeout: 30_000 });
  await context.setOffline(true);
  const title = 'DEV143 offline local draft ' + randomUUID();
  const titleInput = page.getByRole('textbox', { name: '任務名稱' });
  await titleInput.fill(title);
  await page.waitForTimeout(1500);
  check('offline-input-remains-editable', await titleInput.inputValue() === title);
  await context.close(); context = undefined;
  // Restart a real browser process with the same isolated profile and cached PWA.
  originUnavailable = true;
  context = await launch();
  const reopened = context.pages()[0];
  const cachedStart = performance.now();
  const coldResponse = await reopened.goto(origin + '/quick-task/', { waitUntil: 'commit' });
  assert.equal(coldResponse?.fromServiceWorker(), true);
  await context.setOffline(true);
  await reopened.getByRole('textbox', { name: '任務名稱' }).waitFor();
  timings.cachedOfflineEditableMs = Math.round(performance.now() - cachedStart);
  await reopened.waitForFunction(value => document.querySelector('#quick-task-title')?.value === value
    || Array.from(document.querySelectorAll('input')).some(input => input.value === value), title);
  check('browser-restart-offline-restores-draft', await reopened.getByRole('textbox', { name: '任務名稱' }).inputValue() === title);
  originUnavailable = false;
  await context.setOffline(false);
  renewalStatus = 401;
  status = 200;
  await reopened.reload();
  await reopened.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 尚未登入' }).waitFor();
  const retainedForOwner = () => reopened.evaluate(async ({ expectedTitle, owner }) => {
    const request = window.indexedDB.open('projed-quick-task-v1');
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('captures');
        const read = tx.objectStore('captures').getAll();
        tx.oncomplete = () => resolve(read.result.some(row => row.title === expectedTitle && row.accountId === owner));
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, { expectedTitle: title, owner: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  check('revoked-renewal-hides-but-retains-owned-draft', await retainedForOwner()
    && await reopened.getByRole('textbox', { name: '任務名稱' }).inputValue() === '');
  renewalStatus = 200;
  user.localUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  user.authContextId = '22222222-2222-4222-8222-222222222222';
  await reopened.reload();
  await reopened.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
  check('another-account-cannot-see-owned-draft', await retainedForOwner()
    && await reopened.getByRole('textbox', { name: '任務名稱' }).inputValue() === '');
  user.localUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  user.authContextId = '33333333-3333-4333-8333-333333333333';
  await reopened.reload();
  await reopened.waitForFunction(value => document.querySelector('#quick-task-title')?.value === value, title);
  check('same-account-reauthentication-restores-owned-draft', await retainedForOwner()
    && await reopened.getByRole('textbox', { name: '任務名稱' }).inputValue() === title);
  await reopened.screenshot({ path: path.join(output, 'quick-restored-draft.png') });
  quickCreateStatus = 409;
  await reopened.getByRole('button', { name: '建立', exact: true }).click();
  await reopened.locator('#quick-task-auth-status').filter({ hasText: /此快速 App 尚未登入|登入已失效/u }).waitFor();
  const readTestCaptures = () => reopened.evaluate(async () => {
    const q = indexedDB.open('projed-quick-task-v1');
    const db = await new Promise((resolve, reject) => { q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
    try { return await new Promise((resolve, reject) => {
      const tx = db.transaction('captures'), read = tx.objectStore('captures').getAll();
      tx.oncomplete = () => resolve(read.result); tx.onabort = () => reject(tx.error);
    }); } finally { db.close(); }
  });
  const failed = (await readTestCaptures()).find(row => row.title === title);
  check('quick-actor-change-waits-for-original-account', failed?.state === 'failed_auth' && failed.lastErrorCode === 'ACTOR_CHANGED' && failed.receiptPending === false);
  const uncertainId = 'task_workbench_unplaced_' + randomUUID();
  const legacyId = 'task_workbench_unplaced_' + randomUUID();
  const foreignId = 'task_workbench_unplaced_' + randomUUID();
  const conflictId = 'task_workbench_unplaced_' + randomUUID();
  await reopened.evaluate(async ({ failed, legacyId, foreignId, conflictId, uncertainId }) => {
    const q = indexedDB.open('projed-quick-task-v1');
    const db = await new Promise((resolve, reject) => { q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
    try { await new Promise((resolve, reject) => {
      const tx = db.transaction('captures', 'readwrite'), store = tx.objectStore('captures');
      const legacy = { ...failed, state: 'failed_permanent', leaseId: null, leaseExpiresAt: null, nextAttemptAt: null };
      store.put({ ...failed, captureId: uncertainId, title: 'unconfirmed submission', receiptPending: true });
      store.put({ ...legacy, captureId: legacyId, title: 'legacy owner recovery' });
      store.put({ ...legacy, captureId: foreignId, accountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: 'foreign private capture' });
      store.put({ ...legacy, captureId: conflictId, title: 'permanent conflict', lastErrorCode: 'IDEMPOTENCY_CONFLICT' });
      tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
    }); } finally { db.close(); }
  }, { failed, legacyId, foreignId, conflictId, uncertainId });
  quickCreateStatus = 200;
  user.authContextId = '44444444-4444-4444-8444-444444444444';
  await reopened.reload();
  await reopened.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
  for (let attempt = 0; attempt < 50; attempt++) {
    const rows = await readTestCaptures();
    if (receiptReads.has(uncertainId) && [failed.captureId, legacyId].every(id => rows.some(row => row.captureId === id && row.state === 'synced'))) break;
    await reopened.waitForTimeout(100);
  }
  const recovered = await readTestCaptures();
  check('uncertain-capture-checks-receipt-without-replay', recovered.find(row => row.captureId === uncertainId)?.receiptPending === true && receiptReads.has(uncertainId) && !committedCaptures.has(uncertainId));
  check('quick-new-session-recovers-auth-failure-with-original-capture-id', recovered.find(row => row.captureId === failed.captureId)?.state === 'synced' && committedCaptures.has(failed.captureId));
  check('quick-legacy-permanent-actor-change-recovers-for-owner', recovered.find(row => row.captureId === legacyId)?.state === 'synced' && committedCaptures.has(legacyId));
  check('quick-recovery-keeps-other-owner-and-real-conflicts-paused', recovered.find(row => row.captureId === foreignId)?.state === 'failed_permanent' && recovered.find(row => row.captureId === conflictId)?.state === 'failed_permanent' && committedCaptures.size === 2);

} finally {
  if (context) await context.close();
  await new Promise(resolve => server.close(resolve));
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({
    status: checks.length === expectedChecks ? 'PASS' : 'INCOMPLETE',
    evidenceLevel: 'ISOLATED_HEADLESS_EDGE_SYNTHETIC_HTTP_REAL_PWA_INDEXEDDB',
    production: 'NOT_RUN', checks, timings, diagnostics,
    artifact: Object.fromEntries(['index.html', 'quick-task/index.html', 'sw.js'].map(file => [file,
      createHash('sha256').update(fs.readFileSync(path.join(dist, file))).digest('hex')])),
  }, null, 2));
  // Only this run's synthetic browser profile is disposable. Keep the build,
  // screenshots and result so failed and successful runs remain reviewable.
  cleanupOwnedProfile(profile, output);
}
assert.equal(checks.length, expectedChecks, 'incomplete remembered-device browser coverage');
console.log('DEV143_BROWSER_RESULT=' + path.join(output, 'result.json'));
