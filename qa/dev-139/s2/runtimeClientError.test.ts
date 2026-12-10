import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test, { type TestContext } from 'node:test';
import { Pool, type PoolClient } from 'pg';
import type { RuntimeConfig } from '../../../server/config.js';
import { RuntimeDatabase } from '../../../server/db.js';

const config = {
  env: 'disposable', entry: 'main', databaseUrl: 'postgres://unused:unused@127.0.0.1:1/unused',
  binding: { databaseName: 'unused', runtimeRole: 'projed_runtime_disposable' },
  profile: { runtime: {
    pool: { max: 1, min: 0, idleTimeoutMillis: 1000, connectionTimeoutMillis: 100, maxWaiting: 1 },
    timeouts: { statementMillis: 1000, lockMillis: 1000, idleInTransactionMillis: 1000 },
  } },
} as RuntimeConfig;

function fixture(t: TestContext) {
  const clients: Array<EventEmitter & { query: (sql: string) => Promise<{rows: unknown[]}>; release: (destroy?: boolean) => void }> = [];
  const releases: boolean[] = [];
  const logs: string[] = [];
  t.mock.method(Pool.prototype, 'connect', async () => {
    const client = Object.assign(new EventEmitter(), {
      async query() { return { rows: [] as unknown[] }; },
      release(destroy = false) { releases.push(destroy); },
    });
    clients.push(client);
    return client as unknown as PoolClient;
  });
  t.mock.method(console, 'error', (message: string) => logs.push(message));
  const database = new RuntimeDatabase(config);
  return {database, clients, releases, logs};
}

test('leased Client transport reset rejects the pending request without an unhandled event or replay', async t => {
  const f = fixture(t);
  try {
    const lease = await f.database.checkout();
    const client = f.clients[0]!;
    const reset = Object.assign(new Error('private-connection-details'), {code:'ECONNRESET'});
    let queries = 0;
    client.query = async () => { queries++; client.emit('error', reset); throw reset; };
    await assert.rejects(lease.client.query('SELECT 1'), error => error === reset);
    lease.release(); lease.release(true);
    assert.equal(queries, 1);
    assert.deepEqual(f.releases, [true]);
    assert.equal(client.listenerCount('error'), 0);
    assert.deepEqual(f.logs.map(line => JSON.parse(line)), [{event:'db_leased_client_error',code:'ECONNRESET'}]);
    assert.doesNotMatch(f.logs.join(''), /private-connection-details/);
  } finally { await f.database.end(); }
});

test('reset between queries is contained, destroys only its lease and permits a fresh healthy checkout', async t => {
  const f = fixture(t);
  try {
    const lease = await f.database.checkout();
    assert.doesNotThrow(() => f.clients[0]!.emit('error', Object.assign(new Error('reset'), {code:'ECONNRESET'})));
    lease.release(false);
    const next = await f.database.checkout();
    assert.notEqual(next.client, lease.client);
    await next.client.query('SELECT 1'); next.release(); next.release();
    assert.deepEqual(f.releases, [true, false]);
    assert.equal(f.clients[1]!.listenerCount('error'), 0);
  } finally { await f.database.end(); }
});

test('healthy release removes its temporary handler and does not destroy the connection', async t => {
  const f = fixture(t);
  try {
    const lease = await f.database.checkout();
    assert.equal(f.clients[0]!.listenerCount('error'), 1);
    lease.release();
    assert.equal(f.clients[0]!.listenerCount('error'), 0);
    assert.deepEqual(f.releases, [false]);
    assert.deepEqual(f.logs, []);
  } finally { await f.database.end(); }
});
