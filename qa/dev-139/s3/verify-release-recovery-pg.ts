import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { loadRuntimeConfig, sha256, type RuntimeConfig } from '../../../server/config.js';
import { RuntimeDatabase } from '../../../server/db.js';
import { PostgresAppSessionStore } from '../../../server/postgresAppSessionStore.js';
import type { StoredAppSession, StoredLoginIntent } from '../../../server/appSessionStore.js';
import type { ProducerVerifiedIdentity } from '../../../server/identityConsumer.js';
import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';
import { DomainReadRepository } from '../../../server/domainRead.js';
import { DomainWriteRepository } from '../../../server/domainWrite.js';
import { publishSyntheticPrincipalState } from '../s2/principalStateFixture.js';
import { applySourceMigrations } from '../../../scripts/lib/dev139-apply-migrations.mjs';

const config = loadRuntimeConfig();
assert.equal(config.env, 'disposable');
assert.match(config.binding.databaseName, /^dev139_s3_[a-f0-9]{32}$/u);
const baselineRoot = resolve('output/dev139-release-baseline-55');
const old = async (name: string) => import(pathToFileURL(resolve(baselineRoot, `server/${name}.ts`)).href);
const [{ RuntimeDatabase: OldDatabase }, { PostgresAppSessionStore: OldStore }, oldActor, oldRead, oldWrite] =
  await Promise.all(['db','postgresAppSessionStore','actorTransaction','domainRead','domainWrite'].map(old));
const oldProfileBytes = readFileSync(resolve(baselineRoot,'config/dev-139/s3-read-disposable.profile.json'));
const oldProfile = JSON.parse(oldProfileBytes.toString());
assert.equal(oldProfile.migrations.length,55);
const migrations = config.profile.migrations.map(({version,path}) => ({version,checksum:sha256(readFileSync(path)),sql:readFileSync(path,'utf8')}));
const oldExpected = oldProfile.migrations.map(({version,path}:{version:string,path:string},i:number) => {
  const checksum=sha256(readFileSync(resolve(baselineRoot,path)));
  assert.equal(checksum,migrations[i]!.checksum);
  return {version,checksum};
});
const oldConfig: RuntimeConfig = {...config,profile:oldProfile,binding:{...config.binding,profileSha256:sha256(oldProfileBytes),
  migrationSha256:Object.fromEntries(oldProfile.migrations.map(({path}:{path:string},i:number)=>[path,oldExpected[i].checksum]))}};
const database = new RuntimeDatabase(config);
const predecessor = new OldDatabase(oldConfig);
const recovery = new RuntimeDatabase(config); // fresh pool = actual process/revision recovery boundary
const adminUrl = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
assert.equal(adminUrl.hostname,'127.0.0.1');assert.equal(Number(adminUrl.port),config.binding.databasePort);
assert.equal(adminUrl.pathname,`/${config.binding.databaseName}`);
const admin = new pg.Client({connectionString:adminUrl.href});
const migratorUrl = new URL(process.env.PROJED_MIGRATOR_DATABASE_URL!);
assert.equal(migratorUrl.hostname,'127.0.0.1');assert.equal(Number(migratorUrl.port),config.binding.databasePort);
assert.equal(migratorUrl.pathname,adminUrl.pathname);assert.equal(migratorUrl.username,'projed_migrator_disposable');
const migrator = new pg.Client({connectionString:migratorUrl.href});
const checks:string[]=[];const hash=()=>randomBytes(32).toString('hex');
const actor=(s:StoredAppSession):ServerActorV1=>({principalId:s.identity.principalId,principalKind:s.identity.principalKind,
 localUserId:s.localUserId,entry:s.entry,contextId:s.contextId,sessionTokenHash:s.tokenHash,
 accountGuardRevision:s.accountGuardRevision,expiresAtMs:s.expiresAtMs});
function intent():StoredLoginIntent {return {tokenHash:hash(),stateHash:hash(),entry:'main',publicOrigin:'https://projed.example.invalid',returnPath:'/',
 oldSessionHash:null,codeVerifier:randomBytes(32).toString('base64url'),status:'pending',claimHash:null,completedSessionHash:null,expiresAtMs:Date.now()+300000};}
