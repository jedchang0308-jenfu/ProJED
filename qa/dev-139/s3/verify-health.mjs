/* global process, console, Buffer, URL, URLSearchParams, performance, structuredClone */
/* global document, window, localStorage -- browser callbacks passed to Playwright */
// Invoked only by verify-isolated.ps1 -HealthOnly. The identity producer is synthetic.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, appendFileSync, statfsSync, statSync, cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { loadRuntimeConfig, sha256 } from '../../../server/config.ts';
import { RuntimeDatabase } from '../../../server/db.ts';
import { createKernelHttpServer } from '../../../server/http.ts';
import { createAppSessionService } from '../../../server/appSessionService.ts';
import { readApplicationAdministrator } from '../../../server/applicationAdministration.ts';
import { readSessionProfile } from '../../../server/sessionHttp.ts';
import { PostgresAppSessionStore } from '../../../server/postgresAppSessionStore.ts';
import { GooglePrincipalMappingResolver } from '../../../server/principalMappings.ts';
import { publishSyntheticPrincipalState } from '../s2/principalStateFixture.ts';

const { chromium } = createRequire(import.meta.url)(process.env.PROJED_PLAYWRIGHT_MODULE || 'playwright');
const hours = Number(process.env.PROJED_HEALTH_HOURS || 0);
const output = resolve('output/health', randomUUID());
const config = { ...loadRuntimeConfig(), staticRoot: hours ? resolve(output, 'dist') : resolve('dist') };
const url = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL);
assert.equal(config.env, 'disposable');
assert.equal(config.host, '127.0.0.1');
assert.match(config.binding.databaseName, /^dev139_s3_[a-f0-9]{32}$/u);
assert.equal(url.host, '127.0.0.1:' + config.binding.databasePort);
assert.equal(url.pathname, '/' + config.binding.databaseName);
const admin = new pg.Client({ connectionString: url.href });
const ledger = config.profile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) }));
assert.equal(ledger.length, 61);
mkdirSync(output, { recursive: true });
const temporary = resolve(tmpdir(), 'projed-dev139-s3-' + config.binding.databaseName.slice('dev139_s3_'.length));
const file = resolve(output, 'samples.jsonl');
const MiB = 1024 * 1024;
function diskCheck() {
  for (const dir of [output, temporary]) {
    const fs = statfsSync(dir);
    assert.ok(fs.bavail * fs.bsize >= 1024 * MiB, 'Less than one GiB free');
  }
  assert.ok(statSync(resolve(temporary, 'postgres.log')).size < 128 * MiB, 'PG log limit');
}
if (hours) {
  diskCheck();
  cpSync('dist', config.staticRoot, { recursive: true, errorOnExist: true, force: false });
}
const build = JSON.parse(readFileSync(resolve(config.staticRoot, 'dev139-cloud-run-meta.json'), 'utf8'));
assert.equal(build.entrySha256, sha256(readFileSync(resolve(config.staticRoot, 'index.html'))));
assert.equal(build.quickEntrySha256, sha256(readFileSync(resolve(config.staticRoot, 'quick-task/index.html'))));
const database = new RuntimeDatabase(config);
const record = row => appendFileSync(file, JSON.stringify(row) + '\n');
const samples = Number(process.env.PROJED_HEALTH_SAMPLES || 20);
const growthSamples = Number(process.env.PROJED_HEALTH_GROWTH_SAMPLES || samples);
assert.ok(Number.isInteger(growthSamples) && growthSamples >= 0 && growthSamples <= 500);
if (hours) assert.ok(build.sourceRevision && build.sourceRevision === process.env.PROJED_SOURCE_REVISION,
  'Soak requires a matching revision-bound HTTP build');
assert.ok(Number.isInteger(samples) && samples > 0 && samples <= 500 && hours >= 0 && hours <= 72);
const binding = { contractVersion: 'jenfu.sso-handoff.v4', issuer: 'https://platform.example.invalid/api/sso',
  audience: 'projed', manifestSha256: 'c5471fa9686566cf2ecb42f6f78f52eed5188e36bcfd8208609a96fc0f829e6a' };
