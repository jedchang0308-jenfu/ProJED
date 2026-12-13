// Invoked only by verify-isolated.ps1 -HealthOnly. The identity producer is synthetic.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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
const config = { ...loadRuntimeConfig(), staticRoot: resolve('dist') };
const url = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL);
assert.equal(config.env, 'disposable');
assert.equal(config.host, '127.0.0.1');
assert.match(config.binding.databaseName, /^dev139_s3_[a-f0-9]{32}$/u);
assert.equal(url.host, '127.0.0.1:' + config.binding.databasePort);
assert.equal(url.pathname, '/' + config.binding.databaseName);
const admin = new pg.Client({ connectionString: url.href });
const ledger = config.profile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) }));
assert.equal(ledger.length, 61);
const build = JSON.parse(readFileSync('dist/dev139-cloud-run-meta.json', 'utf8'));
assert.equal(build.entrySha256, sha256(readFileSync('dist/index.html')));
assert.equal(build.quickEntrySha256, sha256(readFileSync('dist/quick-task/index.html')));
const database = new RuntimeDatabase(config);
const output = resolve('output/health', randomUUID());
mkdirSync(output, { recursive: true });
const record = row => appendFileSync(resolve(output, 'samples.jsonl'), JSON.stringify(row) + '\n');
const samples = Number(process.env.PROJED_HEALTH_SAMPLES || 20);
const growthSamples = Number(process.env.PROJED_HEALTH_GROWTH_SAMPLES || samples);
assert.ok(Number.isInteger(growthSamples) && growthSamples >= 0 && growthSamples <= 500);
const hours = Number(process.env.PROJED_HEALTH_HOURS || 0);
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
      const idleMetrics = { cpu: process.cpuUsage(cpu), rss: process.memoryUsage().rss,
        heap: process.memoryUsage().heapUsed, busy, waiting, peakBusy, peakWaiting };
      await context.setOffline(true);
      await wait(2000);
      const recheck = page.waitForResponse(r => r.url() === origin + '/api/v1/scope-revisions');
      await context.setOffline(false);
      assert.equal((await recheck).status(), 200);
      const parked = requests.slice(offset, settledOffset).filter(([ms]) => ms > idleStart + 10000);
      record({ idle, parked, at: Date.now(), requests: requests.slice(offset, settledOffset), recovery: requests.slice(settledOffset), ...idleMetrics });
      assert.equal(parked.filter(([, path]) => path === '/api/v1/scope-revisions').length, 0);
      peakBusy = peakWaiting = 0;
    }
    assert.ok(!requests.some(([, , status]) => status >= 400));
    record({ quick, cold, identity, board, calendar, switchMs, editable, requests, db: delta(base) });
  } catch (e) {
    failures++;
    record({ quick, cold, failed: true, elapsed: clock() - start, requests, error: e.name,
      stage: (e.stack || '').split('\n').find(line => line.includes('verify-health.mjs'))?.split('verify-health.mjs:').pop(),
      board, calendar, editable });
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
  const batch = async group => {
    await admin.query('ANALYZE projed_core.profiles; ANALYZE projed_core.document_versions');
    const profiles = await population();
    const versions = Number((await admin.query('SELECT count(*) FROM projed_core.document_versions')).rows[0].count);
    record({ group, profiles, versions });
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
  record({ samples, growthSamples, hours, browser: browser.version(), port: address.port, databasePort: config.binding.databasePort,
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
  for (let i = 0; i < samples; i++) {
    for (const quick of [false, true]) {
      const ctx = await browser.newContext({ ...options, storageState });
      await measure(ctx, true, quick);
      await measure(ctx, false, quick, !i && !quick ? 26200 : 0);
      await ctx.close();
    }
    if (failures >= 4) break;
  }
  for (const [scenario, run] of [
    ['quick-recovery', () => quickRecovery(options)],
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
    const until = Date.now() + hours * 3600000;
    record({ soakStarted: Date.now(), until });
    const ctx = await browser.newContext({ ...options, storageState });
    try {
      while (Date.now() < until && failures === 0) {
        const before = Date.now();
        await measure(ctx, false, false, 60000);
        await measure(ctx, false, true);
        record({ cycleMs: Date.now() - before, at: Date.now(), cpu: process.cpuUsage(),
          rss: process.memoryUsage().rss, busy, waiting, ...counters });
      }
      record({ soakEnded: Date.now(), failures });
      if (!failures) checks.push('soak-' + hours + 'h');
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
