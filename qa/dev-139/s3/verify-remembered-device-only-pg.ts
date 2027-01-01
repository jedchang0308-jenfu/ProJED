import { QuickTaskRepository } from '../../../server/quickTask.js';
import { CollaborationWriteRepository } from '../../../server/collaborationWrite.js';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { loadRuntimeConfig,sha256 } from '../../../server/config.js';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { createSessionHttpDispatcher } from '../../../server/sessionHttp.js';
import { RuntimeDatabase } from '../../../server/db.js';
import { PostgresAppSessionStore } from '../../../server/postgresAppSessionStore.js';
import { DEVICE_COOKIE_LIFETIME_MS, REMEMBERED_DEVICE_TTL_MS,type StoredLoginIntent } from '../../../server/appSessionStore.js';
import { runActorTransaction,type ServerActorV1 } from '../../../server/actorTransaction.js';
import type { ProducerVerifiedIdentity } from '../../../server/identityConsumer.js';
import { publishSyntheticPrincipalState } from '../s2/principalStateFixture.js';
import { readApplicationAdministrator } from '../../../server/applicationAdministration.js';
import { CollaborationReadRepository } from '../../../server/collaborationRead.js';

const config=loadRuntimeConfig();const database=new RuntimeDatabase(config);const store=new PostgresAppSessionStore(database);
assert.equal(config.env,'disposable');assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/u);
const adminUrl=new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
assert.equal(adminUrl.hostname,'127.0.0.1');assert.equal(Number(adminUrl.port),config.binding.databasePort);
assert.equal(adminUrl.pathname,`/${config.binding.databaseName}`);
const admin=new pg.Client({connectionString:adminUrl.toString()});const checks:string[]=[];
const hash=()=>randomBytes(32).toString('hex');
const actor=(s:Awaited<ReturnType<typeof store.complete>>):ServerActorV1=>({principalId:s.identity.principalId,localUserId:s.localUserId,entry:s.entry,
 contextId:s.contextId,sessionTokenHash:s.tokenHash,accountGuardRevision:s.accountGuardRevision,expiresAtMs:s.expiresAtMs});
