import assert from 'node:assert/strict';
import test from 'node:test';
import { readEmployeeLink, hasEmployeeSession } from '../../../server/employeeLinks.js';
import type { ActorQueryPort, ServerActorV1 } from '../../../server/actorTransaction.js';
import type { PoolClient } from 'pg';

const identity = { principalId: 'existing-personal-principal', googleSubject: 'immutable-google-subject' };
const row = { contract_version: 'orgmaster.projed-employee-link.v1', principal_id: identity.principalId,
  google_subject: identity.googleSubject, employee_id: 'existing-employee', status: 'ACTIVE', revision: '2' };
function client(rows: unknown[], available = true) {
  let reads = 0;
  return { query: async (_sql: string, values?: unknown[]) => {
    reads++;
    if (reads === 1) return { rows: [{ available }] };
    assert.deepEqual(values, [identity.principalId, identity.googleSubject]);
    return { rows };
  } } as unknown as PoolClient;
}
test('a verified employee relation retains the immutable personal Principal and Google subject', async () => {
  assert.deepEqual(await readEmployeeLink(client([row]), identity), { ...identity, employeeId: row.employee_id, revision: '2' });
});
test('older owner, missing relation and inactive relation confer no employee access', async () => {
  assert.equal(await readEmployeeLink(client([], false), identity), null);
  assert.equal(await readEmployeeLink(client([]), identity), null);
  assert.equal(await readEmployeeLink(client([{ ...row, status: 'INACTIVE' }]), identity), null);
});
test('ambiguous, mismatched and malformed owner records fail closed', async () => {
  for (const rows of [[row, row], [{ ...row, principal_id: 'other' }], [{ ...row, google_subject: 'other' }],
    [{ ...row, contract_version: 'unknown' }], [{ ...row, revision: '0' }], [{ ...row, revision: '9223372036854775808' }]]) {
    await assert.rejects(readEmployeeLink(client(rows), identity), { code: 'IDENTITY_STATE_UNAVAILABLE' });
  }
});
test('a published contract transport error cannot downgrade to an unverified grant', async () => {
  const database = { query: async () => { throw new Error('database unavailable'); } } as unknown as PoolClient;
  await assert.rejects(readEmployeeLink(database, identity), /database unavailable/);
});
test('invite acceptance uses a bound Session snapshot, not just a personal actor label', async () => {
  let calls = 0;
  const port = { query: async (_sql: string, values: unknown[]) => { calls++; assert.deepEqual(values.slice(0, 2), [identity.principalId, identity.googleSubject]); assert.equal(values[2], 'a'.repeat(64)); return { rows: [{ allowed: true }] }; } } as unknown as ActorQueryPort;
  const actor = { ...identity, principalKind: 'personal', sessionTokenHash: 'a'.repeat(64) } as ServerActorV1;
  assert.equal(await hasEmployeeSession(port, { ...actor, sessionTokenHash: undefined }), false);
  assert.equal(await hasEmployeeSession(port, actor), true);
  assert.equal(await hasEmployeeSession(port, { ...actor, principalKind: 'employee' }), true);
  assert.equal(calls, 1);
});