function proof(id) {
  const now = Date.now();
  return { ...binding, identityIssuer: 'https://securetoken.google.com/local-test', identitySubject: 'firebase-' + id,
    principalId: 'principal:' + id, principalKind: 'personal', employeeId: null, googleSubject: 'synthetic-google-' + id,
    authEpoch: 1, authenticatedAtMs: now - 60000, revokedBeforeMs: null, issuedAtMs: now - 1000,
    expiresAtMs: now + 60000, currentStateExpiresAtMs: now + 10000, sourceSessionExpiresAtMs: now + 28800000, mappingRevision: '12' };
}
const codes = new Map();
function callback(authorizationUrl, id) {
  const state = new URL(authorizationUrl).searchParams.get('state');
  const code = randomBytes(32).toString('base64url');
  codes.set(code, id);
  return '/api/auth/jenfu-sso/callback?' + new URLSearchParams({ code, state, iss: binding.issuer });
}
const counters = { sql: 0, dbMs: 0, adminMs: 0, principalMs: 0, revisionsMs: 0, admin: 0, principal: 0, employment: 0, leases: 0, checkoutMs: 0 };
let busy = 0, waiting = 0, peakBusy = 0, peakWaiting = 0;
const checkout = database.checkout.bind(database);
database.checkout = async () => {
  const start = performance.now();
  peakWaiting = Math.max(++waiting, peakWaiting);
  const lease = await checkout().finally(() => { waiting--; counters.checkoutMs += performance.now() - start; });
  peakBusy = Math.max(++busy, peakBusy);
  counters.leases++;
  return { release(destroy) { busy--; lease.release(destroy); }, client: new Proxy(lease.client, {
    get(target, key) {
      if (key !== 'query') return target[key];
      return async (...args) => {
        const sql = String(args[0]?.text || args[0]);
        counters.sql++;
        if (sql.includes('read_projed_application_administrators')) counters.admin++;
        if (sql.includes('read_projed_principal_state')) counters.principal++;
        if (sql.includes('FROM orgmaster_contract.read_projed_employee_relationship')) counters.employment++;
        const before = performance.now();
        try { return await target.query(...args); }
        finally {
          const ms = performance.now() - before;
          counters.dbMs += ms;
          if (sql.includes('read_projed_application_administrators')) counters.adminMs += ms;
          if (sql.includes('read_projed_principal_state')) counters.principalMs += ms;
          if (sql.includes('FROM projed_core.resource_revisions')) counters.revisionsMs += ms;
        }
      };
    },
  }) };
};
const delta = before => Object.fromEntries(Object.entries(counters).map(([key, n]) => [key, Math.round((n - before[key]) * 10) / 10]));
let auth, browser, origin;
const kernel = createKernelHttpServer(config, database, ledger, Object.fromEntries(
  ['dispatchAuth', 'resolveActor', 'resolveSessionInfo', 'resolveLogoutIdentity', 'destroySession']
    .map(key => [key, (...args) => auth[key](...args)])));
