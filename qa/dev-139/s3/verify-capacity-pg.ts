// Entry only via verify-isolated.ps1 -CapacityOnly. No cloud credentials or providers.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { loadRuntimeConfig, sha256 } from '../../../server/config.js';
import { MEETING_CONNECTION_LIMIT, RuntimeDatabase, type DatabaseLease } from '../../../server/db.js';
import { createKernelHttpServer } from '../../../server/http.js';

const config = loadRuntimeConfig();
const adminUrl = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
assert.equal(config.env, 'disposable');
assert.match(config.binding.databaseName, /^dev139_s3_[0-9a-f]{32}$/u);
assert.equal(config.host, '127.0.0.1');
assert.equal(config.port, 0);
for (const url of [adminUrl, new URL(config.databaseUrl)]) {
  assert.equal(url.host, '127.0.0.1:' + config.binding.databasePort);
  assert.equal(url.pathname, '/' + config.binding.databaseName);
}
const rounds = Number(process.env.PROJED_CAPACITY_ROUNDS ?? 2);
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 100);
const migrations = config.profile.migrations.map(({ version, path }) => ({
  version, checksum: sha256(readFileSync(path)),
}));
const admin = new pg.Client({ connectionString: adminUrl.href });
const snapshot = async () => (await admin.query(`
  SELECT count(*)::int AS connections,
    count(*) FILTER (WHERE state LIKE 'idle in transaction%')::int AS abandoned,
    (SELECT deadlocks::int FROM pg_stat_database WHERE datname=current_database()) AS deadlocks
  FROM pg_stat_activity WHERE datname=current_database() AND usename=$1`, [config.binding.runtimeRole])).rows[0];
const started = performance.now();
const web = new RuntimeDatabase(config);
// Mirror the admitted worker's one-connection limit with disposable auth.
// Managed socket + metadata auth are exercised by the separate OCI workflow.
const worker = new RuntimeDatabase({ ...config, profile: { ...config.profile, runtime: {
  ...config.profile.runtime, pool: { ...config.profile.runtime.pool, max: MEETING_CONNECTION_LIMIT },
} } });
const server = createKernelHttpServer(config, web, migrations);
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const dirty = !!execFileSync('git', ['status', '--porcelain', '--', 'server', 'shared', 'config', 'qa/dev-139/s3'], { encoding: 'utf8' }).trim();
const checks: string[] = [];
let listening = false;
let closed = false;
let acquired = 0;
const ms = (t: number) => Math.round((performance.now() - t) * 100) / 100;
const cpuMs = (base: NodeJS.CpuUsage) => {
  const usage = process.cpuUsage(base);
  return (usage.user + usage.system) / 1000;
};
const windowStats = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const percentile = (q: number) => sorted[Math.ceil(q * sorted.length) - 1];
  return { n: sorted.length, max: sorted.at(-1), p95: sorted.length >= 20 ? percentile(0.95) : null,
    p99: sorted.length >= 100 ? percentile(0.99) : null };
};
const rollBack = async (lease: DatabaseLease) => {
  await lease.client.query('BEGIN');
  await lease.client.query("SELECT set_config('projed.capacity_probe','owned',true)");
  await assert.rejects(lease.client.query('SELECT 1 / 0'), { code: '22012' });
  await lease.client.query('ROLLBACK');
};
await admin.connect();
try {
  const before = await snapshot();
  assert.equal(before.connections, 0);
  const coldCpu = process.cpuUsage();
  const cold = performance.now();
  await Promise.all([web.assertRuntimeBoundary(migrations), worker.assertRuntimeBoundary(migrations)]);
  const address = await server.listen();
  listening = true;
  const ready = async () => {
    const response = await fetch('http://127.0.0.1:' + address.port + '/health/ready',
      { signal: AbortSignal.timeout(6000), redirect: 'error' });
    await response.arrayBuffer();
    return response.status;
  };
  assert.equal(await ready(), 200);
  const coldMs = ms(cold);
  const startupCPU = cpuMs(coldCpu);
  checks.push('cold-runtime-and-worker-ledger-http-ready');
  const held: DatabaseLease[] = [];
  let peak;
  try {
    for (const db of [web, web, web, web, worker]) held.push(await db.checkout());
    peak = await snapshot();
    assert.equal(peak.connections, 5);
    const pending = [web, worker].map(async db => {
      const next = await db.checkout();
      acquired++;
      next.release();
    });
    try {
      await delay(50);
      assert.equal(acquired, 0);
      assert.equal((await snapshot()).connections, 5);
      await Promise.all(held.map(rollBack));
    } finally {
      for (const lease of held.splice(0)) lease.release();
      await Promise.all(pending);
    }
  } finally {
    for (const lease of held) lease.release(true);
  }
  assert.equal(acquired, 2);
  const readback = async (db: RuntimeDatabase) => {
    const lease = await db.checkout();
    try {
      const result = await lease.client.query("SELECT nullif(current_setting('projed.capacity_probe',true),'') IS NULL AS clean, pg_backend_pid() AS pid");
      assert.equal(result.rows[0].clean, true);
      return result.rows[0].pid;
    } finally { lease.release(); }
  };
  const pids = await Promise.all([web, web, web, web, worker].map(readback));
  assert.equal(new Set(pids).size, 5);
  checks.push('four-plus-one-ceiling-both-queue', 'five-rollback-and-reborrow-clean');
  const batches = [];
  for (const width of [10, 24]) {
    const cpu = process.cpuUsage();
    const elapsed: number[] = [];
    let timeouts = 0, errors = 0, unavailable = 0;
    for (let i = 0; i < rounds; i++) {
      await Promise.all([readback(worker), ...Array.from({ length: width }, async () => {
        const start = performance.now();
        try {
          const status = await ready();
          if (status !== 200) errors++;
          if (status === 503) unavailable++;
        } catch (e) {
          errors++;
          if (e instanceof Error && e.name === 'TimeoutError') timeouts++;
        } finally { elapsed.push(ms(start)); }
      })]);
    }
    const activity = await snapshot();
    batches.push({ width, rounds, errors, unavailable, timeouts, cpuMs: cpuMs(cpu),
      readinessMs: windowStats(elapsed), activity });
    assert.ok(activity.connections <= 5 && activity.abandoned === 0);
  }
  await server.shutdown();
  listening = false;
  await worker.end();
  closed = true;
  let after = await snapshot();
  for (let i = 0; i < 20 && after.connections; i++) { await delay(50); after = await snapshot(); }
  const metrics = { source, dirty, port: address.port, databasePort: config.binding.databasePort, coldMs,
    startupCPU, peak, batches, after, deadlocks: after.deadlocks - before.deadlocks, durationMs: ms(started) };
  console.log(JSON.stringify({ capacity: metrics }));
  assert.ok(batches.every(b => b.errors === 0));
  assert.equal(metrics.deadlocks, 0);
  assert.equal(after.connections, 0);
  checks.push('http-readiness-burst-with-worker', 'pool-drain-no-connections');
  console.log(JSON.stringify({ status: 'PASS', checks, capacity: metrics }));
} finally {
  if (!closed) await Promise.allSettled([listening ? server.shutdown() : web.end(), worker.end()]);
  await admin.end();
}
