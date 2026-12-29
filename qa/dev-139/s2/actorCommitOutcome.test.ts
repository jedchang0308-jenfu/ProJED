import assert from 'node:assert/strict';
import test from 'node:test';

import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { KernelError } from '../../../server/errors.js';
import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';

const actor: ServerActorV1 = {
  principalId: 'fixture-principal',
  localUserId: '11111111-1111-4111-8111-111111111111',
  entry: 'main',
  contextId: '22222222-2222-4222-8222-222222222222',
  expiresAtMs: Date.now() + 60_000,
  accountGuardRevision: '1',
};

const config = {
  profile: {
    runtime: {
      timeouts: {
        transactionMillis: 5_000,
        statementMillis: 2_000,
        lockMillis: 1_000,
        idleInTransactionMillis: 5_000,
      },
    },
  },
} as unknown as RuntimeConfig;

type CommitResult = 'success' | '23503' | 'ECONNRESET' | '40001';

function fakeDatabase(commitResult: CommitResult, loginChecks: boolean[] = [], lockFailures = 0, failRollback = false) {
  const statements: string[] = [];
  const releases: boolean[] = [];
  const client = {
    async query(text: string) {
      statements.push(text.trim());
      if (text.includes('projed:runtime-transaction:v1') && lockFailures-- > 0)
        throw Object.assign(new Error('lock timeout'), {code:'55P03'});
      if (failRollback && text === 'ROLLBACK') throw new Error('lost connection');
      if (text.includes('platform_contract.login_active_v1')) {
        assert.match(text, /identity->>'authEpoch'/);
        return { rowCount: loginChecks.shift() === true ? 1 : 0, rows: [] };
      }
      if (text.trim() === 'COMMIT' && commitResult !== 'success') {
        const error = new Error('synthetic ' + commitResult);
        Object.assign(error, { code: commitResult });
        throw error;
      }
      if (text.includes('actor_context_valid_v1')) return { rows: [{ valid: true }] };
      return { rows: [] };
    },
  };
  const database = {
    async checkout() {
      return {
        client,
        release(destroy = false) {
          releases.push(destroy);
        },
      };
    },
  } as unknown as RuntimeDatabase;

  return { database, statements, releases };
}

function errorWith(code: string, httpStatus: number) {
  return (error: unknown): boolean => error instanceof KernelError
    && error.code === code
    && error.httpStatus === httpStatus;
}

for (const entry of ['main','quick'] as const) {
  for (const readOnly of [true,false]) {
    test(entry+' checks Platform generation before work and before '+(readOnly?'delivery':'commit'), async () => {
      const managed = { ...config, env: 'managed' as const };
      const session = { ...actor, entry, sessionTokenHash: 'a'.repeat(64) };
      for (const checks of [[false],[true,false],[true,true]]) {
        const allowed = checks.length === 2 && checks[1];
        const started = checks[0];
        const fake = fakeDatabase('success', checks);
        let called = false;
        const work = runActorTransaction(fake.database, managed, session, async () => {
          called = true;
          return 'authorized';
        }, {readOnly});
        if (allowed) assert.equal(await work,'authorized');
        else {
          await assert.rejects(work, {code:'ACCESS_DENIED'});
          assert.ok(fake.statements.includes('ROLLBACK'));
        }
        assert.equal(called,started);
        assert.equal(checks.length,0);
        assert.equal(commitCount(fake.statements),allowed ? 1 : 0);
      }
    });
  }
}