const checks = [];
let failures = 0;
async function login(request, id = 'b', entry = 'main') {
  const begin = performance.now();
  const start = await request.post(origin + '/api/v1/session/login', { headers: { origin },
    data: { entry, rememberDevice: true, returnPath: entry === 'main' ? '/' : '/quick-task/' } });
  assert.equal(start.status(), 200, 'login');
  const authorize = performance.now() - begin;
  const path = callback((await start.json()).data.authorizationUrl, id);
  const result = await request.get(origin + path, { maxRedirects: 0 });
  const ms = Math.round(performance.now() - begin);
  if (result.status() !== 303) record({ callbackFailure: result.status(), code: (await result.json()).error?.code });
  assert.equal(result.status(), 303, 'callback');
  return { ms, authorize: Math.round(authorize), status: result.status() };
}
const account = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const task = '[data-task-id="shared-parent"]';
const clock = () => Math.round(performance.now());
async function measure(context, cold, quick, idle = 0) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const requests = [];
  const networkFailures = [];
  page.on('requestfailed', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/')) networkFailures.push([clock() - start, path]);
  });
  const base = { ...counters };
  const start = clock();
  let identity, board, calendar, switchMs, editable;
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/api/') || path.endsWith('version.json')) {
      requests.push([clock() - start, path, response.status()]);
    }
  });
  try {
    const session = page.waitForResponse(r => r.url() === origin + '/api/v1/session').then(async r => {
      const data = (await r.json()).data;
      if (data?.localUserId === account) identity = clock() - start;
    }).catch(() => {});
    await page.goto(origin + (quick ? '/quick-task/' : '/'), { waitUntil: 'commit' });
    if (quick) {
      const input = page.getByRole('textbox', { name: '任務名稱' });
      await input.fill('fixture');
      assert.equal(await input.inputValue(), 'fixture');
      editable = clock() - start;
      await input.fill('');
    } else {
      const row = page.locator(task).first();
      await row.click();
      const modal = page.locator('[data-task-details-modal="true"]');
      await modal.waitFor();
      board = clock() - start;
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      await page.locator('[data-app-more-menu="true"] summary').click();
      await page.locator('[data-app-more-settings="true"]').click();
      const tab = page.locator('[data-settings-section-tab="calendar"]');
      await tab.waitFor();
      const switching = clock();
      const read = page.waitForResponse(r => r.url() === origin + '/api/v1/calendar-subscriptions').catch(() => null);
      await tab.click();
      await page.locator('[data-calendar-subscription-view-mode="list"]').waitFor();
      assert.equal((await read)?.status(), 200);
      await page.locator('[data-calendar-subscription-create-new="true"]').click();
      await page.locator('[data-calendar-subscription-builder="true"]').waitFor();
      calendar = clock() - start;
      switchMs = clock() - switching;
    }
    await session;
    assert.ok(identity);
    await wait(400);
    await page.evaluate(() => localStorage.setItem('projed-last-view', 'board'));
    if (idle) {
      const offset = requests.length;
      const cpu = process.cpuUsage();
      const idleStart = clock() - start;
      await wait(idle);
      const settledOffset = requests.length;
      const sessions = await admin.query(`SELECT count(*)::int AS connections,
        count(*) FILTER (WHERE state = 'idle in transaction')::int AS in_transaction,
        count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS lock_waits
        FROM pg_stat_activity WHERE datname=current_database() AND usename='projed_runtime_disposable'`);
      const idleMetrics = { pg: sessions.rows[0], cpu: process.cpuUsage(cpu), rss: process.memoryUsage().rss,
        heap: process.memoryUsage().heapUsed, busy, waiting, peakBusy, peakWaiting };
      await context.setOffline(true);
      await wait(2000);
      const recheck = page.waitForResponse(r => r.url() === origin + '/api/v1/scope-revisions');
      await context.setOffline(false);
      assert.equal((await recheck).status(), 200);
      const parked = requests.slice(offset, settledOffset).filter(([ms]) => ms > idleStart + 10000);
      record({ idle, parked, at: Date.now(), requests: requests.slice(offset, settledOffset), recovery: requests.slice(settledOffset), ...idleMetrics });
      assert.equal(parked.filter(([, path]) => path === '/api/v1/scope-revisions').length, 0);
      assert.equal(idleMetrics.pg.in_transaction, 0);
    }
    assert.ok(!requests.some(([, , status]) => status >= 400));
    assert.equal(networkFailures.length, 0);
    record({ quick, cold, identity, board, calendar, switchMs, editable, requests, db: delta(base) });
  } catch (e) {
    failures++;
    record({ quick, cold, networkFailures, failed: true, elapsed: clock() - start, requests, error: e.name,
      stage: (e.stack || '').split('\n').find(line => line.includes('verify-health.mjs'))?.split('verify-health.mjs:').pop(),
      board, calendar, editable });
  } finally { await page.close(); }
}
// Diagnostic only. Use the browser clock for DOM and native input, and
// retain the original Playwright timer, locator and readback as the endpoint.
const traceBoard = `(() => {
  const title = '[data-task-title-slot="true"][data-task-id="shared-parent"]';
  const details = '[data-task-details-title-input="true"]';
  const marks = window.boardTiming = {};
  const mark = name => { marks[name] ??= Math.round(performance.now()); };
  const observer = new MutationObserver(() => {
    if (!marks.attached && document.querySelector(title)) {
      mark('attached');
      // The version entry calls document.open(), clearing Window listeners.
      // Bind only after the actual application has installed the board.
      for (const name of ['pointerdown', 'click']) {
        window.addEventListener(name, event => {
          if (event.isTrusted && event.target.closest(title)) mark(name);
        }, { capture: true });
      }
    }
    if (marks.click && document.querySelector(details)?.value === 'Shared parent') {
      mark('details');
      observer.disconnect();
    }
  });
  observer.observe(document, { childList: true, subtree: true });
  const frame = () => {
    if (!marks.visible && document.querySelector(title)?.getClientRects().length) mark('visible');
    const field = document.querySelector(details);
    if (field?.value === 'Shared parent' && field.getClientRects().length) mark('detailsFrame');
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();`;

