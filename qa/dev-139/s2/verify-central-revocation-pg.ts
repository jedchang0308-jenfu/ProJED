import assert from 'node:assert/strict';
import pg from 'pg';
import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { KernelError } from '../../../server/errors.js';
import type { StoredAppSession } from '../../../server/appSessionStore.js';

export async function verifyCentralRevocationPostgres(database: RuntimeDatabase,config: RuntimeConfig,
  sessions: readonly [StoredAppSession,...StoredAppSession[]],unaffected: StoredAppSession): Promise<void> {
  assert.equal(config.profile.environment,'disposable');
  assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/u);
  const session=sessions[0];
  assert.ok(sessions.length>=2);
  assert.deepEqual(new Set(sessions.map(item=>item.entry)),new Set(['main','quick']));
  assert.equal(new Set(sessions.map(item=>item.localUserId)).size,1);
  assert.equal(new Set(sessions.map(item=>item.identity.googleSubject)).size,1);
  assert.notEqual(unaffected.localUserId,session.localUserId);
  const url=new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
  assert.equal(url.hostname,'127.0.0.1');assert.equal(Number(url.port),config.binding.databasePort);
  assert.equal(url.pathname,`/${config.binding.databaseName}`);
  const admin=new pg.Client({connectionString:url.toString()});await admin.connect();
  const actor=(item: StoredAppSession): ServerActorV1=>({principalId:item.identity.principalId,localUserId:item.localUserId,
    sessionTokenHash:item.tokenHash,entry:item.entry,contextId:item.contextId,
    accountGuardRevision:item.accountGuardRevision,expiresAtMs:Date.now()+10_000});
  const check=(item: StoredAppSession)=>runActorTransaction(database,config,actor(item),async()=>true);
  const checkAffected=()=>Promise.all(sessions.map(item=>check(item)));
  const revoke=()=>admin.query('SELECT projed_contract.invalidate_google_sessions_v1($1::text)',[session.identity.googleSubject]);
  let release!:()=>void;
  try {
    const privileges=await admin.query(`SELECT
      has_function_privilege('projed_runtime_disposable','projed_contract.invalidate_google_sessions_v1(text)','EXECUTE') AS execute,
      has_table_privilege('projed_runtime_disposable','projed_contract.v_google_session_accounts_v1','SELECT') AS read,
      has_column_privilege('projed_runtime_disposable','projed_contract.v_account_session_guards_v1','revision','UPDATE') AS write`);
    assert.deepEqual(privileges.rows,[{execute:false,read:false,write:false}]);
    await checkAffected();
    await check(unaffected);
    await admin.query('BEGIN; SET LOCAL ROLE projed_owner_disposable');
    await revoke();await admin.query('ROLLBACK');
    await checkAffected(); // cancelled publication cannot leave a stale/inactive account
    await check(unaffected);

    let entered!:()=>void;
    const started=new Promise<void>(resolve=>{entered=resolve;});
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const inFlight=runActorTransaction(database,config,actor(session),async()=>{entered();await gate;return 'prior-commit';});
    await started;
    try {
      await admin.query("BEGIN; SET LOCAL ROLE projed_owner_disposable; SET LOCAL lock_timeout='250ms'");
      await assert.rejects(revoke(),error=>(error as {code?:string}).code==='55P03');
      await admin.query('ROLLBACK');
    } finally { release(); }
    assert.equal(await inFlight,'prior-commit');
    await admin.query('BEGIN; SET LOCAL ROLE projed_owner_disposable');
    await revoke();await admin.query('COMMIT');
    for (const affected of sessions) {
      await assert.rejects(check(affected),error=>error instanceof KernelError&&error.code==='ACCESS_DENIED');
    }
    await check(unaffected);
    const guard=await admin.query('SELECT active,revision::text FROM projed_core.account_authorization_guards WHERE local_user_id=$1',[session.localUserId]);
    assert.equal(guard.rows[0].active,true);
    assert.equal(guard.rows[0].revision,String(BigInt(session.accountGuardRevision)+1n));
    const unaffectedGuard=await admin.query(
      'SELECT active,revision::text FROM projed_core.account_authorization_guards WHERE local_user_id=$1',
      [unaffected.localUserId],
    );
    assert.deepEqual(unaffectedGuard.rows,[{active:true,revision:unaffected.accountGuardRevision}]);
    await admin.query('BEGIN; SET LOCAL ROLE projed_owner_disposable');
    await revoke();await admin.query('COMMIT');
    for (const affected of sessions) {
      await assert.rejects(check(affected),error=>error instanceof KernelError&&error.code==='ACCESS_DENIED');
    }
    await check(unaffected);
  } finally { release?.();await admin.query('ROLLBACK').catch(()=>{});await admin.end(); }
}