test('joint launch checks both the synthetic handoff and the AI proof even without persistent cookies', async () => {
  const joint = { ...config, env: 'disposable' as const, jointLogin: true };
  for (const checks of [[false], [true,false], [true,true]]) {
    const allowed = checks.length === 2 && checks[1];
    const entered = checks[0];
    const fake = fakeDatabase('success',checks);
    let called = false;
    const result = runActorTransaction(fake.database,joint,{...actor,sessionTokenHash:'b'.repeat(64)},async()=>{
      called = true;
      return 'read';
    },{readOnly:true});
    if (allowed) assert.equal(await result,'read');
    else await assert.rejects(result,{code:'ACCESS_DENIED'});
    assert.equal(called,entered);
    assert.equal(commitCount(fake.statements),allowed ? 1 : 0);
    const guards = fake.statements.filter(sql=>sql.includes('platform_contract.login_active_v1'));
    assert.equal(guards.length,entered ? 2 : 1);
    for (const sql of guards) {
      assert.match(sql,/identity#>>'\{identity,principalId\}'/);
      assert.match(sql,/identity#>>'\{authState,authEpoch\}'/);
      assert.match(sql,/ELSE identity->>'authEpoch'/);
    }
  }
});

function commitCount(statements: readonly string[]): number {
  return statements.filter(statement => statement === 'COMMIT').length;
}

test('COMMIT 23503 is a confirmed 409 rejection and destroys its lease without retry', async () => {
  const fake = fakeDatabase('23503');
  let callbackCount = 0;

  await assert.rejects(
    runActorTransaction(fake.database, config, actor, async () => {
      callbackCount += 1;
      return 'callback-result';
    }),
    errorWith('DOMAIN_DATA_INVALID', 409),
  );

  assert.equal(callbackCount, 1);
  assert.equal(commitCount(fake.statements), 1);
  assert.deepEqual(fake.releases, [true]);
  assert.equal(fake.statements.filter(statement => statement === 'ROLLBACK').length, 0);
});

test('COMMIT ECONNRESET remains unknown and never returns the callback result', async () => {
  const fake = fakeDatabase('ECONNRESET');
  let callbackCount = 0;

  await assert.rejects(
    runActorTransaction(fake.database, config, actor, async () => {
      callbackCount += 1;
      return 'must-not-return';
    }),
    errorWith('DB_COMMIT_UNKNOWN', 503),
  );

  assert.equal(callbackCount, 1);
  assert.equal(commitCount(fake.statements), 1);
  assert.deepEqual(fake.releases, [true]);
  assert.equal(fake.statements.filter(statement => statement === 'ROLLBACK').length, 0);
});

test('COMMIT 40001 stays unknown rather than broadening the confirmed rejection class', async () => {
  const fake = fakeDatabase('40001');
  let callbackCount = 0;

  await assert.rejects(
    runActorTransaction(fake.database, config, actor, async () => {
      callbackCount += 1;
      return 'must-not-return';
    }),
    errorWith('DB_COMMIT_UNKNOWN', 503),
  );

  assert.equal(callbackCount, 1);
  assert.equal(commitCount(fake.statements), 1);
  assert.deepEqual(fake.releases, [true]);
  assert.equal(fake.statements.filter(statement => statement === 'ROLLBACK').length, 0);
});

test('successful COMMIT returns the callback result and safely releases the lease', async () => {
  const fake = fakeDatabase('success');
  let callbackCount = 0;

  const result = await runActorTransaction(fake.database, config, actor, async () => {
    callbackCount += 1;
    return { value: 'committed-result' };
  });

  assert.deepEqual(result, { value: 'committed-result' });
  assert.equal(callbackCount, 1);
  assert.equal(commitCount(fake.statements), 1);
  assert.deepEqual(fake.releases, [false]);
});

test('callback query port blocks bare SET statements but allows UPDATE SET clauses', async () => {
  const forbiddenStatements = [
    "SET projed.meeting_ledger_phase='cancel'",
    "/* caller comment */ SET projed.meeting_ledger_phase='cancel'",
    "SELECT 1; SET projed.meeting_ledger_phase='cancel'",
  ];

  for (const statement of forbiddenStatements) {
    const fake = fakeDatabase('success');
    let callbackCount = 0;

    await assert.rejects(
      runActorTransaction(fake.database, config, actor, async port => {
        callbackCount += 1;
        await port.query(statement);
        return 'must-not-return';
      }),
      errorWith('TRANSACTION_USAGE_INVALID', 500),
    );

    assert.equal(callbackCount, 1);
    assert.equal(fake.statements.includes(statement), false, `forbidden SQL was sent: ${statement}`);
    assert.equal(commitCount(fake.statements), 0);
  }

  const fake = fakeDatabase('success');
  const update = 'UPDATE projed_core.meeting_analysis_runs SET state = $1 WHERE id = $2';
  const result = await runActorTransaction(fake.database, config, actor, async port => (
    port.query(update, ['cancelled', 'a4234567-1234-4234-8234-123456789001'])
  ));

  assert.deepEqual(result.rows, []);
  assert.equal(fake.statements.includes(update), true);
  assert.equal(commitCount(fake.statements), 1);
});


test('local v3 horizon requires matching owner-qualified mode; only native v4 can have a null device deadline',async()=>{
  const local={...config,env:'disposable',host:'127.0.0.1',binding:{databaseName:'dev139_s3_'+'a'.repeat(32),connectionMode:'loopback'},profile:{...config.profile,database:{host:'127.0.0.1'}}} as unknown as RuntimeConfig;
  for(const [mode,policy,cfg,expected] of [
    ['joint','local-unbounded',local,true],['solo','local-unbounded',local,true],
    ['joint',undefined,local,false],['joint','source-bound',local,false],
    ['joint','local-unbounded',{...local,env:'managed'},false],
    ['joint','local-unbounded',{...local,host:'0.0.0.0'},false],
    ['joint','local-unbounded',{...local,binding:{...local.binding,databaseName:'other'}},false],
  ] as const){
    let bound=0;
    const database={checkout:async()=>({client:{query:async(sql:string,values:unknown[]=[])=>{
      if(sql.includes('actor_context_valid_v1'))return {rows:[{valid:true}],rowCount:1};
      if(sql.includes("set_config('projed.session_permissions'")){
        bound++;assert.equal(values[6],expected);assert.equal(values[7],mode);
        assert.match(sql,/local_session_policy='source-bound' AND session_version IN \(1,2,4\)/);
        assert.match(sql,/session_version=4 AND expires_at_ms IS NULL/);
        assert.match(sql,/expires_at_ms > extract\(epoch FROM clock_timestamp\(\)\)\*1000/);
        assert.match(sql,/\$7::boolean AND session_version=3 AND local_session_policy='local-unbounded'/);
        assert.match(sql,/local_session_mode=\$8::text/);assert.match(sql,/revoked_at_ms IS NULL/);
        assert.match(sql,/jsonb_typeof\(permission_snapshot #> '\{employeeLink,validUntilMs\}'\)='number'/);
        assert.match(sql,/applicationAdministration,expiresAtMs/);
        return {rows:[{}],rowCount:1};
      }
      if(sql.includes('platform_contract.login_active_v1')){
        assert.equal(mode,'joint');
        return {rows:[{}],rowCount:1};
      }
      return {rows:[],rowCount:0};
    }},release:()=>{}})} as unknown as RuntimeDatabase;
    await runActorTransaction(database,cfg as RuntimeConfig,{...actor,sessionTokenHash:'a'.repeat(64),localSessionPolicy:policy as 'local-unbounded'|undefined,localSessionMode:mode},async()=>{});
    assert.equal(bound,1);
  }
});

test('only a confirmed rollback of the first shared lock can restart a read, with fresh authorization', async () => {
  const session = {...actor, sessionTokenHash:'a'.repeat(64)};
  for (const mode of ['read','revoked','busy','write','rollback-failed'] as const) {
    const fake = fakeDatabase('success', [mode !== 'revoked',true], mode === 'busy' ? 2 : 1, mode === 'rollback-failed');
    let calls = 0;
    const work = runActorTransaction(fake.database, {...config,env:'managed'}, session,
      async () => ++calls, {readOnly: mode !== 'write'});
    if (mode === 'read') assert.equal(await work, 1);
    else await assert.rejects(work, {code: mode === 'revoked' ? 'ACCESS_DENIED' : 'DB_UNAVAILABLE'});
    assert.equal(calls, mode === 'read' ? 1 : 0);
    const attempts = mode === 'write' || mode === 'rollback-failed' ? 1 : 2;
    assert.equal(fake.statements.filter(q => q.startsWith('BEGIN')).length, attempts);
    assert.equal(fake.statements.filter(q => q.includes('projed.actor_principal_id')).length, attempts);
    assert.equal(fake.statements[3], 'ROLLBACK');
    assert.deepEqual(fake.releases,[mode === 'rollback-failed']);
  }
});