// Measure the persisted entry itself, separately from the composite journey.
async function directEntry(ctx, view, cold, diagnose = false) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  if (diagnose) await page.addInitScript({ content: traceBoard });
  let trace;
  const wallStart = Date.now();
  const start = clock();
  const responses = [];
  const base = { ...counters };
  page.on('response', r => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/')) responses.push([clock() - start, path, r.status()]);
  });
  const read = path => page.waitForResponse(r => r.url() === origin + path)
    .then(r => r.json()).then(body => ({ ms: clock() - start, data: body.data })).catch(() => null);
  const session = read('/api/v1/session');
  const subscription = view === 'calendar_subscriptions';
  const content = read(subscription ? '/api/v1/calendar-subscriptions' : '/api/v1/workspaces/ws-b/boards/board-shared/tasks');
  try {
    await page.goto(origin, { waitUntil: 'commit' });
    const [identity, data] = await Promise.all([session, content]);
    assert.ok(identity?.data?.localUserId === account && Array.isArray(data?.data));
    if (!subscription) assert.ok(data.data.some(t => t.id === 'shared-parent' && t.title === 'Shared parent'));
    const selector = subscription ? '[data-calendar-subscription-create-new="true"]'
      : view === 'calendar' ? 'button[title="下個月"]' : '[data-task-title-slot="true"][data-task-id="shared-parent"]';
    // Observe each animation frame rather than a polling backoff before clicking.
    await page.waitForFunction(s => document.querySelector(s)?.getClientRects().length, selector);
    const ready = clock() - start;
    const button = page.locator(selector).first();
    const month = view === 'calendar' ? await button.evaluate(el => el.previousElementSibling.textContent) : null;
    await button.click();
    const clickReturn = clock() - start;
    if (subscription) {
      await page.locator('[data-calendar-subscription-builder="true"]').waitFor();
    } else if (view === 'calendar') {
      assert.notEqual(await button.evaluate(el => el.previousElementSibling.textContent), month);
    } else {
      assert.equal(await page.locator('[data-task-details-title-input="true"]').inputValue(), 'Shared parent');
    }
    const ms = clock() - start;
    await wait(400);
    assert.ok(!responses.some(([, , status]) => status >= 400));
    if (view === 'board' && process.env.PROJED_HEALTH_CHECK_BOOTSTRAP === '1') {
      const count = path => responses.filter(([, value]) => value === '/api/v1/' + path).length;
      assert.equal(count('session'), 1, 'one identity read per page');
      assert.equal(count('session/renew'), 0, 'fresh v4 cookie');
      assert.equal(count('scope-revisions'), 1, 'one initial revision and workspace request');
      assert.equal(count('workspaces'), 0, 'no second workspace request');
    }
    if (diagnose) {
      const browserMarks = await page.evaluate(() => {
        const times = { ...window.boardTiming };
        for (const item of performance.getEntriesByType('resource')) {
          const path = new URL(item.name).pathname;
          for (const name of ['tasks', 'dependencies', 'access']) {
            if (path.endsWith('/board-shared/' + name)) times[name] ??= Math.round(item.responseEnd);
          }
        }
        return { origin: performance.timeOrigin, times };
      });
      const offset = Math.round(browserMarks.origin - wallStart);
      trace = { ready, clickReturn, offset, ...Object.fromEntries(Object.entries(browserMarks.times)
        .map(([key, value]) => [key, value + offset])) };
      assert.ok(['tasks', 'dependencies', 'attached', 'visible', 'pointerdown', 'click', 'detailsFrame']
        .every(key => Number.isFinite(trace[key])));
    }
    record({ view, cold, ms, identity: identity.ms, data: data.ms, trace, requests: responses, db: delta(base) });
  } catch (e) {
    failures++;
    record({ view, cold, trace, failed: true, elapsed: clock() - start, requests: responses, error: e.name,
      stage: (e.stack || '').split('\n').find(line => line.includes('verify-health.mjs'))?.split('verify-health.mjs:').pop() });
  } finally { await page.close(); }
}
async function growth() {
  // Scale unrelated data independently; the measured owner and grants stay fixed.
  const doc = randomUUID();
  await admin.query(`INSERT INTO projed_core.documents(id,tenant_id,source_type,title,visibility,rag_enabled)
    VALUES ($1,'12222222-2222-4222-8222-222222222222','fixture','history','private',false)`, [doc]);
  const history = async (from, to) => admin.query(`INSERT INTO projed_core.document_versions
    (id,tenant_id,document_id,version,content,content_hash)
    SELECT gen_random_uuid(),'12222222-2222-4222-8222-222222222222',$1,i,repeat('x',256),md5(i::text)
    FROM generate_series($2::int,$3::int) i`, [doc, from, to]);
  const users = async n => admin.query(`WITH inserted AS (
    INSERT INTO projed_core.profiles (id) SELECT gen_random_uuid() FROM generate_series(1,$1::int) RETURNING id)
    INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) SELECT id,true,1 FROM inserted`, [n]);
  await history(1, 1000);
  const people = [];
  for (let i = 0; i < 10; i++) {
    const who = 'health-' + i;
    const id = randomUUID();
    await admin.query('INSERT INTO projed_core.profiles(id) VALUES ($1)', [id]);
    await admin.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES ($1,true,1)', [id]);
    await admin.query('INSERT INTO projed_core.google_identity_proofs(google_subject,local_user_id) VALUES ($1,$2)', [proof(who).googleSubject, id]);
    await publishSyntheticPrincipalState(config, proof(who));
    people.push({ id, who });
  }
  const population = async () => Number((await admin.query('SELECT count(*) FROM projed_core.profiles')).rows[0].count);
  await users(100 - await population());
  // Report server-wide counters only for this nonce database. PG publishes
  // stats asynchronously, so leave a collection interval outside timed work.
  const stats = async () => {
    await wait(1200);
    await admin.query('SELECT pg_stat_clear_snapshot()');
    return (await admin.query(`SELECT d.temp_bytes::float8, d.temp_files::int,
      h.seq_scan::int AS history_scans, h.idx_scan::int AS history_index_scans,
      h.seq_tup_read::float8 AS history_rows, p.seq_tup_read::float8 AS profile_rows,
      p.idx_tup_fetch::float8 AS profile_index_fetches
      FROM pg_stat_database d, pg_stat_user_tables h, pg_stat_user_tables p
      WHERE d.datname=current_database() AND h.relid='projed_core.document_versions'::regclass
        AND p.relid='projed_core.profiles'::regclass`)).rows[0];
  };
  const batch = async group => {
    await admin.query('ANALYZE projed_core.profiles; ANALYZE projed_core.document_versions');
    const profiles = await population();
    const versions = Number((await admin.query('SELECT count(*) FROM projed_core.document_versions')).rows[0].count);
    record({ group, profiles, versions });
    const before = await stats();
    for (let i = 0; i < growthSamples; i++) {
      const ctx = await browser.newContext();
      const base = { ...counters };
      try {
        const result = await login(ctx.request);
        record({ group, ...result, db: delta(base) });
      } catch (e) {
        failures++;
        record({ group, failed: true, error: e.name, status: e.actual });
      } finally { await ctx.close(); }
    }
    const after = await stats();
    record({ statsFor: group, pg: Object.fromEntries(Object.keys(after).map(k => [k, after[k] - before[k]])) });
  };
  await batch('base');
  await history(1001, 10000);
  await batch('history');
  await admin.query('DELETE FROM projed_core.document_versions WHERE document_id=$1 AND version>1000', [doc]);
  await users(400);
  await batch('users');
  if (process.env.PROJED_HEALTH_CONCURRENT !== '10') return;
  const contexts = await Promise.all(people.map(() => browser.newContext()));
  await Promise.all(people.map(async ({ id, who }, i) => {
    const ctx = contexts[i];
    try {
      const result = await login(ctx.request, who);
      const response = await ctx.request.get(origin + '/api/v1/session');
      assert.ok((await response.json()).data?.localUserId === id);
      record({ group: 'concurrent', ...result });
    } catch (e) {
      failures++;
      record({ group: 'concurrent', failed: true, error: e.name, status: e.actual });
    } finally { await ctx.close(); }
  }));
}
async function quickRecovery(options) {
  const ctx = await browser.newContext(options);
  try {
    await login(ctx.request, 'b', 'quick');
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin + '/quick-task/');
    const ready = page.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' });
    const input = page.locator('#quick-task-title');
    await ready.waitFor();
    const title = 'health-' + randomUUID();
    await ctx.setOffline(true);
    await input.fill(title);
    await wait(1200);
    await page.close();
    await ctx.setOffline(false);
    const reopened = await ctx.newPage();
    reopened.setDefaultTimeout(10000);
    await reopened.goto(origin + '/quick-task/');
    await reopened.waitForFunction(value => document.querySelector('#quick-task-title')?.value === value, title);
    await reopened.locator('#quick-task-auth-status').filter({ hasText: '此快速 App 已登入' }).waitFor();
    const committed = reopened.waitForResponse(r => r.url() === origin + '/api/v1/quick-tasks' && r.request().method() === 'POST');
    await reopened.locator('#quick-task-submit').click();
    const receipt = (await (await committed).json()).data;
    const result = await admin.query('SELECT title_hash FROM projed_core.quick_task_capture_receipts WHERE owner_id=$1 AND capture_id=$2',
      [account, receipt?.captureId]);
    assert.equal(result.rowCount, 1);
    assert.equal(result.rows[0].title_hash, sha256(Buffer.from(title)));
    record({ draftRecovery: true, confirmed: result.rowCount });
  } finally { await ctx.close(); }
}
try {
  await database.assertRuntimeBoundary(ledger);
  const address = await kernel.listen();
  origin = 'http://127.0.0.1:' + address.port;
  await admin.connect();
  await publishSyntheticPrincipalState(config, proof('b'));
  await admin.query(readFileSync('scripts/local-host/admin-projection-fixture.sql', 'utf8'));
  auth = createAppSessionService({
    store: new PostgresAppSessionStore(database, { readApplicationAdministrator }),
    consumer: { async verifyIdentity({ code }) {
      const id = codes.get(code);
      assert.ok(id && codes.delete(code));
      return proof(id);
    } },
    mappings: new GooglePrincipalMappingResolver(database), binding, pins: [binding],
    origins: { main: origin, quick: origin }, environment: 'test', rememberedDeviceEnabled: true,
    readSessionProfile: (actor, expiresAt, remembered) => readSessionProfile(database, config, actor, undefined, expiresAt, remembered),
  });
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  record({ pid: process.pid, pgPid: Number(readFileSync(resolve(temporary, 'data/postmaster.pid'), 'utf8').split('\n')[0]),
    runner: sha256(readFileSync(new URL(import.meta.url))),
    manifest: sha256(readFileSync(resolve(config.staticRoot, 'app-version-retention.json'))), samples, growthSamples, hours, browser: browser.version(), port: address.port, databasePort: config.binding.databasePort,
    build: build.entrySha256, quick: build.quickEntrySha256, sourceRevision: build.sourceRevision, at: Date.now() });
  const options = { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' };
  const context = await browser.newContext(options);
  const start = { ...counters };
  record({ login: await login(context.request), db: delta(start) });
  const cookies = await context.cookies();
  await context.close();
  const storageState = { cookies, origins: [{ origin, localStorage: [
    { name: 'projed-last-ws', value: 'ws-b' }, { name: 'projed-last-board', value: 'board-shared' },
    { name: 'projed-last-view', value: 'board' },
  ] }] };
  const diagnose = process.env.PROJED_HEALTH_TRACE_BOARD === '1';
  const direct = diagnose || process.env.PROJED_HEALTH_DIRECT === '1';
  assert.ok(!hours || !direct);
  for (let i = 0; i < samples; i++) {
    if (direct) {
      for (const view of diagnose ? ['board'] : ['board', 'calendar', 'calendar_subscriptions']) {
        const state = structuredClone(storageState);
        state.origins[0].localStorage.find(item => item.name === 'projed-last-view').value = view;
        const ctx = await browser.newContext({ ...options, storageState: state });
        try {
          await directEntry(ctx, view, true, diagnose);
          if (!diagnose) await directEntry(ctx, view, false);
        } finally { await ctx.close(); }
      }
      if (failures >= 4) break;
      continue;
    }
    for (const quick of [false, true]) {
      const ctx = await browser.newContext({ ...options, storageState });
      await measure(ctx, true, quick);
      await measure(ctx, false, quick, !i && !quick ? 26200 : 0);
      await ctx.close();
    }
    if (failures >= 4) break;
  }
  for (const [scenario, run] of [
    ...(!direct ? [['quick-recovery', () => quickRecovery(options)]] : []),
    ...(growthSamples || process.env.PROJED_HEALTH_CONCURRENT === '10' ? [['growth', growth]] : []),
  ]) {
    try { await run(); checks.push(scenario); }
    catch (e) {
      failures++;
      record({ failed: true, scenario, error: e.name, code: e.code,
        stage: (e.stack || '').split('\n').find(line => line.includes('verify-health.mjs'))?.split('verify-health.mjs:').pop() });
    }
  }
  if (hours) {
    assert.equal(failures, 0, 'Warm-up failed');
    const duration = hours * 3600000;
    const soakStarted = Date.now();
    const startClock = performance.now();
    const until = soakStarted + duration;
    record({ soakStarted, until });
    let cycle = 0;
    let consecutiveFailures = 0;
    const ctx = await browser.newContext({ ...options, storageState });
    try {
      while (Date.now() < until || performance.now() - startClock < duration) {
        diskCheck();
        assert.ok(statSync(file).size < 64 * MiB, 'Sample file limit');
        const before = Date.now();
        const previous = failures;
        const cpu = process.cpuUsage();
        const base = { ...counters };
        peakBusy = peakWaiting = 0;
        await measure(ctx, false, false, 60000);
        if (previous !== failures) await ctx.setOffline(false);
        await measure(ctx, false, true);
        const cycleMs = Date.now() - before;
        consecutiveFailures = previous === failures ? 0 : consecutiveFailures + 1;
        record({ cycle: ++cycle, cycleMs, at: Date.now(), elapsedMs: Math.round(performance.now() - startClock),
          failures, cpu: process.cpuUsage(cpu), rss: process.memoryUsage().rss, heap: process.memoryUsage().heapUsed,
          busy, waiting, peakBusy, peakWaiting, db: delta(base) });
        // Never turn an outage into a hot retry loop. Preserve failures even if the next cycle recovers.
        assert.ok(consecutiveFailures < 3, 'Three consecutive failed cycles');
        if (cycleMs < 60000) await wait(60000 - cycleMs);
      }
      record({ soakEnded: Date.now(), elapsedMs: Math.round(performance.now() - startClock), cycle, failures });
      if (!failures) checks.push('soak-' + hours + 'h');
    } catch (error) {
      record({ soakAborted: Date.now(), cycle, failures, error: error.name, code: error.code });
      throw error;
    } finally { await ctx.close(); }
  }
  checks.push('native-http-browser');
  assert.equal(failures, 0);
  console.log(JSON.stringify({ status: 'PASS', output, checks }));
} finally {
  await browser?.close();
  await kernel.shutdown();
  await admin.end();
}