function proof(who='a'):ProducerVerifiedIdentity {const now=Date.now();return {contractVersion:'jenfu.sso-handoff.v4',
 manifestSha256:'c5471fa9686566cf2ecb42f6f78f52eed5188e36bcfd8208609a96fc0f829e6a',issuer:'https://platform.example.invalid/api/sso',audience:'projed',
 identityIssuer:'https://securetoken.google.com/local-test',identitySubject:`firebase-${who}`,principalId:`principal:${who}`,
 principalKind:'employee',employeeId:`synthetic-employee-${who}`,googleSubject:`synthetic-google-${who}`,authEpoch:1,authenticatedAtMs:now-60000,
 revokedBeforeMs:null,issuedAtMs:now-1000,expiresAtMs:now+60000,currentStateExpiresAtMs:now+10000,sourceSessionExpiresAtMs:now+3600000,mappingRevision:'12'};}
async function pending(store:PostgresAppSessionStore,who='a') {const row=intent(),identity=proof(who),claim=hash();
 await publishSyntheticPrincipalState(config,identity);await store.begin(row);await store.claim(row.tokenHash,row.stateHash,claim,Date.now());
 return {tokenHash:row.tokenHash,stateHash:row.stateHash,claimHash:claim,sessionTokenHash:hash(),entry:row.entry,contextId:randomUUID(),identity,nowMs:Date.now()};}
async function business(db:RuntimeDatabase,s:StoredAppSession,title:string,legacy=false) {
 const run=legacy?oldActor.runActorTransaction:runActorTransaction;
 const reads=legacy?new oldRead.DomainReadRepository():new DomainReadRepository();
 const writes=legacy?new oldWrite.DomainWriteRepository():new DomainWriteRepository();
 assert.ok((await run(db,config,actor(s),(port:never)=>reads.listTasks(port,'ws-a','board-a'))).some((t:{id:string})=>t.id==='task-a'));
 assert.equal((await run(db,config,actor(s),(port:never)=>writes.updateTask(port,'ws-a','board-a','task-a',{title}))).title,title);
 assert.equal((await run(db,config,actor(s),(port:never)=>reads.listTasks(port,'ws-a','board-a')))[0].title,title);
}
async function snapshot() {return (await admin.query(`SELECT
 (SELECT jsonb_agg(to_jsonb(x) ORDER BY version) FROM (SELECT version,checksum FROM projed_core.schema_migrations) x) AS ledger,
 (SELECT jsonb_agg(to_jsonb(x) ORDER BY id) FROM (SELECT id,legacy_task_id,parent_id,title,status FROM projed_core.wbs_items) x) AS tasks`)).rows;}