async function enroll(entry:'main'|'quick',rememberDevice=true,shortSource=false,targetStore=store){
 const now=Date.now();const origin=entry==='main'?'https://projed.example.invalid':'https://quick.example.invalid';
 const row:StoredLoginIntent={tokenHash:hash(),stateHash:hash(),entry,publicOrigin:origin,returnPath:'/',oldSessionHash:null,
 codeVerifier:randomBytes(32).toString('base64url'),status:'pending',claimHash:null,completedSessionHash:null,expiresAtMs:now+300000,rememberDevice};
 const issueProof=(issued:number):ProducerVerifiedIdentity=>({contractVersion:'jenfu.sso-handoff.v4',manifestSha256:'c5471fa9686566cf2ecb42f6f78f52eed5188e36bcfd8208609a96fc0f829e6a',
 issuer:'https://platform.example.invalid/api/sso',audience:'projed',identityIssuer:'https://securetoken.google.com/local-test',identitySubject:'firebase-a',
 principalId:'principal:a',principalKind:'personal',employeeId:null,googleSubject:'synthetic-google-a',loginSource:'portal',authEpoch:1,authenticatedAtMs:now-60000,
 revokedBeforeMs:null,issuedAtMs:issued-1000,expiresAtMs:issued+(shortSource?1000:60000),currentStateExpiresAtMs:issued+(shortSource?1000:10000),
 sourceSessionExpiresAtMs:issued+(shortSource?2000:8*60*60*1000),mappingRevision:'12'});
 await publishSyntheticPrincipalState(config,issueProof(now));await targetStore.begin(row);const claim=hash();await targetStore.claim(row.tokenHash,row.stateHash,claim,Date.now());
 // Issue the short-lived fixture handoff after owner state and login intent setup.
 const proof=issueProof(Date.now());
 return targetStore.complete({tokenHash:row.tokenHash,stateHash:row.stateHash,claimHash:claim,sessionTokenHash:hash(),entry,contextId:randomUUID(),identity:proof,nowMs:Date.now()});
}
try{
 await database.assertRuntimeBoundary(config.profile.migrations.map(({version,path})=>({version,checksum:sha256(readFileSync(path))})));
 await admin.connect();checks.push('forward-migration-0054-runtime-ledger');
 const mainStarted=Date.now();
 const main=await enroll('main',true,true);
 assert.ok(main.expiresAtMs>=mainStarted+DEVICE_COOKIE_LIFETIME_MS && main.expiresAtMs<=Date.now()+DEVICE_COOKIE_LIFETIME_MS);
 const quick=await enroll('quick',true,true);const legacy=await enroll('main',false);
 assert.equal(main.rememberedDevice,true);assert.equal(quick.rememberedDevice,true);assert.equal(legacy.rememberedDevice,undefined);
 assert.equal(legacy.expiresAtMs,legacy.identity.sourceSessionExpiresAtMs);
 const snapshotBefore=await admin.query('SELECT identity,permission_snapshot,created_resource_permissions FROM projed_core.app_sessions WHERE token_hash=$1',[main.tokenHash]);
 const horizons=await admin.query('SELECT session_version,expires_at_ms FROM projed_core.app_sessions WHERE token_hash=ANY($1::text[])',[[main.tokenHash,quick.tokenHash]]);
 assert.equal(horizons.rowCount,2);
 assert.ok(horizons.rows.every(row=>row.session_version===4 && row.expires_at_ms===null));
 for (const days of [1,91,399]) {
  const later=Date.now()+days*86_400_000;
  const reopened=await new PostgresAppSessionStore(database,{now:()=>later}).readSession(main.tokenHash);
  assert.equal(reopened?.contextId,main.contextId);
  assert.equal(reopened?.expiresAtMs,later+DEVICE_COOKIE_LIFETIME_MS);
 }
 // Only live, previously opted-in v2 rows upgrade at verified foreground renewal.
 for (const expired of [false,true]) {
  const id=hash(),deadline=Date.now()+(expired?-1:1)*REMEMBERED_DEVICE_TTL_MS;
  await admin.query(`INSERT INTO projed_core.app_sessions(token_hash,public_origin,entry,local_user_id,google_subject,context_id,
    account_guard_revision,identity,expires_at_ms,permission_snapshot,session_version)
    SELECT $1,public_origin,entry,local_user_id,google_subject,$2::uuid,account_guard_revision,identity,$3::bigint,
    permission_snapshot,2 FROM projed_core.app_sessions WHERE token_hash=$4`,[id,randomUUID(),deadline,main.tokenHash]);
  const old=(await store.readSession(id))!;
  assert.equal(old.expiresAtMs,deadline);
  if(expired) {
   await assert.rejects(store.renewSession(old,Date.now()));
   assert.equal((await store.readSession(id))!.continuousDevice,undefined);
  } else {
   const upgraded=await store.renewSession(old,Date.now());
   assert.equal(upgraded.continuousDevice,true);
   assert.equal(upgraded.contextId,old.contextId);
   assert.equal(upgraded.tokenHash,id);
   assert.equal((await store.readSession(id))!.continuousDevice,true);
  }
 }
 checks.push('opt-in-main-quick-no-idle-deadline-day-1-91-399-and-legacy-leases');
 await wait(Math.max(0,Math.max(main.identity.sourceSessionExpiresAtMs, quick.identity.sourceSessionExpiresAtMs)-Date.now()+20));
 // Re-publish the original key without a source-session bearer; fresh current identity is sufficient.
 await publishSyntheticPrincipalState(config,main.identity);
 await runActorTransaction(database,config,actor(main),port=>port.query('SELECT projed_core.actor_context_valid_v1() AS valid'));
 const renewed=await store.renewSession(main,Date.now());assert.equal(renewed.contextId,main.contextId);assert.deepEqual(renewed.identity,main.identity);
 assert.ok(renewed.expiresAtMs>main.expiresAtMs);const snapshotAfter=await admin.query('SELECT identity,permission_snapshot,created_resource_permissions FROM projed_core.app_sessions WHERE token_hash=$1',[main.tokenHash]);
 assert.deepEqual(snapshotAfter.rows,snapshotBefore.rows);checks.push('source-expired-renewal-original-snapshot-and-actor');
 await runActorTransaction(database,config,actor(quick),port=>port.query('SELECT projed_core.actor_context_valid_v1() AS valid'));
 const renewedQuick=await store.renewSession(quick,Date.now());
 assert.equal(renewedQuick.entry,'quick');assert.equal(renewedQuick.contextId,quick.contextId);
 assert.equal(renewedQuick.localUserId,quick.localUserId);assert.ok(renewedQuick.expiresAtMs>quick.expiresAtMs);
 checks.push('quick-source-expired-renewal-original-account-and-actor');
 const boards = new CollaborationWriteRepository();
 // Keep native rows intact. Only the synthetic central login changes on another connection.
 const joint={...config,jointLogin:true};
 await admin.query(`CREATE TABLE platform_contract.synthetic_login(principal text,epoch bigint,source text);
   INSERT INTO platform_contract.synthetic_login VALUES ('principal:a',1,'portal');
   CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean
   LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
     SELECT EXISTS(SELECT FROM platform_contract.synthetic_login WHERE principal=$1 AND epoch=$2 AND source=$3)
   $$;
   REVOKE ALL ON FUNCTION platform_contract.login_active_v1(text,bigint,text) FROM PUBLIC;
   GRANT EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) TO projed_runtime_disposable`);
 const readBound=(session:typeof main)=>runActorTransaction(database,joint,actor(session),
   port=>port.query('SELECT projed_core.actor_context_valid_v1() AS valid'));
 const sessionRead=async(s:typeof main,header:string)=>{
   const dispatch=createSessionHttpDispatcher(joint,database,async()=>({...actor(s),principalKind:'personal' as const,employeeId:null}));
   const request=new IncomingMessage(new Socket());
   request.method='GET';request.url='/api/v1/session';
   request.headers={[header]:'v1','x-projed-expected-account-id':s.localUserId,'x-projed-expected-context-id':s.contextId};
   try{return await dispatch(request,'test')}finally{request.socket.destroy()}
 };
 for(const session of [main,quick]){
   await readBound(session);
   assert.equal((await sessionRead(session,'x-projed-logout-target')).status,200);
 }
 await admin.query("UPDATE platform_contract.synthetic_login SET source='projed'");
 for(const session of [main,quick]) await assert.rejects(readBound(session),{code:'ACCESS_DENIED'});
 for(const session of [main,quick]){
   for(const header of ['x-projed-logout-target','x-jenfu-agent-status']){
     const denied=await sessionRead(session,header);
     assert.equal(denied.status,403,header);
     assert.ok(!JSON.stringify(denied.body).includes('"target"'));
   }
 }
 checks.push('session-preview-and-agent-status-refuse-other-login-source');
 await admin.query("UPDATE platform_contract.synthetic_login SET source='portal'");
 const repo=new QuickTaskRepository();
 const capture={captureId:'task_workbench_unplaced_7734608b-3c66-4290-9195-fc7de1841a25',title:'Offline retry',workspaceHint:'ws-a'};
 const counts=async()=> (await admin.query(
   'SELECT (SELECT count(*)::int FROM projed_core.unplaced_tasks WHERE legacy_task_id=$1) tasks, '+
   '(SELECT count(*)::int FROM projed_core.quick_task_capture_receipts WHERE capture_id=$1) receipts',[capture.captureId])).rows[0];
 let staged=false;
 const submit=(interrupt=false)=>runActorTransaction(database,joint,actor(quick),async port=>{
   const receipt=await repo.create(port,capture);
   if(interrupt){
     assert.equal(receipt.created,true);
     staged=true;
     await admin.query('DELETE FROM platform_contract.synthetic_login');
   }
   return receipt;
 });
 await assert.rejects(submit(true),{code:'ACCESS_DENIED'});
 assert.equal(staged,true);
 assert.deepEqual(await counts(),{tasks:0,receipts:0});
 await assert.rejects(submit(),{code:'ACCESS_DENIED'});
 // Restore the disposable fixture to its original state for a separate retry scenario.
 await admin.query("INSERT INTO platform_contract.synthetic_login VALUES ('principal:a',1,'portal')");
 assert.equal((await submit()).created,true);
 assert.equal((await submit()).created,false);
 assert.deepEqual(await counts(),{tasks:1,receipts:1});
 checks.push('quick-inflight-logout-atomic-rollback-and-authorized-retry-once');
 let rolledBackBoard='';
 await assert.rejects(runActorTransaction(database,joint,actor(main),async port=>{
   rolledBackBoard=(await boards.createBoard(port,'ws-a',{title:'Logout during write'})).id;
   await admin.query('DELETE FROM platform_contract.synthetic_login');
 }),{code:'ACCESS_DENIED'});
 assert.ok(rolledBackBoard);
 assert.equal((await admin.query('SELECT FROM projed_core.projects WHERE legacy_board_id=$1',[rolledBackBoard])).rowCount,0);
 for(const session of [main,quick]) await assert.rejects(readBound(session),{code:'ACCESS_DENIED'});
 await admin.query("INSERT INTO platform_contract.synthetic_login VALUES ('principal:a',2,'portal')");
 for(const session of [main,quick]) await assert.rejects(readBound(session),{code:'ACCESS_DENIED'});
 await assert.rejects(submit(),{code:'ACCESS_DENIED'});
 assert.deepEqual(await counts(),{tasks:1,receipts:1});
 checks.push('global-logout-rolls-back-in-flight-board-and-rejects-main-and-quick-after-relogin');
 const created = await runActorTransaction(database,config,actor(main),port =>
   boards.createBoard(port,'ws-a',{title:'Prune only this board'}));
 const other = await enroll('main',false);
 const scopes = async (s:typeof main) => runActorTransaction(database,config,actor(s),async port =>
   (await port.query<{ids:string[]}>(`SELECT ARRAY(SELECT jsonb_object_keys(
      current_setting('projed.session_permissions')::jsonb->'boards')) AS ids`)).rows[0]!.ids.sort());
 const before = await scopes(main);
 const otherBefore = await scopes(other);
 const id = (await admin.query('SELECT id FROM projed_core.projects WHERE legacy_board_id=$1',[created.id])).rows[0].id;
 assert.ok(before.includes(id) && otherBefore.includes(id));
 await runActorTransaction(database,config,actor(main),port=>boards.deleteBoard(port,'ws-a',created.id));
 assert.deepEqual(await scopes(main),before.filter(key=>key!==id));
 assert.deepEqual(await scopes(other),otherBefore.filter(key=>key!==id));
 assert.ok((await scopes(quick)).length>0);
 checks.push('board-delete-prunes-created-and-login-snapshots-without-logout');
 await assert.rejects(store.renewSession(legacy,Date.now()));checks.push('legacy-cannot-renew');
 // Hold the real renewal transaction immediately after its app lock. No
 // production hook or SQL function is changed; only this fixture lease pauses.
 const probe=await enroll('main');
 let entered!:()=>void;const locked=new Promise<void>(done=>{entered=done});
 let release!:()=>void;const resume=new Promise<void>(done=>{release=done});
 const heldDatabase={checkout:async()=>{
  const lease=await database.checkout();const client=lease.client;const original=client.query;
  client.query=(async(...args:unknown[])=>{
   const result=await Reflect.apply(original,client,args);
   if(typeof args[0]==='string'&&args[0].includes('projed:runtime-transaction:v1')){entered();await resume;}
   return result;
  }) as typeof client.query;
  return {client,release:(destroy?:boolean)=>{client.query=original;lease.release(destroy);}};
 }} as unknown as RuntimeDatabase;
 const renewing=new PostgresAppSessionStore(heldDatabase).renewSession(probe,Date.now());
 void renewing.catch(()=>undefined);let revoking:Promise<boolean>|undefined;
 try{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([locked,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('RENEWAL_APP_LOCK_TIMEOUT')),1000)})]);}
  finally{if(timer)clearTimeout(timer);}
  // Both entry points remain readable during renewal's locked state.
  await Promise.all([main,quick].map(session=>runActorTransaction(database,config,actor(session),port=>port.query('SELECT 1'),{readOnly:true})));
  revoking=store.revokeSession(probe.tokenHash,probe.publicOrigin,Date.now());void revoking.catch(()=>undefined);
  const monitor=await database.checkout();
  try{
   const until=performance.now()+500;let waiting=false;
   do{
    const result=await monitor.client.query<{waiting:boolean}>(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity
      WHERE datname=current_database() AND usename=current_user AND pid<>pg_backend_pid()
        AND wait_event_type='Lock' AND wait_event='advisory' AND query LIKE '%projed:runtime-transaction:v1%') AS waiting`);
    waiting=result.rows[0]?.waiting===true;if(!waiting)await wait(10);
   }while(!waiting&&performance.now()<until);
   assert.equal(waiting,true,'revocation must wait for the shared renewal lock');
  }finally{monitor.release();}
 }finally{release();await Promise.allSettled([renewing,...(revoking?[revoking]:[])]);}
 await renewing;if(revoking)await revoking;
 assert.notEqual((await store.readSession(probe.tokenHash))!.revokedAtMs,null);
 await assert.rejects(store.renewSession(probe,Date.now()));
 checks.push('renewal-shares-app-lock-with-main-quick-reads-and-excludes-revocation');

 const beforeParallel=(await store.readSession(main.tokenHash))!;
 const parallel=await Promise.all([store.renewSession(main,Date.now()),store.renewSession(main,Date.now())]);
 // Promise.all preserves input order, not the database lock/commit order.
 // Neither result may shorten the existing expiry; the durable row must retain
 // the greatest result regardless of which transaction acquired its lock first.
 assert.ok(parallel.every(value=>value.expiresAtMs>=beforeParallel.expiresAtMs));
 assert.ok((await store.readSession(main.tokenHash))!.expiresAtMs>=Math.max(...parallel.map(value=>value.expiresAtMs)));
 checks.push('concurrent-monotonic-renewal');
 // Exact v1 source cap survives the forward migration; owner cannot accidentally convert old data.
 await assert.rejects(admin.query(`INSERT INTO projed_core.app_sessions(token_hash,public_origin,entry,local_user_id,google_subject,context_id,account_guard_revision,identity,expires_at_ms,permission_snapshot,session_version)
 SELECT $1,public_origin,entry,local_user_id,google_subject,$2::uuid,account_guard_revision,identity,expires_at_ms,permission_snapshot,1
 FROM projed_core.app_sessions WHERE token_hash=$3`,[hash(),randomUUID(),main.tokenHash]),(e:unknown)=>(e as {code:string}).code==='23514');checks.push('v1-source-check-retained');
 // Ordinary runtime updates cannot extend a credential through the generic revoke policy.
 const lease=await database.checkout();try{
  await lease.client.query('BEGIN');await lease.client.query("SELECT set_config('projed.session_token_hash',$1,true)",[main.tokenHash]);
  await assert.rejects(lease.client.query('UPDATE projed_core.app_sessions SET expires_at_ms=expires_at_ms+1 WHERE token_hash=$1',[main.tokenHash]));
  await lease.client.query('ROLLBACK');
 }finally{lease.release();}checks.push('runtime-renewal-scope-required');
 // Current-state outage is retryable and leaves the existing deadline untouched.
 const beforeOutage=(await store.readSession(quick.tokenHash))!;await admin.query('DELETE FROM platform_contract.synthetic_projed_states WHERE principal_id=$1',[main.identity.principalId]);
 await assert.rejects(store.renewSession(quick,Date.now()));assert.equal((await store.readSession(quick.tokenHash))!.contextId,beforeOutage.contextId);
 assert.equal((await admin.query('SELECT expires_at_ms FROM projed_core.app_sessions WHERE token_hash=$1',[quick.tokenHash])).rows[0].expires_at_ms,null);
 await publishSyntheticPrincipalState(config,main.identity);checks.push('principal-unavailable-preserves-valid-session');
 await publishSyntheticPrincipalState(config,{...main.identity,authEpoch:2});await assert.rejects(store.renewSession(quick,Date.now()));
 await publishSyntheticPrincipalState(config,main.identity);checks.push('principal-epoch-drift-refused');
 // Both possible lock orderings end with the original credential irrevocably logged out.
 await Promise.allSettled([store.renewSession(main,Date.now()),store.revokeSession(main.tokenHash,main.publicOrigin,Date.now())]);
 assert.notEqual((await store.readSession(main.tokenHash))!.revokedAtMs,null);await assert.rejects(store.renewSession(main,Date.now()));
 assert.equal((await store.readSession(quick.tokenHash))!.revokedAtMs,null);checks.push('logout-renewal-race-no-resurrection-independent-entry');
 await admin.query('SELECT projed_contract.invalidate_google_sessions_v1($1)',[main.identity.googleSubject]);
 await assert.rejects(store.renewSession(quick,Date.now()));await assert.rejects(runActorTransaction(database,config,actor(quick),port=>port.query('SELECT 1')));
 checks.push('central-revocation-fences-all-device-sessions');
 // The current worker definitions use a versioned lifetime at every original source check.
 for(const name of ['app_session_revoke_v1','meeting_run_cancel_guard_v1','meeting_asr_run_live_v1','meeting_discussion_live_v1','meeting_llm_private_scope_v1']){
  const def=await admin.query("SELECT pg_get_functiondef(oid) AS body,prosecdef,NOT EXISTS(SELECT 1 FROM aclexplode(COALESCE(proacl,acldefault('f',proowner))) acl WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE') AS no_public_execute FROM pg_proc WHERE pronamespace='projed_core'::regnamespace AND proname=$1",[name]);
  if(name==='app_session_revoke_v1')assert.match(def.rows[0].body,/session_version\s*=\s*2/u);
  else{
   assert.match(def.rows[0].body,/session_version\s+IN\s*\(2,\s*3,\s*4\)/u);
   assert.match(def.rows[0].body,/local_session_policy\s*=\s*'local-unbounded'/u);
   assert.match(def.rows[0].body,/session\.expires_at_ms>extract\(epoch FROM clock_timestamp\(\)\)\*1000/u);
  }
  assert.equal(def.rows[0].prosecdef,false);assert.equal(def.rows[0].no_public_execute,true);
 }checks.push('worker-current-functions-versioned-horizon-invoker-and-no-public-execute');
 // App-only publication fences both the existing v4 device Session and a v4
 // PKCE intent started before publication, without changing the identity epoch.
 const appSession=await enroll('main');
 const appQuick=await enroll('quick');
 const appNow=Date.now();const appIntent:StoredLoginIntent={tokenHash:hash(),stateHash:hash(),entry:'main',
  publicOrigin:appSession.publicOrigin,returnPath:'/',oldSessionHash:null,codeVerifier:randomBytes(32).toString('base64url'),
  status:'pending',claimHash:null,completedSessionHash:null,expiresAtMs:appNow+60000};
 await store.begin(appIntent);const appClaim=hash();await store.claim(appIntent.tokenHash,appIntent.stateHash,appClaim,Date.now());
 await admin.query('BEGIN');
 try{
  await admin.query('SET LOCAL ROLE projed_owner_disposable');
  const fence=await admin.query('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,0)',[appSession.identity.principalId,randomUUID()]);
  assert.equal(fence.rows[0].generation,'1');assert.equal(fence.rows[0].invalidated_accounts,1);
  await admin.query('COMMIT');
 }catch(error){await admin.query('ROLLBACK');throw error;}
 await assert.rejects(runActorTransaction(database,config,actor(appSession),port=>port.query('SELECT 1')));
 await assert.rejects(runActorTransaction(database,config,actor(appQuick),port=>port.query('SELECT 1')));
 await assert.rejects(store.renewSession(appQuick,Date.now()));
 await assert.rejects(store.renewSession(appSession,Date.now()));checks.push('app-only-fence-revokes-v4-main-quick-device-authority');
 await assert.rejects(store.complete({tokenHash:appIntent.tokenHash,stateHash:appIntent.stateHash,claimHash:appClaim,
  sessionTokenHash:hash(),entry:'main',contextId:randomUUID(),identity:appSession.identity,nowMs:Date.now()}));
 checks.push('app-only-fence-rejects-v4-old-login-intent');
 const freshApp=await enroll('main');assert.equal(freshApp.identity.authEpoch,appSession.identity.authEpoch);
 assert.equal(freshApp.identity.mappingRevision,appSession.identity.mappingRevision);
 await runActorTransaction(database,config,actor(freshApp),port=>port.query('SELECT 1'));
 checks.push('app-only-fence-v4-fresh-login-preserves-global-epoch-and-mapping');
 // The personal v4 identity stays personal/null-Employee. An explicit typed
 // owner App grant supplies its own exact Employee pin without relinking it.
 await admin.query(readFileSync('scripts/local-host/admin-projection-fixture.sql','utf8'));
 await admin.query('INSERT INTO orgmaster_contract.projed_administration_fixture_v1(principal_id,employee_id,grant_id) VALUES($1,$2,$3)',
  ['principal:a','published-employee-a',randomUUID()]);
 const administratorStore=new PostgresAppSessionStore(database,{readApplicationAdministrator});
 const personalAdmin=await enroll('main',true,false,administratorStore);
 const revisions=new CollaborationReadRepository();
 const readRevisions=(session:typeof personalAdmin)=>runActorTransaction(database,config,actor(session),
   port=>revisions.listResourceRevisions(port),{readOnly:true});
 assert.equal(personalAdmin.identity.principalKind,'personal');assert.equal(personalAdmin.identity.employeeId,null);
 const adminSnapshot=(await admin.query('SELECT permission_snapshot FROM projed_core.app_sessions WHERE token_hash=$1',[personalAdmin.tokenHash])).rows[0].permission_snapshot;
 assert.equal(adminSnapshot.boardAccessPolicy,2);
 assert.ok(adminSnapshot.applicationAdministration.grantId);
 assert.equal(adminSnapshot.applicationAdministration.roleCode,undefined);
 await runActorTransaction(database,config,actor(personalAdmin),async port=>{
  assert.equal((await port.query('SELECT projed_core.actor_is_application_admin_v1() allowed')).rows[0]!.allowed,false);
 });checks.push('personal-v4-appadmin-continuity-without-private-board-grant');
 const adminRevisions=await readRevisions(personalAdmin);
 assert.ok(adminRevisions.every(row=>row.boardId!=='board-private'));
 await admin.query('BEGIN');try{
  await admin.query("UPDATE orgmaster_contract.projed_administration_fixture_v1 SET status='revoked' WHERE principal_id=$1",[personalAdmin.identity.principalId]);
  await admin.query('SET LOCAL ROLE projed_owner_disposable');
  await admin.query('SELECT projed_contract.invalidate_principal_sessions_v1($1)',[personalAdmin.identity.principalId]);
  await admin.query('COMMIT');
 }catch(error){await admin.query('ROLLBACK');throw error;}
 await assert.rejects(runActorTransaction(database,config,actor(personalAdmin),port=>port.query('SELECT 1')));
 await assert.rejects(readRevisions(personalAdmin));
 const personalOrdinary=await enroll('main',true,false,administratorStore);
 assert.equal(personalOrdinary.identity.employeeId,null);
 const ordinarySnapshot=(await admin.query('SELECT permission_snapshot FROM projed_core.app_sessions WHERE token_hash=$1',[personalOrdinary.tokenHash])).rows[0].permission_snapshot;
 assert.equal(ordinarySnapshot.applicationAdministration,undefined);
 const ordinaryRevisions=await readRevisions(personalOrdinary);
 assert.deepEqual(adminRevisions,ordinaryRevisions);
 assert.ok(ordinaryRevisions.every(row=>row.boardId!=='board-private'));
 const quickOrdinary=await enroll('quick',true,false,administratorStore);
 assert.deepEqual(await readRevisions(quickOrdinary),ordinaryRevisions);
 checks.push('personal-v4-appadmin-revocation-keeps-global-identity-and-denies-old-snapshot');
 const grantDeadline=Date.now()+60_000;
 await admin.query("UPDATE orgmaster_contract.projed_administration_fixture_v1 SET status='active',valid_until=to_timestamp($2::double precision/1000) WHERE principal_id=$1",[personalAdmin.identity.principalId,grantDeadline]);
 const limited=await enroll('main',true,false,administratorStore);
 assert.equal(limited.expiresAtMs,grantDeadline);
 const afterDeadline=new PostgresAppSessionStore(database,{now:()=>grantDeadline+1,readApplicationAdministrator});
 assert.equal((await afterDeadline.readSession(limited.tokenHash))!.expiresAtMs,grantDeadline);
 await assert.rejects(afterDeadline.renewSession(limited,grantDeadline+1),{code:'IDENTITY_INVALID'});
 checks.push('temporary-administration-deadline-survives-enrollment-and-refuses-renewal');
 console.log(JSON.stringify({status:'PASS',scope:'DEV143_DEVICE_SESSION_LOCAL_ACCEPTANCE',checks}));
}finally{await admin.end();await database.end();}
