import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg, { type PoolClient, type QueryResultRow } from 'pg';

import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';
import { KernelError } from '../../../server/errors.js';
import type { RuntimeConfig } from '../../../server/config.js';
import type { DatabaseLease, RuntimeDatabase } from '../../../server/db.js';

const RUNTIME_LOCK_MARKER = 'projed:runtime-transaction:v1';
const OBSERVATION_WINDOW_MS = 500;

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitBounded(promise: Promise<void>, label: string, timeoutMs = 4_000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface ActivityRow extends QueryResultRow {
  readonly pid: number;
  readonly usename: string | null;
  readonly query: string | null;
  readonly wait_event_type: string | null;
  readonly wait_event: string | null;
  readonly query_start: Date | null;
  readonly monitor_role: string;
}

async function findRuntimeLockWaiters(client: PoolClient, marker: Date): Promise<ActivityRow[]> {
  const result = await client.query<ActivityRow>(`
    SELECT activity.pid,
           activity.usename,
           activity.query,
           activity.wait_event_type,
           activity.wait_event,
           activity.query_start,
           current_user::text AS monitor_role
      FROM pg_catalog.pg_stat_activity AS activity
     WHERE activity.pid <> pg_backend_pid()
       AND activity.datname = current_database()
       AND activity.usename = current_user
       AND activity.query LIKE '%' || $1::text || '%'
       AND activity.query_start >= $2::timestamptz
       AND activity.wait_event_type = 'Lock'
       AND activity.wait_event = 'advisory'
  `, [RUNTIME_LOCK_MARKER, marker]);
  return result.rows;
}

/**
 * Native disposable-PostgreSQL proof that the app-wide actor transaction lock
 * serializes different-account callbacks before either callback can run.
 */
async function verifyConflictingTransactions(
  database: RuntimeDatabase,
  config: RuntimeConfig,
  actorA: ServerActorV1,
  actorB: ServerActorV1,
  readOnlyA: boolean,
  readOnlyB: boolean,
): Promise<void> {
  assert.equal(config.env, 'disposable', 'actor serialization requires a disposable profile');
  assert.equal(config.profile.environment, 'disposable', 'actor serialization profile must be disposable');
  assert.equal(config.profile.database.host, '127.0.0.1', 'actor serialization must use loopback PostgreSQL');
  assert.equal(config.binding.connectionMode ?? 'loopback', 'loopback', 'actor serialization must use a loopback binding');
  assert.match(config.binding.databaseName, /^dev139_s3_[0-9a-f]{32}$/u, 'actor serialization database must be task-disposable');
  assert.ok(config.profile.runtime.pool.max >= 3, 'actor serialization requires three runtime pool leases');
  assert.notEqual(actorA.localUserId, actorB.localUserId, 'actors must belong to different accounts');

  const enteredA = deferred<void>();
  const releaseA = deferred<void>();
  const events: string[] = [];
  let monitorLease: DatabaseLease | undefined;
  let transactionA: Promise<string> | undefined;
  let transactionB: Promise<string> | undefined;
  let firstFailure: unknown;
  let hasFailure = false;

  try {
    transactionA = runActorTransaction(database, config, actorA, async () => {
      events.push('A-enter');
      enteredA.resolve();
      await releaseA.promise;
      events.push('A-callback-finished');
      return 'A';
    }, { readOnly: readOnlyA });
    void transactionA.catch(() => undefined);
    await waitBounded(enteredA.promise, 'ACTOR_A_CALLBACK');

    // Reserve the observer connection before B starts so it is the third
    // concurrent lease, independent of A and B's actor transactions.
    monitorLease = await database.checkout();
    const markerResult = await monitorLease.client.query<{ marker: Date } & QueryResultRow>(
      'SELECT clock_timestamp() AS marker',
    );
    const marker = markerResult.rows[0]?.marker;
    assert.ok(marker instanceof Date, 'monitor must obtain a PostgreSQL timestamp marker');

    transactionB = runActorTransaction(database, config, actorB, async () => {
      events.push('B-enter');
      return 'B';
    }, { readOnly: readOnlyB });
    void transactionB.catch(() => undefined);

    const deadline = performance.now() + OBSERVATION_WINDOW_MS;
    let observedWaiter: ActivityRow | undefined;
    do {
      const waiters = await findRuntimeLockWaiters(monitorLease.client, marker);
      const candidate = waiters.find(row => (
        row.usename === row.monitor_role
        && row.query?.includes(RUNTIME_LOCK_MARKER) === true
        && row.wait_event_type === 'Lock'
        && row.wait_event === 'advisory'
      ));
      observedWaiter = performance.now() <= deadline ? candidate : undefined;
      if (observedWaiter) break;
      const remainingMs = deadline - performance.now();
      if (remainingMs <= 0) break;
      await sleep(Math.min(20, remainingMs));
    } while (performance.now() < deadline);

    assert.ok(observedWaiter, 'B must be visible waiting on the runtime advisory lock within 500 ms');
    assert.equal(events.includes('B-enter'), false, 'B callback must not enter while A holds the transaction lock');

    releaseA.resolve();
    const [resultA, resultB] = await Promise.all([transactionA, transactionB]);
    assert.equal(resultA, 'A');
    assert.equal(resultB, 'B');
    assert.deepEqual(events, ['A-enter', 'A-callback-finished', 'B-enter']);
  } catch (error) {
    firstFailure = error;
    hasFailure = true;
  } finally {
    releaseA.resolve();
    monitorLease?.release();

    const transactions = [transactionA, transactionB].filter(
      (transaction): transaction is Promise<string> => transaction !== undefined,
    );
    const outcomes = await Promise.allSettled(transactions);
    if (!hasFailure) {
      const rejected = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
      if (rejected) {
        firstFailure = rejected.reason;
        hasFailure = true;
      }
    }
  }

  if (hasFailure) throw firstFailure;
}


export async function verifyActorSerializationPostgres(
  database: RuntimeDatabase,
  config: RuntimeConfig,
  actorA: ServerActorV1,
  actorB: ServerActorV1,
): Promise<void> {
  // Writes still exclude both other writes and readers, across accounts.
  await verifyConflictingTransactions(database, config, actorA, actorB, false, false);
  await verifyConflictingTransactions(database, config, actorA, actorB, false, true);
  await verifyConflictingTransactions(database, config, actorA, actorB, true, false);

  // Four callbacks must all enter before any one is released. This is the
  // page-load read burst that an exclusive global mutex cannot accommodate.
  // Include the same account and both entry points as well as another account.
  const release = deferred<void>();
  const allEntered = deferred<void>();
  let entered = 0;
  const reads = [actorA, actorA, { ...actorA, entry: 'quick' as const }, actorB].map(actor => (
    runActorTransaction(database, config, actor, async port => {
      const result = await port.query<{ read_only: string; id: string }>(`
        SELECT current_setting('transaction_read_only') AS read_only, id::text
          FROM projed_core.profiles WHERE id = projed_core.current_actor_user_id_v1()
      `);
      assert.equal(result.rows[0]?.read_only, 'on');
      assert.equal(result.rows[0]?.id, actor.localUserId, 'each read retains its own RLS identity');
      entered += 1;
      if (entered === 4) allEntered.resolve();
      await release.promise;
    }, { readOnly: true })
  ));
  for (const read of reads) void read.catch(() => undefined);
  let outcomes: PromiseSettledResult<void>[];
  try {
    await waitBounded(allEntered.promise, 'FOUR_READS_ENTER_WITHOUT_SERIALIZATION', 750);
  } finally {
    release.resolve();
    outcomes = await Promise.allSettled(reads);
  }
  for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;

  for (const sql of [
    'UPDATE projed_core.profiles SET display_name = display_name WHERE id = projed_core.current_actor_user_id_v1()',
    'SELECT id FROM projed_core.profiles WHERE id = projed_core.current_actor_user_id_v1() FOR UPDATE',
  ]) {
    await assert.rejects(
      runActorTransaction(database, config, actorA, port => port.query(sql), { readOnly: true }),
      (error: unknown) => error instanceof KernelError &&
        (error.cause as { code?: string } | undefined)?.code === '25006',
      'PostgreSQL must reject writes and row locks inside a shared reader',
    );
  }
  await assert.rejects(
    runActorTransaction(database, config, actorA,
      port => port.query('SET TRANSACTION READ WRITE'), { readOnly: true }),
    (error: unknown) => error instanceof KernelError && error.code === 'TRANSACTION_USAGE_INVALID',
  );
  for (const mode of ['revoke','retry-read','retry-revoke'] as const) {
    await verifyQueuedReadRevocation(database, config, actorA, mode);
  }
  // Rejections release their transactions, locks and leases for subsequent work.
  await runActorTransaction(database, config, actorA, port => port.query('SELECT 1'));
}


/** Revocation committed ahead of a queued reader must deny its callback. */
async function verifyQueuedReadRevocation(database: RuntimeDatabase, config: RuntimeConfig, templateActor: ServerActorV1, mode: 'revoke'|'retry-read'|'retry-revoke') {
  const actor = { ...templateActor, localUserId: randomUUID(), contextId: randomUUID() };
  const adminUrl = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL ?? 'invalid:');
  const runtimeUrl = new URL(config.databaseUrl);
  assert.ok(adminUrl.protocol === 'postgresql:' && adminUrl.hostname === '127.0.0.1'
    && adminUrl.username === 'postgres' && adminUrl.port === runtimeUrl.port
    && adminUrl.pathname === runtimeUrl.pathname && /^\/dev139_s3_[0-9a-f]{32}$/u.test(adminUrl.pathname),
  'revocation fixture admin must match the disposable nonce database');
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  let reader: Promise<unknown> | undefined;
  let entered = false;
  try {
    const identity = await admin.query<{ valid: boolean }>(
      "SELECT current_database()=$1 AND session_user='postgres' AND inet_server_addr()='127.0.0.1'::inet AS valid",
      [config.binding.databaseName]);
    assert.equal(identity.rows[0]?.valid, true);
    // Own fixture: revocation revisions are monotonic. Never rewind the
    // shared actors' guards to make later cases pass. The nonce DB owns cleanup.
    await admin.query('INSERT INTO projed_core.profiles(id) VALUES($1)', [actor.localUserId]);
    await admin.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES($1,true,1)', [actor.localUserId]);
    await runActorTransaction(database, config, actor, port => port.query('SELECT 1'), { readOnly: true });
    await admin.query('BEGIN');
    await admin.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1', 0))");
    if (mode !== 'retry-read') await admin.query('UPDATE projed_core.account_authorization_guards SET active=false,revision=revision+1 WHERE local_user_id=$1', [actor.localUserId]);
    const marker = (await admin.query<{ marker: Date }>('SELECT clock_timestamp() AS marker')).rows[0]!.marker;
    reader = runActorTransaction(database, config, actor, async () => { entered = true; }, { readOnly: true });
    void reader.catch(() => undefined);
    const monitor = await database.checkout();
    try {
      const until = performance.now() + OBSERVATION_WINDOW_MS;
      let waiting = false;
      do {
        waiting = (await findRuntimeLockWaiters(monitor.client, marker)).length > 0;
        if (!waiting) await sleep(10);
      } while (!waiting && performance.now() < until);
      assert.equal(waiting, true, 'read must queue behind the writer');
      if (mode !== 'revoke') {
        // A new statement on the same backend proves the first lock wait timed out.
        const [first] = await findRuntimeLockWaiters(monitor.client, marker);
        assert.ok(first?.query_start);
        const next = new Date(first.query_start.getTime() + 1);
        const limit = performance.now() + config.profile.runtime.timeouts.lockMillis + OBSERVATION_WINDOW_MS;
        let queuedAgain = false;
        do {
          await sleep(20);
          queuedAgain = (await findRuntimeLockWaiters(monitor.client, next)).some(row => row.pid === first.pid);
        } while (!queuedAgain && performance.now() < limit);
        assert.ok(queuedAgain, 'read must retry the shared lock on the same lease');
      }
      assert.equal(entered, false);
    } finally { monitor.release(); }
    await admin.query('COMMIT');
    if (mode === 'retry-read') {
      await reader;
      assert.equal(entered, true);
      return;
    }
    await assert.rejects(reader, (error: unknown) => error instanceof KernelError && error.code === 'ACCESS_DENIED');
    assert.equal(entered, false, 'revoked reader must never enter its callback');
  } finally {
    await admin.query('ROLLBACK');
    if (reader) await Promise.allSettled([reader]);
    await admin.end();
  }
}