try {
 await admin.connect();await migrator.connect();await migrator.query("SELECT pg_advisory_lock(hashtextextended('projed:migration:dev139',0))");
 await predecessor.assertRuntimeBoundary(oldExpected);
 await assert.rejects(database.assertRuntimeBoundary(migrations),{code:'DB_BOUNDARY_INVALID'});
 const oldStore=new OldStore(predecessor);const original=await oldStore.complete(await pending(oldStore));
 await business(predecessor,original,'before-expansion',true);checks.push('actual-55-source-login-read-write-and-59-startup-refusal');
 const stale=await pending(oldStore);const before=await snapshot();
 // A real failing SQL statement after 0056/0057 must roll back both DDL and ledger.
 const blocker=await predecessor.checkout();await blocker.client.query('BEGIN');
 await blocker.client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1',0))");
 let lockEntered!:()=>void;const entered=new Promise<void>(r=>{lockEntered=r;});
 const faultClient={query:async (sql:string,values?:unknown[])=>{
  if(sql==="SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))") {
   // Ask the exact migration transaction whether it can acquire the conflicting
   // lock. This proves exclusion directly instead of sampling pg_locks from a
   // third connection while the Windows runner schedules asynchronous I/O.
   const attempt=await migrator.query("SELECT pg_try_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0)) AS acquired");
   assert.equal(attempt.rows[0].acquired,false,'Active business shared lock must exclude migration');
   lockEntered();
  }
  if(sql===migrations[57]!.sql)return migrator.query('SELECT 1/0');
  return migrator.query(sql,values);
 }} as unknown as pg.Client;
 const failure=assert.rejects(applySourceMigrations(faultClient,migrations,'projed_owner_disposable'),{code:'22012'});
 try {
  await Promise.race([entered,wait(5000).then(()=>{throw new Error('Expansion lock was not reached');})]);
 } finally {await blocker.client.query('ROLLBACK');blocker.release();}
 await failure;assert.deepEqual(await snapshot(),before);
 assert.equal((await admin.query("SELECT to_regclass('projed_core.principal_session_fences_v1') IS NULL AND to_regprocedure('projed_core.actor_is_application_admin_v1()') IS NULL AS clean")).rows[0].clean,true);
 await predecessor.assertRuntimeBoundary(oldExpected);await business(predecessor,original,'rollback-keeps-55-functional',true);
 checks.push('0056-0059-exclusive-business-lock-and-real-failure-atomic-ddl-ledger-data-rollback');
 await migrator.end();
 for(let i=0;i<2;i++) {const result=spawnSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{env:process.env,encoding:'utf8'});
  assert.equal(result.status,0,`Normal migration/idempotent CLI failed: ${result.error?.name??'exit'}`);}
 await database.assertRuntimeBoundary(migrations);await assert.rejects(predecessor.assertRuntimeBoundary(oldExpected),{code:'DB_BOUNDARY_INVALID'});
 assert.equal((await admin.query('SELECT count(*)::int AS n FROM projed_core.schema_migrations')).rows[0].n,migrations.length);
 checks.push('normal-source-bound-cli-forward-59-idempotent-no-ledger-downgrade-old-image-ineligible');
 const currentStore=new PostgresAppSessionStore(database);await assert.rejects(currentStore.complete(stale),{code:'IDENTITY_INVALID'});
 const fresh=await currentStore.complete(await pending(currentStore));await business(database,fresh,'candidate-59-write');
 // A fresh restricted runtime pool with the same qualified 59 source can resume
 // the candidate's persisted Session and data. This is forward recovery, not an old-image rollback.
 await database.end();await recovery.assertRuntimeBoundary(migrations);
 const recoveryStore=new PostgresAppSessionStore(recovery);assert.ok(await recoveryStore.readSession(fresh.tokenHash));
 await business(recovery,fresh,'forward-recovery-59-write');
 const unrelated=await recoveryStore.complete(await pending(recoveryStore,'b'));
 checks.push('qualified-59-source-fresh-login-read-write-and-fresh-pool-forward-recovery');
 await admin.query('BEGIN');
 try {await admin.query('SET LOCAL ROLE projed_owner_disposable');await admin.query('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,0)',['principal:a',randomUUID()]);await admin.query('COMMIT');}
 catch(error){await admin.query('ROLLBACK');throw error;}
 await assert.rejects(business(recovery,fresh,'must-not-write'));
 await assert.rejects(business(recovery,original,'old-must-not-write'));
 assert.ok(await recoveryStore.readSession(unrelated.tokenHash));
 const restored=await recoveryStore.complete(await pending(recoveryStore));await business(recovery,restored,'fresh-post-fence-recovery');
 checks.push('post-recovery-native-revocation-old-sessions-denied-new-login-restored-unrelated-session-retained');
 const parallel=await Promise.all(Array.from({length:20},()=>runActorTransaction(recovery,config,actor(restored),port=>new DomainReadRepository().listTasks(port,'ws-a','board-a'))));
 assert.ok(parallel.every(rows=>rows[0]?.title==='fresh-post-fence-recovery'));
 checks.push('db-lock-repair-twenty-concurrent-protected-reads-no-timeout');
 console.log(JSON.stringify({status:'PASS',checks,evidence:'Synthetic proof + actual restricted native runtime/PG; not Google or production image activation',recoveryKind:'FORWARD_RECOVERY_59; no independent old-feature rollback claim',old55Source:'57f2ec0d1097c4202c43c60a4e3e524ff48c9656'}));
} finally {await Promise.allSettled([admin.end(),migrator.end(),predecessor.end(),database.end(),recovery.end()]);}
