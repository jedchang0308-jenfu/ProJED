import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {isAbsolute,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import pg from 'pg';
import {loadRuntimeConfig,sha256} from '../../server/config.js';
import {RuntimeDatabase} from '../../server/db.js';
import {verifySnapshotBatch} from './verify-snapshot-batch.js';
import {AiSessions,type AiProof} from '../../server/aiSessions.js';
import {publishAiTestPrincipals} from '../dev-139/s2/principalStateFixture.js';
import {AI_CONTRACT} from '../../server/aiContract.js';
import {createAiTransport} from '../../server/aiTransport.js';
import {createKernelHttpServer} from '../../server/http.js';
import {runActorTransaction} from '../../server/actorTransaction.js';
import {DomainWriteRepository,type DomainTaskCreate} from '../../server/domainWrite.js';
import {DomainReadRepository} from '../../server/domainRead.js';
import {resolveGoogleMappingInTransaction} from '../../server/principalMappings.js';
import {signLocalAiRequest} from '../../vendor/ai-app-v1/local-workload.mjs';

const config=loadRuntimeConfig();assert.equal(config.env,'disposable');
const database=new RuntimeDatabase(config);const admin=new pg.Client({connectionString:process.env.PROJED_QA_MEETING_ADMIN_URL});
const expected=config.profile.migrations.map(m=>({version:m.version,checksum:sha256(readFileSync(m.path))}));
const origin='http://127.0.0.1:12024';const checks:string[]=[];
let nativeResolutions=0;
async function admissionDiagnostic<T>(stage:string,run:()=>Promise<T>):Promise<T>{
 try{return await run();}catch(error){
  const safe=error as {code?:unknown;httpStatus?:unknown;cause?:{code?:unknown}};
  console.error(JSON.stringify({event:'isolated-ai-admission-failed',stage,code:safe.code,httpStatus:safe.httpStatus,causeCode:safe.cause?.code,frames:error instanceof Error?error.stack?.split('\n').slice(1,5):undefined}));throw error;
 }
}
class DiagnosticAiSessions extends AiSessions{
 override async prepareAdmission(){return admissionDiagnostic('prepare',()=>super.prepareAdmission());}
 override async establish(p:AiProof,a:{tokenHash:string;claimHash:string}){return admissionDiagnostic('establish',()=>super.establish(p,a));}
}

const sessions=new DiagnosticAiSessions(database,origin,async(client,proof)=>{
  nativeResolutions++;
  const who=proof.principal.identitySubject==='firebase-a'?'a':proof.principal.identitySubject==='firebase-b'?'b':null;
  if(!who||proof.principal.principalId!==`principal:${who}`)throw Error('Fixture mapping mismatch');
  const mapped=await resolveGoogleMappingInTransaction(client,{...proof.principal,googleSubject:`synthetic-google-${who}`,mappingRevision:'12'});
  if(mapped.status!=='active')throw Error('No fixture mapping');
  return {localUserId:mapped.localUserId,accountGuardRevision:mapped.accountGuardRevision,googleSubject:`synthetic-google-${who}`,principalKind:'employee'};
},async()=>null);
const key=generateKeyPairSync('ed25519');const privateKey=key.privateKey.export({type:'pkcs8',format:'pem'}).toString();
const publicKey=key.publicKey.export({type:'spki',format:'pem'}).toString();
const transport=createAiTransport({PORTAL_AI_ENVIRONMENT:'local',PROJED_AI_PLATFORM_ORIGIN:'http://127.0.0.1:12023',
  JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:privateKey,JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON:JSON.stringify({platform:publicKey})},origin);
const proof=(who='a',connectionId=randomUUID()):AiProof=>({contractVersion:AI_CONTRACT,appKey:'projed',environment:'local',connectionId,connectionGeneration:1,
  principal:{principalId:`principal:${who}`,employeeId:`employee-${who}`,identityIssuer:'https://securetoken.google.com/local-test',identitySubject:`firebase-${who}`},authEpoch:1,
  authentication:{authenticatedAt:new Date(Date.now()-60000).toISOString(),assuranceLevel:'aal1',context:'synthetic-pg'},expiresAt:new Date(Date.now()+3600000).toISOString()});
const exchanges=new Map<string,AiProof>();
type Exchange=(code:string)=>Promise<AiProof>;
let integratedExchange: Exchange | undefined;
const server=createKernelHttpServer(config,database,expected,{ai:{...transport,origin,sessions,exchange:async(code)=>{
  if(integratedExchange)return integratedExchange(code);
  const value=exchanges.get(code);exchanges.delete(code);if(!value)throw Error('Consumed');return value;
}}});
let address:{port:number};
async function call(path:string,body?:Record<string,unknown>,token?:string,signed=true) {
  const requestId=typeof body?.requestId==='string'?body.requestId:randomUUID();const payload=body?JSON.stringify({contractVersion:AI_CONTRACT,requestId,...body}):'';
  const method=body?'POST':'GET';const url=origin+'/api/ai/v1/'+path;
  const headers:Record<string,string>={'x-request-id':requestId,'content-type':'application/json'};
  if(signed)headers.authorization='JenfuLocal '+signLocalAiRequest({privateKey,subject:'platform',audience:origin,method,url,body:payload});
  if(token)headers['x-jenfu-ai-session']=token;
  const response=await fetch(`http://127.0.0.1:${address.port}/api/ai/v1/${path}`,{method,headers,body:body?payload:undefined});
  const parsed=await response.json() as {sessionToken:string;data:Array<{id:string}>;provenance:{sources:Array<{url:string}>};
    completeness:{nextCursor?:string};error:{code:string};state:string;result:unknown};
  return {status:response.status,body:parsed};
}
async function enroll(p=proof()) {
  const handoffCode=randomUUID();exchanges.set(handoffCode,p);
  const result=await call('sessions',{handoffCode});assert.equal(result.status,200,JSON.stringify(result.body));return result.body.sessionToken as string;
}
try {
  await admin.connect();
  await database.assertRuntimeBoundary(expected);assert.equal(await database.readiness(expected),true);
  await verifySnapshotBatch(admin);
  checks.push('snapshot-contract-batch-0-1-10-128-exact-and-ambiguous');
  await publishAiTestPrincipals(config);
  const fence=(await admin.query("SELECT pg_get_functiondef('projed_core.app_session_principal_fence_v1()'::regprocedure) AS body")).rows[0].body as string;
  assert.ok(fence.includes('jenfu.ai-app.v1')&&fence.includes('jenfu.local-host-handoff.v2'));
  const policy=(await admin.query("SELECT pg_get_expr(polqual,polrelid) AS using_clause,pg_get_expr(polwithcheck,polrelid) AS check_clause FROM pg_policy WHERE polname='remembered_session_renew_v1' AND polrelid='projed_core.app_sessions'::regclass")).rows[0];
  assert.ok(String(policy.using_clause).toLowerCase().includes('nullif'));assert.match(String(policy.check_clause),/\b4\b/);
  await admin.query('BEGIN');
  try{
    await admin.query(readFileSync('scripts/local-host/local-schema.sql','utf8'));
    await admin.query(readFileSync('scripts/local-host/session-policy-v1.sql','utf8'));
    await admin.query(readFileSync('scripts/local-host/session-policy-ai-v2.sql','utf8'));
    const constraint=(await admin.query("SELECT pg_get_constraintdef(oid) AS body FROM pg_constraint WHERE conrelid='projed_core.app_sessions'::regclass AND conname='local_host_session_source'")).rows[0].body as string;
    assert.ok(constraint.includes('jenfu.ai-app.v1')&&constraint.includes('jenfu.local-host-handoff.v2')&&constraint.includes('local-unbounded'));
  }finally{await admin.query('ROLLBACK');}
  checks.push('main-continuity-ai-fence-safe-renewal-and-local-schema-union');
  address=await server.listen();
  const firstProof=proof();const token=await enroll(firstProof);const second=await enroll(proof());const bob=await enroll(proof('b'));
  const actor=await sessions.resolve(token);const writer=new DomainWriteRepository();const reader=new DomainReadRepository();
  const a=actor.localUserId;const b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const owner=await sessions.resolve(bob);
  await runActorTransaction(database,config,owner,async port=>{
    for(const [id,extra] of [
      ['ai-own',{assigneeIds:[a]}],['ai-joint',{assigneeIds:[b,a]}],['ai-legacy',{assigneeId:a}],
      ['ai-collaborator',{assigneeIds:[b],collaboratorIds:[a]}],['ai-complete',{assigneeIds:[a],status:'completed'}],
      ['ai-archive',{assigneeIds:[a],isArchived:true}],['ai-delayed',{assigneeIds:[a],status:'delayed'}],
    ] as Array<[string,Partial<DomainTaskCreate>]>)await writer.createTask(port,'ws-b','board-shared',{id,parentId:null,title:id,status:'todo',order:10,...extra});
  });
  const ids:string[]=[];let cursor:string|undefined;
  do {
    const result=await call('invoke',{operation:'tasks.open.mine',input:{pageSize:1,...(cursor?{cursor}:{})}},token);
    assert.equal(result.status,200,JSON.stringify(result.body));ids.push(...result.body.data.map((row:{id:string})=>row.id));
    if(result.body.data.length)assert.ok(result.body.provenance.sources[0]?.url.includes('boardId='));
    cursor=result.body.completeness.nextCursor;
  }while(cursor);
  for(const id of ['ai-own','ai-joint','ai-legacy','ai-archive','ai-delayed'])assert.ok(ids.includes(id),id);
  for(const id of ['ai-collaborator','ai-complete'])assert.ok(!ids.includes(id),id);
  const human=await runActorTransaction(database,config,actor,p=>reader.listTasks(p,'ws-b','board-shared'),{readOnly:true});
  const expectedIds=human.filter(t=>t.assigneeIds.includes(a)&&t.status!=='completed').map(t=>t.id);
  assert.deepEqual(ids.filter(id=>id.startsWith('ai-')).sort(),expectedIds.filter(id=>id.startsWith('ai-')).sort());
  checks.push('first-question-native-id-coowner-legacy-collaborator-completed-archive-status-and-all-pages');
  const firstPage=await call('invoke',{operation:'tasks.open.mine',input:{pageSize:1}},token);
  const stolen=await call('invoke',{operation:'tasks.open.mine',input:{pageSize:1,cursor:firstPage.body.completeness.nextCursor}},bob);
  assert.equal(stolen.status,409);assert.equal(stolen.body.error.code,'cursor_stale');
  const forbidden=await call('invoke',{operation:'tasks.list',input:{workspaceId:'ws-b',boardId:'board-private'}},token);
  assert.equal(forbidden.status,404);assert.ok(!JSON.stringify(forbidden.body).includes('board-private'));
  assert.equal((await call('describe',undefined,token,false)).status,401);
  assert.equal((await call('describe',undefined,token)).status,200);
  checks.push('workload-before-data-cross-account-cursor-and-invisible-direct-id');
  await runActorTransaction(database,config,actor,p=>writer.createTask(p,'ws-a','board-a',{id:'ai-update',parentId:null,title:'initial',status:'todo',order:25}));
  const operationId=randomUUID();const input={workspaceId:'ws-a',boardId:'board-a',id:'ai-update',value:{title:'changed once'}};
  const changed=await call('invoke',{operation:'tasks.update',input,operationId},token);assert.equal(changed.status,200,JSON.stringify(changed.body));
  const replay=await call('invoke',{operation:'tasks.update',input,operationId},token);assert.equal(replay.status,200);assert.deepEqual(replay.body,changed.body);
  assert.equal((await call('invoke',{operation:'tasks.update',input:{...input,value:{title:'different'}},operationId},token)).status,409);
  const readback=await call('operations/readback',{operationId},token);assert.equal(readback.body.state,'committed');assert.deepEqual(readback.body.result,changed.body);
  assert.equal((await call('operations/readback',{operationId},bob)).body.state,'not_found');
  assert.equal((await call('invoke',{operation:'tasks.update',operationId:randomUUID(),input:{workspaceId:'ws-b',boardId:'board-shared',id:'ai-own',value:{title:'denied'}}},token)).status,403);
  checks.push('atomic-original-command-idempotent-replay-conflict-readback-and-principal-isolation');
  await runActorTransaction(database,config,actor,p=>writer.createTask(p,'ws-a','board-a',{id:'ai-second',parentId:null,title:'second',status:'todo',order:26}));
  const updates=['ai-update','ai-second'].map(id=>({id,data:{title:'batch-'+id}}));
  const batch={operation:'tasks.batch.update',operationId:randomUUID(),input:{workspaceId:'ws-a',boardId:'board-a',value:{updates}}};
  const applied=await call('invoke',batch,token);
  assert.equal(applied.status,200,JSON.stringify(applied.body));
  const confirmed=await call('operations/readback',{operationId:batch.operationId},token);
  assert.equal(confirmed.body.state,'committed');
  assert.deepEqual(confirmed.body.result,applied.body);
  assert.deepEqual((await call('invoke',batch,token)).body,applied.body);
  assert.equal((await call('invoke',{...batch,input:{...batch.input,value:{updates:updates.slice(1)}}},token)).status,409);
  const rows=await runActorTransaction(database,config,actor,p=>new DomainReadRepository().listTasks(p,'ws-a','board-a'));
  for(const update of updates)assert.equal(rows.find(row=>row.id===update.id)?.title,update.data.title);
  checks.push('two-task-batch-persistence-replay-conflict-and-readback');
  const platformRoot=process.env.DEV023_PLATFORM_QA_ROOT;
  if(platformRoot) {
    assert.ok(isAbsolute(platformRoot));
    const root=realpathSync(platformRoot);
    const git=(...args:string[])=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
    assert.equal(realpathSync(git('rev-parse','--show-toplevel')),root);
    assert.match(git('remote','get-url','origin'),/^(?:https:\/\/github\.com\/|git@github\.com:)jedchang0308-jenfu\/Jenfu-Platform(?:\.git)?$/);
    assert.equal(JSON.parse(readFileSync(join(root,'package.json'),'utf8')).name,'jenfu-management-system');
    const fixture=join(root,'scripts','dev023-projed-integration.ts');
    assert.equal(realpathSync(fixture),fixture);
    const {runIntegration}=await import(pathToFileURL(fixture).href);
    try {
      await runIntegration({call,proof:proof('a'),setExchange:(handler:Exchange)=>{integratedExchange=handler;}});
      assert.equal(typeof integratedExchange,'function');
      checks.push('platform-projed-signed-integration');
    } finally { integratedExchange=undefined; }
  }
  const before=nativeResolutions;await call('invoke',{operation:'tasks.open.mine',input:{}},token);assert.equal(nativeResolutions,before);
  const revoked=await call('connections/revoke',{connectionId:firstProof.connectionId,connectionGeneration:1});assert.equal(revoked.status,200,JSON.stringify(revoked.body));
  const receipt=await call('connections/revoke',{connectionId:firstProof.connectionId,connectionGeneration:1});assert.deepEqual(receipt.body,revoked.body);
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},token)).status,401);
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},second)).status,200);
  const late=await sessions.prepareAdmission();await assert.rejects(sessions.establish(firstProof,late));
  checks.push('zero-general-upstream-resolution-persistent-stable-revoke-receipt-late-admission-other-connection');
  const pending=await sessions.prepareAdmission();
  await admin.query('BEGIN');await admin.query('SET LOCAL ROLE projed_owner_disposable');
  await admin.query('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,0)',[actor.principalId,randomUUID()]);await admin.query('COMMIT');
  await assert.rejects(sessions.establish(proof(),pending));
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},second)).status,403);
  checks.push('central-app-principal-fence-includes-ai-only-sessions-and-pending-admissions');
  console.log(JSON.stringify({status:'PASS',checks}));
}catch(error){console.error(error);throw error;}
finally{try{await server.shutdown();}finally{await admin.end();}}
