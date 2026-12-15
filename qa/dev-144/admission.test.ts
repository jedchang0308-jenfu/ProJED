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
