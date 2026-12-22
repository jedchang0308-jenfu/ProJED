import assert from 'node:assert/strict';
import test from 'node:test';
import type { IncomingMessage } from 'node:http';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { createLocalAuth } from '../../../scripts/local-host/auth.js';

const origin='http://127.0.0.1:13142';
const config={env:'disposable',host:'127.0.0.1',binding:{databaseName:'dev139_s3_'+'a'.repeat(32),connectionMode:'loopback'},
 profile:{database:{host:'127.0.0.1'}}} as unknown as RuntimeConfig;
const central={brokerOrigin:'http://localhost:13000',callerToken:'a'.repeat(43)};
const token=Buffer.alloc(32,17).toString('base64url');
function fixture(overrides:Record<string,unknown>={}, solo=false){
 const queries:string[]=[];
 const row={identity:{contractVersion:'jenfu.sso-handoff.v4',principalId:'actual-principal',principalKind:'personal',googleSubject:'actual-owner-subject'},
  google_subject:'actual-owner-subject',test_subject:null,local_user_id:'11111111-1111-4111-8111-111111111111',context_id:'22222222-2222-4222-8222-222222222222',
  revision:'7',entry:'main',local_session_policy:'local-unbounded',local_session_mode:'joint',session_version:3,expires_at_ms:1,permission_snapshot:{},...overrides};
 const database={checkout:async()=>({client:{query:async(sql:string)=>{
  queries.push(sql);
  if(sql.includes('SELECT session.*'))return {rows:[row],rowCount:1};
  if(sql.includes('SELECT 1 FROM projed_core.account_authorization_guards'))return {rows:[{present:true}],rowCount:1};
  return {rows:[],rowCount:0};
 }},release:()=>{}})} as unknown as RuntimeDatabase;
 return {auth:createLocalAuth(config,database,origin,solo?undefined:central),queries};
}
const request=()=>({headers:{cookie:'__projed_session_joint='+token}} as IncomingMessage);

test('local Google actor preserves immutable personal identity for employee invitation checks without upstream reads',async()=>{
 const f=fixture();const actor=await f.auth.resolveActor!(request());
 assert.equal(actor.principalKind,'personal');assert.equal(actor.googleSubject,'actual-owner-subject');
 assert.equal(actor.localSessionPolicy,'local-unbounded');assert.equal(actor.localSessionMode,'joint');
 assert.ok(actor.expiresAtMs>Date.now());
 assert.equal(f.queries.filter(sql=>/orgmaster_contract|platform_contract/.test(sql)).length,0);
});

test('finite Google actor retains owner identity and finite expiry without persistent policy',async()=>{
 const expiry=Date.now()+30000;
 const actor=await fixture({local_session_policy:'source-bound',local_session_mode:null,session_version:1,expires_at_ms:expiry}).auth.resolveActor!(request());
 assert.equal(actor.principalKind,'personal');assert.equal(actor.googleSubject,'actual-owner-subject');
 assert.equal(actor.expiresAtMs,expiry);assert.equal(actor.localSessionPolicy,undefined);
});

test('local actor rejects malformed owner kind, mismatched Google identity, wrong mode and expired employee relation',async()=>{
 for(const invalid of [
  {identity:{principalId:'p',principalKind:'unknown',googleSubject:'actual-owner-subject'}},
  {identity:{principalId:'p',principalKind:'personal',googleSubject:'another-subject'}},
  {google_subject:''},{local_session_mode:'solo'},
  {permission_snapshot:{employeeLink:{validUntilMs:Date.now()-1}}},
 ])await assert.rejects(fixture(invalid).auth.resolveActor!(request()),{code:'IDENTITY_INVALID'});
});

for (const mode of ['solo','joint'] as const) test('A12 ' + mode + ' local return refreshes cookie, probes never do and qualifications still expire', async t => {
  let now = Date.parse('2030-01-01T12:00:00Z');
  t.mock.method(Date,'now',()=>now);
  const until = now + 60_000;
  const f = fixture({local_session_mode:mode,permission_snapshot:{employeeLink:{validUntilMs:until}}},mode==='solo');
  const req = (probe:boolean) => ({method:'GET',url:'/api/v1/session',headers:{
    cookie:'__projed_session_' + mode + '=' + token,...(probe?{'x-jenfu-session-probe':'v1'}:{})}} as IncomingMessage);
  now = until - 1;
  for (const passive of [true,false,true]) {
    const request = req(passive);
    const actor = await f.auth.resolveActor!(request);
    assert.equal(actor.localSessionMode,mode);
    assert.equal(actor.expiresAtMs,until);
    const reply = await f.auth.resolveSessionInfo!(request,actor);
    if (passive) assert.equal(reply.setCookie === undefined,true);
    else assert.ok(reply.setCookie?.includes('Max-Age=34560000'));
  }
  now = until;
  for (const passive of [true,false]) await assert.rejects(f.auth.resolveActor!(req(passive)),{code:'IDENTITY_INVALID'});
  assert.ok(f.queries.every(sql => !/\b(UPDATE|DELETE|INSERT)\b/iu.test(sql)));
});
