import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {createAiNativeResolver} from '../../server/aiRuntime.js';
import {AiError} from '../../server/aiContract.js';
import {KernelError} from '../../server/errors.js';
import type {AiProof} from '../../server/aiSessions.js';
import {PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,PLATFORM_PROJED_PRINCIPAL_STATE_SQL} from '../../server/platformPrincipalState.js';

const binding={contractVersion:'jenfu.sso-handoff.v4' as const,manifestSha256:'a'.repeat(64),issuer:'https://platform.example.test/api/sso',audience:'projed' as const};
const proof={principal:{principalId:'synthetic-admission',employeeId:'employee',identityIssuer:'https://securetoken.google.com/test',identitySubject:'synthetic-subject'},authEpoch:1,authentication:{authenticatedAt:new Date(Date.now()-60000).toISOString()}} as AiProof;
const row=()=>({contract_version:PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT.contractVersion,principal_id:proof.principal.principalId,principal_kind:'employee',employee_id:'employee',identity_issuer:proof.principal.identityIssuer,identity_subject:proof.principal.identitySubject,google_subject:'synthetic-google',mapping_revision:'1',auth_epoch:'1',revoked_before:null,read_at:new Date(Date.now()-1)});

test('AI native resolver maps only exact no-admission to identity_unmapped403 without proceeding',async()=>{
 let calls=0;
 const client={query:async(sql:string)=>{calls++;assert.equal(sql,PLATFORM_PROJED_PRINCIPAL_STATE_SQL);return {rows:[]};}} as unknown as PoolClient;
 await assert.rejects(createAiNativeResolver(binding,'development')(client,proof),e=>e instanceof AiError&&e.aiCode==='identity_unmapped'&&e.status===403&&!e.retryable);
 assert.equal(calls,1);
});

test('AI native resolver keeps valid native mapping and rejects ambiguous, SQL/timeout and malformed states as503',async()=>{
 const resolver=createAiNativeResolver(binding,'development'),localUserId=randomUUID();
 let mappingReads=0;
 const client={query:async(sql:string)=>{
  if(sql===PLATFORM_PROJED_PRINCIPAL_STATE_SQL)return {rows:[row()]};
  if(sql.includes('FROM projed_core.google_identity_proofs')){mappingReads++;return {rows:[{local_user_id:localUserId}]};}
  if(sql.includes('FROM projed_core.account_authorization_guards'))return {rows:[{active:true,revision:'1'}]};
  assert.ok(sql.includes('set_config')||sql.includes('pg_advisory_xact_lock_shared'));
  return {rows:[]};
 }} as unknown as PoolClient;
 assert.equal((await resolver(client,proof)).localUserId,localUserId);assert.equal(mappingReads,1);
 for(const outcome of ['duplicate','shape','42501','57014','ETIMEDOUT']){
  const failed={query:async(sql:string)=>{assert.equal(sql,PLATFORM_PROJED_PRINCIPAL_STATE_SQL);if(outcome==='duplicate')return {rows:[row(),row()]};if(outcome==='shape')return {rows:[{...row(),unexpected:true}]};throw Object.assign(new Error('private dependency detail'),{code:outcome});}} as unknown as PoolClient;
  await assert.rejects(resolver(failed,proof),e=>e instanceof KernelError&&e.httpStatus===503&&e.code==='IDENTITY_STATE_UNAVAILABLE');
 }
});

test('AI personal admission requires an exact personal state, active mapping and current epoch',async()=>{
 const resolver=createAiNativeResolver(binding,'development'),localUserId=randomUUID();
 const personal={...proof,principal:{...proof.principal,employeeId:null}};
 let active=true;
 const client={query:async(sql:string)=>{
  if(sql===PLATFORM_PROJED_PRINCIPAL_STATE_SQL)return {rows:[{...row(),principal_kind:'personal',employee_id:null}]};
  if(sql.includes('FROM projed_core.google_identity_proofs'))return {rows:[{local_user_id:localUserId}]};
  if(sql.includes('FROM projed_core.account_authorization_guards'))return {rows:[{active,revision:'1'}]};
  assert.ok(sql.includes('set_config')||sql.includes('pg_advisory_xact_lock_shared'));
  return {rows:[]};
 }} as unknown as PoolClient;
 const admitted=await resolver(client,personal);
 assert.equal(admitted.localUserId,localUserId);
 assert.equal(admitted.principalKind,'personal');
 assert.equal(admitted.googleSubject,'synthetic-google');
 for(const wrong of [proof,{...personal,authEpoch:0}])
  await assert.rejects(resolver(client,wrong),e=>e instanceof AiError&&e.status===401);
 active=false;
 await assert.rejects(resolver(client,personal),e=>e instanceof AiError&&e.status===403);
});

test('personal AI permissions intersect native and invited roles on the one active approved board',async()=>{
 const {captureSessionPermissions}=await import('../../server/sessionPermissions.js');
 const identity={principalKind:'personal' as const,principalId:'external',googleSubject:'subject'};
 let granted=true;
 const board={id:'approved',workspace_id:'shared',board_role:'editor',inherited_role:'admin',
  capabilities:['read_board','edit_task'],approved_capabilities:['read_board'],direct_capabilities:['read_board','edit_task'],
  owns_workspace:false,created_board:false,external_invite_id:'accepted',approved_role:'viewer',external_revoked_at:null};
 const client={query:async(sql:string,args:unknown[])=>{
  if(sql.includes('to_regprocedure'))return {rows:[{available:true}]};
  if(sql.includes('read_projed_employee_relationship_v1'))return {rows:[{contract_version:'orgmaster.projed-employee-relationship.v1',
   principal_id:identity.principalId,google_subject:identity.googleSubject,employee_id:null,status:'NONE',revision:null,relationship_source:null,valid_until:null}]};
  if(sql.includes('FROM projed_core.tenants tenant')){assert.equal(args[1],false);return {rows:[]};}
  if(sql.includes('FROM projed_core.projects board'))return {rows:[board,{...board,id:'pending',external_invite_id:'pending'},
   {...board,id:'revoked',external_revoked_at:new Date()},{...board,id:'other',external_invite_id:null}]};
  assert.ok(sql.includes('read_projed_external_qualification_v1'));
  assert.equal(args[1],identity.principalId);assert.equal(args[3],identity.googleSubject);
  assert.deepEqual(args[0],['accepted','pending']);assert.deepEqual(args[4],['approved','pending']);
  assert.deepEqual(args[5],['viewer','viewer']);
  return {rows:granted?[{position:1}]:[]};
 }} as unknown as PoolClient;
 const permissions=await captureSessionPermissions(client,identity);
 assert.deepEqual(permissions.workspaces,{});
 assert.deepEqual(Object.keys(permissions.boards),['approved']);
 assert.ok(permissions.boards.approved);
 assert.deepEqual(permissions.boards.approved.capabilities,['read_board']);
 assert.equal(permissions.boards.approved.inheritedRole,null);
 // The native membership row can outlive withdrawal. No new session may inherit it.
 granted=false;
 const after=await captureSessionPermissions(client,identity);
 assert.deepEqual(after.boards,{});
 assert.deepEqual(after.workspaces,{});
});
