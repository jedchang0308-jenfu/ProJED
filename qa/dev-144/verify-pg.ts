import {AiError} from '../../server/aiContract.js';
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
import {publishAiTestPrincipals,publishSyntheticPrincipalState} from '../dev-139/s2/principalStateFixture.js';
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
let externalFixture=false;
let jointPrincipal:string|undefined;
async function admissionDiagnostic<T>(stage:string,run:()=>Promise<T>):Promise<T>{
 try{return await run();}catch(error){
  const safe=error as {code?:unknown;httpStatus?:unknown;cause?:{code?:unknown}};
  console.error(JSON.stringify({event:'isolated-ai-admission-failed',stage,code:safe.code,httpStatus:safe.httpStatus,causeCode:safe.cause?.code,frames:error instanceof Error?error.stack?.split('\n').slice(1,5):undefined}));throw error;
 }
}
class DiagnosticAiSessions extends AiSessions{
  beforeReceipt?: ()=>Promise<void>;
  override async revoke(connectionId:string,generation:number){
    const receipt=await super.revoke(connectionId,generation);
    const hook=this.beforeReceipt;
    this.beforeReceipt=undefined;
    if(hook)await hook();
    return receipt;
  }
  afterLookup?: (token:unknown)=>Promise<void>;
  override async resolve(token:unknown){
    const actor=await super.resolve(token);
    const hook=this.afterLookup;
    this.afterLookup=undefined;
    if(hook)await hook(token);
    return actor;
  }
 override async prepareAdmission(){return admissionDiagnostic('prepare',()=>super.prepareAdmission());}
 override async establish(p:AiProof,a:{tokenHash:string;claimHash:string}){return admissionDiagnostic('establish',()=>super.establish(p,a));}
}

const sessions=new DiagnosticAiSessions(database,origin,async(client,proof)=>{
  nativeResolutions++;
  const who=proof.principal.identitySubject==='firebase-a'?'a':proof.principal.identitySubject==='firebase-b'?'b':null;
  if(!who||proof.principal.principalId!==(who==='a' && jointPrincipal?jointPrincipal:`principal:${who}`))throw Error('Fixture mapping mismatch');
  const personal=externalFixture && who==='a';
  assert.equal(proof.principal.employeeId,personal?null:`employee-${who}`);
  const mapped=await resolveGoogleMappingInTransaction(client,{...proof.principal,googleSubject:`synthetic-google-${who}`,mappingRevision:'12'});
  if(mapped.status!=='active')throw Error('No fixture mapping');
  return {localUserId:mapped.localUserId,accountGuardRevision:mapped.accountGuardRevision,googleSubject:`synthetic-google-${who}`,principalKind:personal?'personal':'employee'};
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
const checkedRemoval=process.env.DEV023_CHECKED_REMOVAL==='1';
if(checkedRemoval){
  assert.equal(process.env.DEV023_JOINT_INVITE,'1');
  assert.ok(process.env.DEV023_PLATFORM_QA_ROOT && process.env.DEV023_REVERSE_WITHDRAWAL!=='1');
}
let jointServices:ReturnType<typeof import('../../server/externalBoardInvites.js').createExternalInvitationServices>|undefined;
const server=createKernelHttpServer(config,database,expected,{
  ...(checkedRemoval?{publishExternalInvitation:async item=>{
    if(!jointServices)throw Error('No joint publisher');
    await jointServices.publishExternalInvitation(item);
  },
  readExternalInvitationPublication:async item=>jointServices?jointServices.readExternalInvitationPublication(item):'unknown'}:{}),
  ai:{...transport,origin,sessions,exchange:async(code)=>{
  if(integratedExchange)return integratedExchange(code);
  const value=exchanges.get(code);exchanges.delete(code);if(!value)throw Error('Consumed');return value;
}}});
let address:{port:number};
async function call(path:string,body?:Record<string,unknown>,token?:string,signed=true,dropBody=false) {
  const requestId=typeof body?.requestId==='string'?body.requestId:randomUUID();const payload=body?JSON.stringify({contractVersion:AI_CONTRACT,requestId,...body}):'';
  const method=body?'POST':'GET';const url=origin+'/api/ai/v1/'+path;
  const headers:Record<string,string>={'x-request-id':requestId,'content-type':'application/json'};
  if(signed)headers.authorization='JenfuLocal '+signLocalAiRequest({privateKey,subject:'platform',audience:origin,method,url,body:payload});
  if(token)headers['x-jenfu-ai-session']=token;
  const response=await fetch(`http://127.0.0.1:${address.port}/api/ai/v1/${path}`,{method,headers,body:body?payload:undefined});
  if(dropBody){assert.equal(response.status,200);await response.body?.cancel();throw Error('synthetic response lost');}
  const parsed=await response.json() as {descriptorVersion:string;checkedInvoke:boolean;sessionToken:string;data:Array<{id:string}>;provenance:{sources:Array<{url:string}>};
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
  // Count only application reads inside the same native RLS boundary as the first question.
  const measureMine=async (who:typeof actor,expected:number)=>{
    const {tasksOpenMine}=await import('../../server/aiBusiness.js');
    const reads:Array<{sql:string;args:readonly unknown[]}>=[];
    const rows=await runActorTransaction(database,config,who,port=>tasksOpenMine({
      ...port,query:(sql,args=[])=>{
        reads.push({sql,args});
        return port.query(sql,args);
      }
    },who),{readOnly:true});
    assert.equal(rows.filter(t=>t.id.startsWith('scope-bench-')).length,expected);
    const boardReads=reads.filter(r=>r.sql.includes('JOIN projed_core.projects project')&&r.sql.includes('projed_core.wbs_items item'));
    assert.equal(boardReads.length,1);
    assert.equal(reads.filter(r=>r.sql.includes('FROM projed_core.wbs_item_tags assignment')).length,1);
    // Explain the exact read separately, without increasing the measured transaction's budget.
    assert.ok(boardReads[0]);
    const {sql,args}=boardReads[0];
    assert.match(sql,/^\s*SELECT\b/i);
    const plan=await runActorTransaction(database,config,who,async port=>{
      const result=await port.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,args);
      assert.ok(result.rows[0]);
      return result.rows[0]['QUERY PLAN'][0];
    },{readOnly:true});
    type Node={'Index Name'?:string;Plans?:Node[]};
    const indexes=(n:Node):string[]=>[...(n['Index Name']?[n['Index Name']]:[]),...(n.Plans??[]).flatMap(indexes)];
    console.log('DEV023_BOARD_PLAN',JSON.stringify({extraBoards:expected,reads:reads.length,
      visible:plan.Plan['Actual Rows'],executionMs:plan['Execution Time'],hits:plan.Plan['Shared Hit Blocks'],
      indexes:[...new Set(indexes(plan.Plan))]}));
    return {rows,reads:reads.length,visible:plan.Plan['Actual Rows'] as number};
  };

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
  const descriptor=await call('describe',undefined,token);
  assert.equal(descriptor.status,200);assert.equal(descriptor.body.checkedInvoke,true);
  const expectedDescriptorVersion=descriptor.body.descriptorVersion;
  const checkedRead={operation:'tasks.open.mine',input:{pageSize:1},expectedKind:'query',expectedDescriptorVersion};
  assert.equal((await call('invoke-checked',checkedRead,token)).status,200);
  assert.equal((await call('invoke-checked',checkedRead,token,false)).status,401);
  checks.push('workload-before-data-cross-account-cursor-and-invisible-direct-id');
  await runActorTransaction(database,config,actor,p=>writer.createTask(p,'ws-a','board-a',{id:'ai-update',parentId:null,title:'initial',status:'todo',order:25}));
  const operationId=randomUUID();const input={workspaceId:'ws-a',boardId:'board-a',id:'ai-update',value:{title:'changed once'}};
  const checkedWrite={operation:'tasks.update',input,operationId,expectedDescriptorVersion,expectedKind:'command'};
  for(const change of [{expectedDescriptorVersion:'obsolete'},{expectedKind:'query'},{expectedKind:undefined}]){
    const refused=await call('invoke-checked',{...checkedWrite,...change},token);
    assert.equal(refused.status,409);assert.equal(refused.body.error.code,'descriptor_changed');
  }
  assert.equal((await call('operations/readback',{operationId},token)).body.state,'not_found');
  assert.equal((await admin.query('SELECT 1 FROM projed_core.ai_effect_receipts WHERE operation_id=$1',[operationId])).rowCount,0);
  assert.equal((await runActorTransaction(database,config,actor,p=>reader.listTasks(p,'ws-a','board-a'))).find(t=>t.id==='ai-update')?.title,'initial');
  const noWrite={...checkedWrite,input:{workspaceId:'ws-b',boardId:'board-shared',id:'ai-own',value:{title:'denied'}}};
  assert.equal((await call('invoke-checked',noWrite,token)).status,403);
  assert.equal((await call('operations/readback',{operationId},token)).body.state,'not_found');
  const changed=await call('invoke-checked',checkedWrite,token);assert.equal(changed.status,200,JSON.stringify(changed.body));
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
  // A7: use the real HTTP session lookup and a separate signed revocation.
  // Control ordering explicitly instead of depending on scheduling or sleeps.
  {
    const title=async()=> (await runActorTransaction(database,config,actor,
      p=>reader.listTasks(p,'ws-a','board-a'),{readOnly:true})).find(row=>row.id==='ai-update')?.title;
    const effects=async(id:string)=>(await admin.query(
      'SELECT 1 FROM projed_core.ai_operations WHERE operation_id=$1',[id])).rowCount;
    const makeWrite=(title:string)=>({...checkedWrite,operationId:randomUUID(),input:{...input,value:{title}}});
    const before=await title();
    const interrupted=proof(),old=await enroll(interrupted),blocked=makeWrite('must not commit');
    const revoke=(p:AiProof)=>call('connections/revoke',{connectionId:p.connectionId,connectionGeneration:p.connectionGeneration});
    let receiptStatus=0;
    sessions.afterLookup=async value=>{
      assert.ok(value===old,'unexpected synthetic session');
      receiptStatus=(await revoke(interrupted)).status;
    };
    const denied=await call('invoke-checked',blocked,old);
    assert.equal(receiptStatus,200);
    assert.ok([401,403].includes(denied.status),'expected denial after lookup, got '+denied.status);
    assert.equal(denied.body.data,undefined);
    assert.equal(await effects(blocked.operationId),0);
    assert.equal(await title(),before);
    assert.equal((await call('operations/readback',{operationId:blocked.operationId},second)).body.state,'not_found');
    checks.push('revoke-after-lookup-before-command-no-mutation-or-receipt');

    const submitted=proof(),originToken=await enroll(submitted),write=makeWrite('committed before disconnect');
    // Drop the response body at the client. Never dispatch the command again.
    await assert.rejects(call('invoke-checked',write,originToken,true,true),/synthetic response lost/);
    const lookup={operationId:write.operationId};
    // The transaction is durable, but the caller has not received its acknowledgement yet.
    let duringReceipt=false;
    sessions.beforeReceipt=async()=>{
      const stale=await call('operations/readback',lookup,originToken);
      assert.equal(stale.status,401);
      assert.equal(stale.body.result,undefined);
      const deniedRead=await call('invoke-checked',checkedRead,originToken);
      assert.equal(deniedRead.status,401);
      assert.equal(deniedRead.body.data,undefined);
      assert.equal((await call('invoke-checked',checkedRead,second)).status,200);
      duringReceipt=true;
    };
    const ack=await revoke(submitted);
    assert.equal(ack.status,200);
    assert.ok(duringReceipt);
    assert.deepEqual((await revoke(submitted)).body,ack.body);
    checks.push('revocation-effective-before-ack-other-session-still-readable-stable-receipt');
    assert.equal((await call('operations/readback',lookup,bob)).body.state,'not_found');
    const recovered=await call('operations/readback',lookup,second);
    assert.equal(recovered.status,200);
    assert.equal(recovered.body.state,'committed');
    assert.equal(await title(),write.input.value.title);
    assert.equal(await effects(write.operationId),1);
    checks.push('committed-response-lost-revoke-same-person-independent-session-readback-once');
  }
  const before=nativeResolutions;await call('invoke',{operation:'tasks.open.mine',input:{}},token);assert.equal(nativeResolutions,before);
  const revoked=await call('connections/revoke',{connectionId:firstProof.connectionId,connectionGeneration:1});assert.equal(revoked.status,200,JSON.stringify(revoked.body));
  const receipt=await call('connections/revoke',{connectionId:firstProof.connectionId,connectionGeneration:1});assert.deepEqual(receipt.body,revoked.body);
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},token)).status,401);
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},second)).status,200);
  assert.equal((await call('invoke-checked',checkedWrite,token)).status,401);
  const late=await sessions.prepareAdmission();await assert.rejects(sessions.establish(firstProof,late));
  checks.push('zero-general-upstream-resolution-persistent-stable-revoke-receipt-late-admission-other-connection');
  const platformRoot=process.env.DEV023_PLATFORM_QA_ROOT;
  if(process.env.DEV026_BOARD_EXPIRY==='1')assert.ok(platformRoot,'Platform integration is required for early expiry');
  if(process.env.DEV026_VIEWER_CLEANUP==='1')assert.ok(platformRoot,'Platform integration is required for viewer cleanup');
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
    // Use the browser login store independently from the delegated AI sessions.
    // Only the upstream identity and login intent are synthetic.
    const nativeReader=async (identity:AiProof)=>{
      const {PostgresAppSessionStore}=await import('../../server/postgresAppSessionStore.js');
      const store=new PostgresAppSessionStore(database);
      const hash=()=>sha256(Buffer.from(randomUUID()));
      const tokenHash=hash(),stateHash=hash(),claimHash=hash(),entry='main';
      await store.begin({entry,tokenHash,stateHash,publicOrigin:'https://projed.example.invalid',returnPath:'/',
        codeVerifier:hash(),status:'pending',expiresAtMs:Date.now()+300000,oldSessionHash:null,
        completedSessionHash:null,claimHash:null,rememberDevice:false});
      await store.claim(tokenHash,stateHash,claimHash,Date.now());
      const now=Date.now();
      const established=await store.complete({entry,tokenHash,stateHash,claimHash,sessionTokenHash:hash(),contextId:randomUUID(),
        nowMs:now,identity:{...identity.principal,principalKind:identity.principal.employeeId===null?'personal':'employee',
          googleSubject:'synthetic-google-a',mappingRevision:'12',authEpoch:identity.authEpoch,
          authenticatedAtMs:Date.parse(identity.authentication.authenticatedAt),revokedBeforeMs:null,
          issuedAtMs:now-1000,expiresAtMs:now+60000,currentStateExpiresAtMs:now+10000,sourceSessionExpiresAtMs:now+3600000,
          contractVersion:'jenfu.sso-handoff.v4',issuer:'https://platform.example.test/api/sso',audience:'projed',manifestSha256:'a'.repeat(64)}});
      const actor=async ()=>{
        const current=await store.readSession(established.tokenHash);
        assert(current && current.revokedAtMs===null);
        assert.equal(current.identity.principalId,identity.principal.principalId);
        assert.equal(current.identity.employeeId,identity.principal.employeeId);
        const native={...current.identity,entry:current.entry,contextId:current.contextId,sessionTokenHash:current.tokenHash,
          accountGuardRevision:current.accountGuardRevision,localUserId:current.localUserId,expiresAtMs:current.expiresAtMs};
        return native;
      };
      const read=async (workspaceId?:string,boardId?:string)=>{
        return runActorTransaction(database,config,await actor(),async port=>{
          if(workspaceId && boardId)return reader.listTasks(port,workspaceId,boardId);
          const workspaces=await reader.listWorkspaces(port);
          return workspaces.flatMap(w=>w.boards.map(board=>({...board,workspaceId:w.id})));
        },{readOnly:true});
      };
      return Object.assign(read,{actor,session:()=>store.readSession(established.tokenHash),hash:established.tokenHash});
    };

    const integrate=async (identity:AiProof,approvedPrincipalId?:string)=>{
      try {
        const nativeRead=await nativeReader(identity);
        const parity:string[]=[];
        const compareOpenTasks=async (client:string,actual:unknown[])=>{
          const {getTaskAssigneeIds}=await import('../../src/utils/taskAssignments.js');
          const {normalizeManualTaskStatus}=await import('../../src/utils/taskStatus.js');
          const actor=await nativeRead.actor();
          const expected=await runActorTransaction(database,config,actor,async port=>{
            const tasks=[];
            for(const ws of await reader.listWorkspaces(port)){
              for(const board of ws.boards)tasks.push(...await reader.listTasks(port,ws.id,board.id));
            }
            return tasks.filter(task=>getTaskAssigneeIds(task).includes(actor.localUserId)
              && normalizeManualTaskStatus(task.status)!=='completed');
          },{readOnly:true});
          const rows=actual.map(row=>{
            const {normalizedStatus,overdue,...native}=row as Record<string,unknown>;
            assert.notEqual(normalizedStatus,'completed');
            assert.equal(typeof overdue,'boolean');
            return native;
          });
          const ordered=(rows:unknown[])=>rows.slice().sort((a,b)=>String((a as {id:string}).id).localeCompare(String((b as {id:string}).id)));
          assert.deepEqual(ordered(rows),ordered(JSON.parse(JSON.stringify(expected))));
          parity.push(client);
        };
        const expired=new Set<string>();
        const expireBoardSession=process.env.DEV026_BOARD_EXPIRY==='1'?async (connection:string)=>{
          assert.ok(!expired.has(connection));
          assert.equal(sessions.afterLookup,undefined);
          // Inject a one-shot native expiry after lookup, never edit a live session row.
          sessions.afterLookup=async token=>{
            assert.ok(typeof token==='string');
            const match=await admin.query('SELECT 1 FROM projed_core.ai_sessions WHERE token_hash=$1 AND connection_id=$2 AND principal_id=$3',
              [sha256(Buffer.from(token)),connection,identity.principal.principalId]);
            assert.equal(match.rowCount,1);
            expired.add(connection);
            throw new AiError('session_expired',401);
          };
        }:undefined;
        const compared=await runIntegration({call,proof:identity,approvedPrincipalId,nativeRead,compareOpenTasks,expireBoardSession,setExchange:(handler:Exchange)=>{integratedExchange=handler;}});
        assert.equal(typeof integratedExchange,'function');
        const employee=identity.principal.employeeId!==null;
        const clients=['codex','antigravity','muse'];
        const windows=employee?['finite','persistent']:['finite'];
        assert.deepEqual(compared,windows.flatMap(window=>clients.map(tool=>tool+'-'+window)));
        if(expireBoardSession){
          assert.equal(expired.size,compared.length);
          checks.push(...compared.map((name:string)=>(approvedPrincipalId?'approved-':'')+'early-board-session-expiry-'+(employee?'employee-':'external-')+name));
        }
        if(process.env.DEV023_JOINT_DUTIES==='1'){
          assert.deepEqual(parity,employee?compared:[]);
          checks.push(...parity.map(name=>'joint-current-duties-open-tasks-native-'+name));
        }
        checks.push(...compared.map((name:string)=>(approvedPrincipalId?'approved-':'')+'native-board-task-parity-'+(employee?'employee-':'external-')+name));
      } finally { integratedExchange=undefined; }
    };
    await integrate(proof('a'));
    checks.push('platform-projed-signed-integration');
    if(process.env.DEV026_VIEWER_CLEANUP==='1'){
      assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
      const {CollaborationWriteRepository}=await import('../../server/collaborationWrite.js');
      const manage=new CollaborationWriteRepository();
      const adminActor=async()=>sessions.resolve(await enroll(proof('b')));
      const boardIds=async()=> (await (await nativeReader(proof('a')))()).map(row=>row.id).sort();
      const baseline=await boardIds();
      assert.ok(baseline.includes('board-a'));
      const title='DEV026-'+randomUUID().replaceAll('-','').slice(0,16);
      const ws=await runActorTransaction(database,config,await adminActor(),p=>manage.createWorkspace(p,{title}));
      const board=await runActorTransaction(database,config,await adminActor(),p=>manage.createBoard(p,ws.id,{title}));
      const sibling=await runActorTransaction(database,config,await adminActor(),p=>manage.createBoard(p,ws.id,{title:'private-'+randomUUID()}));
      const key=[ws.id,board.id] as const;
      const creator=await adminActor();
      await runActorTransaction(database,config,creator,p=>writer.createTask(p,...key,
        {id:'viewer-proof',parentId:null,title:'isolated viewer proof',status:'todo',order:1}));
      await runActorTransaction(database,config,creator,p=>writer.createTask(p,ws.id,sibling.id,
        {id:'sibling-proof',parentId:null,title:'private sibling proof',status:'todo',order:1}));
      const invite=await runActorTransaction(database,config,creator,p=>manage.createInvite(p,...key,{
        email:'a@example.invalid',external:false,defaultRole:'viewer',tokenHash:sha256(Buffer.from(randomUUID())),expiresAt:Date.now()+600000}));
      const recipient=await (await nativeReader(proof('a'))).actor();
      const accepted=await runActorTransaction(database,config,recipient,p=>manage.acceptInvite(p,undefined,recipient,invite.id));
      assert.equal(accepted.defaultRole,'viewer');
      const native=await nativeReader(proof('a'));
      const rows=await native(...key);
      assert.deepEqual(rows.map(row=>row.id),['viewer-proof']);
      const ai=await enroll(proof('a'));
      const tasks={operation:'tasks.list',input:{workspaceId:ws.id,boardId:board.id}};
      const result=await call('invoke',tasks,ai);
      assert.equal(result.status,200);
      assert.deepEqual(result.body.data,JSON.parse(JSON.stringify(rows)));
      const viewer=await native.actor();
      const allowed=[...baseline,board.id].sort();
      assert.deepEqual((await native()).map(row=>row.id).sort(),allowed);
      const listed=await call('invoke',{operation:'boards.list',input:{}},ai);
      assert.equal(listed.status,200);
      assert.deepEqual(listed.body.data.map(row=>row.id).sort(),allowed);
      assert.ok(!JSON.stringify(listed.body).includes(sibling.title));
      await assert.rejects(native(ws.id,sibling.id),{httpStatus:404});
      const invisible=await call('invoke',{operation:'tasks.list',input:{workspaceId:ws.id,boardId:sibling.id}},ai);
      assert.equal(invisible.status,404);
      assert.equal(invisible.body.data,undefined);
      for(const marker of [sibling.id,sibling.title,'sibling-proof'])assert.ok(!JSON.stringify(invisible.body).includes(marker));
      checks.push('viewer-native-ai-hide-other-board-in-same-workspace');

      const value={title:'viewer update must be denied'};
      await assert.rejects(runActorTransaction(database,config,viewer,p=>writer.updateTask(p,...key,'viewer-proof',value)),{httpStatus:403});
      await assert.rejects(runActorTransaction(database,config,viewer,p=>manage.createBoard(p,ws.id,{title:'denied'})),{httpStatus:403});
      for(const [operation,input] of [
        ['tasks.update',{...tasks.input,id:'viewer-proof',value}],
        ['boards.create',{workspaceId:ws.id,value:{title:'denied'}}],
      ] as const){
        const operationId=randomUUID();
        const refused=await call('invoke',{operation,input,operationId},ai);
        assert.equal(refused.status,403,operation+' '+refused.status);
        assert.equal(refused.body.data,undefined);
        assert.equal((await call('operations/readback',{operationId},ai)).body.state,'not_found');
      }
      assert.deepEqual(await native(...key),rows);
      assert.equal((await admin.query('SELECT 1 FROM projed_core.projects WHERE tenant_id=$1',[ws.id])).rowCount,2);
      checks.push('viewer-native-ai-deny-task-write-and-board-create-no-effect');
      await runActorTransaction(database,config,creator,p=>manage.removeBoardMember(p,...key,a));
      const fresh=await nativeReader(proof('a'));
      const stale=await native.session();
      assert.ok(stale===null || stale.revokedAtMs!==null);
      const expired=await call('invoke',tasks,ai);
      assert.equal(expired.status,401);
      assert.equal(JSON.stringify(expired.body).includes('viewer-proof'),false);
      const stillMember=await runActorTransaction(database,config,creator,p=>reader.listWorkspaceMembers(p,ws.id));
      assert.ok(stillMember.some(row=>row.userId===a && row.status==='active'));
      assert.equal((await fresh()).some(row=>row.id===board.id),false);
      const memberOnly=await enroll(proof('a'));
      const denied=await call('invoke',tasks,memberOnly);
      assert.ok([403,404].includes(denied.status),'expected native permission denial: '+denied.status);
      assert.equal(JSON.stringify(denied.body).includes('viewer-proof'),false);
      console.log('DEV026_VIEWER_REMOVED',expired.status,denied.status);
      const snapshot=async(hash:string)=>{
        const row=(await admin.query(`SELECT revoked_at_ms IS NOT NULL AS revoked,
          (effective->'visibleWorkspaces') ? $2::text AS visible,
          (effective->'workspaces') ? $2::text AS scoped,
          (effective->'boards') ? $3::text AS board
          FROM (SELECT revoked_at_ms,projed_core.session_effective_permissions_v1(permission_snapshot,created_resource_permissions) AS effective
            FROM projed_core.app_sessions WHERE token_hash=$1) s`,[hash,ws.id,board.id])).rows[0];
        assert.ok(row);
        return row;
      };
      const aiHash=(await sessions.resolve(memberOnly)).sessionTokenHash!;
      const priorNative=await snapshot(fresh.hash),priorAi=await snapshot(aiHash);
      const noAccess={revoked:false,visible:false,scoped:false,board:false};
      assert.deepEqual(priorNative,noAccess);
      assert.deepEqual(priorAi,noAccess);
      const assertBaseline=async()=>{
        assert.deepEqual((await fresh()).map(row=>row.id).sort(),baseline);
        const spaces=await runActorTransaction(database,config,await fresh.actor(),p=>reader.listWorkspaces(p),{readOnly:true});
        assert.ok(!spaces.some(space=>space.id===ws.id));
        const formerMember=await call('invoke',{operation:'boards.list',input:{}},memberOnly);
        assert.equal(formerMember.status,200);
        assert.deepEqual(formerMember.body.data.map(row=>row.id).sort(),baseline);
        assert.ok(!JSON.stringify(formerMember.body).includes(ws.id));
      };
      // An active roster row is not a scoped session grant. Unrelated boards must remain usable.
      await assertBaseline();
      await runActorTransaction(database,config,creator,p=>manage.deleteWorkspace(p,ws.id));
      assert.deepEqual(await snapshot(fresh.hash),noAccess);
      assert.deepEqual(await snapshot(aiHash),noAccess);
      await assertBaseline();
      assert.equal((await admin.query('SELECT 1 FROM projed_core.tenants WHERE id=$1',[ws.id])).rowCount,0);
      checks.push('viewer-no-residual-scope-after-board-removal-preserves-unrelated-sessions');
      for(const table of ['tenant_members','project_members','actor_scope_access','board_invites','projects','wbs_items']){
        const remaining=await admin.query('SELECT 1 FROM projed_core.'+table+' WHERE tenant_id=$1',[ws.id]);
        assert.equal(remaining.rowCount,0,table);
      }
      assert.deepEqual(await boardIds(),baseline);
      const restored=await call('invoke',{operation:'boards.list',input:{}},await enroll(proof('a')));
      assert.equal(restored.status,200);
      assert.deepEqual(restored.body.data.map((row:{id:string})=>row.id).sort(),baseline);
      checks.push('dev026-native-isolated-viewer-accept-ai-parity-deny-workspace-cleanup');
    }
    // Reuse the same local actor and board. Only the employment and invitation facts change.
    const invite=randomUUID();
    await admin.query(`
      UPDATE orgmaster_contract.synthetic_employment SET employee_id=NULL WHERE principal_id='principal:a';
      UPDATE platform_contract.synthetic_projed_states SET proof=proof || '{"principalKind":"personal","employeeId":null}'::jsonb
       WHERE principal_id='principal:a';
      CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
      RETURNS TABLE(contract_version text,invitation_id text,principal_id text,google_subject text,board_id text,role text,status text)
      LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
       SELECT 'orgmaster.projed-external-qualification.v1',$1,$2,'synthetic-google-a',
         '22222222-2222-4222-8222-222222222222','member','ACTIVE'
       WHERE $1='${invite}' AND $2='principal:a' $$;
      REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) TO projed_runtime_disposable;`);
    await admin.query(`INSERT INTO projed_core.board_invites(id,tenant_id,project_id,legacy_workspace_id,legacy_board_id,email,token_hash,default_role,status,invited_by,expires_at,accepted_at,
      external_inviter_principal_id,external_recipient_principal_id,external_recipient_user_id)
      VALUES($1,'12222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','ws-b','board-shared','ai@example.invalid',$2,'member','accepted',$3,clock_timestamp()-interval '1 day',clock_timestamp()-interval '2 days',
      'principal:b','principal:a',$4)`,[invite,sha256(Buffer.from(invite)),b,a]);
    externalFixture=true;
    try {
      const personal=():AiProof=>{const p=proof('a');p.principal.employeeId=null;return p;};
      await integrate(personal());
      const list={operation:'tasks.list',input:{workspaceId:'ws-b',boardId:'board-shared'}};
      const shared=await call('invoke',list,await enroll(personal()));
      assert.equal(shared.status,200);
      assert.ok(shared.body.data.some(task=>task.id==='ai-own'));
      await admin.query('UPDATE projed_core.board_invites SET external_access_revoked_at=clock_timestamp() WHERE id=$1',[invite]);
      assert.equal((await call('invoke',list,await enroll(personal()))).status,404);
      const afterWithdrawal=await nativeReader(personal());
      const nativeBoards=await afterWithdrawal() as Array<{workspaceId:string;id:string}>;
      assert.deepEqual(nativeBoards.map(board=>[board.workspaceId,board.id]),[['ws-a','board-a']]);
      const aiBoards=await call('invoke',{operation:'boards.list',input:{}},await enroll(personal()));
      assert.equal(aiBoards.status,200);
      assert.deepEqual(aiBoards.body.data,JSON.parse(JSON.stringify(nativeBoards)));
      checks.push('native-external-withdrawal-fresh-sessions-retain-only-own-board');

      // Reset the isolated fixture to its accepted baseline for a separate removal case.
      await admin.query('UPDATE projed_core.board_invites SET external_access_revoked_at=NULL WHERE id=$1',[invite]);
      const oldNative=await nativeReader(personal());
      const oldAi=await enroll(personal());
      const beforeRemoval=await call('invoke',list,oldAi);
      assert.equal(beforeRemoval.status,200);
      assert.deepEqual(beforeRemoval.body.data,JSON.parse(JSON.stringify(await oldNative('ws-b','board-shared'))));
      assert.ok(beforeRemoval.body.data.some(task=>task.id==='ai-own'));
      const {CollaborationWriteRepository}=await import('../../server/collaborationWrite.js');
      const removed=await runActorTransaction(database,config,owner,port=>
        new CollaborationWriteRepository().removeBoardMember(port,'ws-b','board-shared',a));
      assert.deepEqual(removed,[invite]);
      const revokedSession=await admin.query('SELECT revoked_at_ms FROM projed_core.app_sessions WHERE token_hash=$1',[oldNative.hash]);
      assert.ok(Number(revokedSession.rows[0].revoked_at_ms)>0);
      const stale=await oldNative.session();
      assert.ok(stale===null || stale.revokedAtMs!==null);
      const denied=await call('invoke',list,oldAi);
      assert.equal(denied.status,401);
      assert.equal(JSON.stringify(denied.body).includes('ai-own'),false);
      const freshAi=await enroll(personal());
      assert.equal((await call('invoke',list,freshAi)).status,404);
      const freshBoards=await call('invoke',{operation:'boards.list',input:{}},freshAi);
      assert.equal(freshBoards.status,200);
      assert.deepEqual(freshBoards.body.data,JSON.parse(JSON.stringify(nativeBoards)));
      const freshNative=await nativeReader(personal());
      assert.deepEqual(await freshNative(),nativeBoards);
      await assert.rejects(freshNative('ws-b','board-shared'),{code:'RESOURCE_NOT_FOUND'});
      checks.push('native-member-removal-revokes-old-native-and-ai-fresh-retain-owned');
      // Re-invite through the native repository after the owner removed the old membership.
      // Only OrgMaster's returned qualification is simulated.
      const collaboration=new CollaborationWriteRepository();
      const deadline=Date.now()+3600000;
      const pending=await runActorTransaction(database,config,owner,port=>
        collaboration.createInvite(port,'ws-b','board-shared',{email:'a@example.invalid',external:true,
          defaultRole:'member',tokenHash:sha256(Buffer.from(randomUUID())),expiresAt:deadline}));
      await admin.query(`
        DROP FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text);
        CREATE TABLE orgmaster_contract.fixture_reinvite(id uuid, deadline timestamptz, state text, subject text);
        CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
        RETURNS TABLE(contract_version text,invitation_id text,principal_id text,google_subject text,
          board_id text,role text,status text,request_id uuid,expires_at timestamptz)
        LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
          SELECT 'orgmaster.projed-external-qualification.v1',$1,$2,subject,
            '22222222-2222-4222-8222-222222222222','member',state,id,deadline
          FROM orgmaster_contract.fixture_reinvite WHERE id::text=$1 AND $2='principal:a' $$;
        REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) TO projed_runtime_disposable;`);
      await admin.query("INSERT INTO orgmaster_contract.fixture_reinvite VALUES($1,$2,'PENDING','synthetic-google-a')",
        [pending.id,new Date(deadline)]);
      const recipient=await freshNative.actor();
      const inbox=()=>runActorTransaction(database,config,recipient,port=>collaboration.inbox(port,recipient),{readOnly:true});
      assert.ok((await inbox()).some(item=>item.id===pending.id && item.external && item.approval==='PENDING'));
      const accept=()=>runActorTransaction(database,config,recipient,port=>
        collaboration.acceptInvite(port,undefined,recipient,pending.id));
      await assert.rejects(accept(),{code:'EXTERNAL_APPROVAL_PENDING'});
      await admin.query("UPDATE orgmaster_contract.fixture_reinvite SET state='ACTIVE',subject='wrong-google'");
      assert.equal((await inbox()).find(item=>item.id===pending.id)?.approval,undefined);
      await assert.rejects(accept(),{code:'ACCESS_DENIED'});
      await admin.query("UPDATE orgmaster_contract.fixture_reinvite SET subject='synthetic-google-a'");
      assert.equal((await inbox()).find(item=>item.id===pending.id)?.approval,'ACTIVE');
      assert.equal((await call('invoke',list,await enroll(personal()))).status,404);
      const joined=await accept();
      assert.equal(joined.id,pending.id);
      assert.equal(joined.status,'accepted');
      assert.equal((await inbox()).some(item=>item.id===pending.id),false);
      assert.equal((await call('invoke',list,oldAi)).status,401);
      const joinedNative=await nativeReader(personal());
      const joinedAi=await call('invoke',list,await enroll(personal()));
      assert.equal(joinedAi.status,200);
      assert.ok(joinedAi.body.data.some(task=>task.id==='ai-own'));
      assert.deepEqual(joinedAi.body.data,JSON.parse(JSON.stringify(await joinedNative('ws-b','board-shared'))));
      assert.deepEqual(await runActorTransaction(database,config,owner,port=>
        collaboration.removeBoardMember(port,'ws-b','board-shared',a)),[pending.id]);
      await admin.query('DELETE FROM projed_core.board_invites WHERE id=$1',[pending.id]);
      await admin.query('DROP TABLE orgmaster_contract.fixture_reinvite');
      checks.push('native-reinvite-inbox-pending-wrong-subject-approved-accept-relogin-parity-no-old-revival');
      if(process.env.DEV023_JOINT_INVITE==='1'){
        const org=realpathSync(process.env.DEV023_ORGMASTER_QA_ROOT!);
        assert.match(execFileSync('git',['-C',org,'remote','get-url','origin'],{encoding:'utf8'}).trim(),
          /^(?:https:\/\/github\.com\/|git@github\.com:)jedchang0308-jenfu\/OrgMaster(?:\.git)?$/i);
        const {withExternalDecision}=await import(pathToFileURL(join(org,'scripts/lib/dev075-joint-external.mjs')).href);
        const {createExternalInvitationServices}=await import('../../server/externalBoardInvites.js');
        assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
        const receiptSecret=randomUUID();
        await admin.query(`CREATE ROLE joint_receipt_reader LOGIN PASSWORD '${receiptSecret}';
          GRANT CONNECT ON DATABASE ${config.binding.databaseName} TO joint_receipt_reader;
          GRANT USAGE ON SCHEMA projed_contract TO joint_receipt_reader;
          GRANT SELECT ON projed_contract.v_external_withdrawal_receipts_v1 TO joint_receipt_reader;`);
        await withExternalDecision(root,publicKey,{database:config.binding.databaseName,port:config.binding.databasePort,secret:receiptSecret},async (decision:{
          principalId:string;googleSubject:string;origin:string;
          qualificationSource:{host:string;port:number;database:string};
          approve:(id:string,revision:string)=>Promise<void>;read:(id:string)=>Promise<Record<string,unknown>>;
        })=>{
          const {principalId,googleSubject}=decision;
          assert.equal(googleSubject,'synthetic-google-a');
          const person=personal();
          person.principal.principalId=principalId;
          jointPrincipal=principalId;
          const now=Date.now();
          await publishSyntheticPrincipalState(config,{...person.principal,contractVersion:'jenfu.sso-handoff.v4',
            manifestSha256:'a'.repeat(64),issuer:'https://platform.example.test/api/sso',audience:'projed',
            principalKind:'personal',employeeId:null,googleSubject,mappingRevision:'12',authEpoch:1,authenticatedAtMs:now-60000,
            revokedBeforeMs:null,sourceSessionExpiresAtMs:now+3600000,issuedAtMs:now,expiresAtMs:now+60000,currentStateExpiresAtMs:now+10000});
          // Two nonce clusters, one live, read-only owner contract. The application
          // role cannot call dblink or supply connection parameters or SQL.
          const source=decision.qualificationSource;
          assert.equal(source.host,'127.0.0.1');
          assert.match(source.database,/^dev014_[a-f0-9]{20}$/);
          assert.ok(Number.isSafeInteger(source.port) && source.port>0 && source.port<=65535);
          assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
          assert.notEqual(source.port,config.binding.databasePort);
          await admin.query(`DROP FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text);
            CREATE SCHEMA joint_qa;
            REVOKE ALL ON SCHEMA joint_qa FROM PUBLIC;
            CREATE EXTENSION dblink WITH SCHEMA joint_qa;
            REVOKE ALL ON ALL FUNCTIONS IN SCHEMA joint_qa FROM PUBLIC;
            CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
              RETURNS TABLE(contract_version text,request_id uuid,invitation_id text,principal_id text,google_subject text,
                board_id text,role text,status text,revision bigint,expires_at timestamptz)
              LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
              SELECT * FROM joint_qa.dblink(
                'host=127.0.0.1 port=${source.port} dbname=${source.database} user=projed_runtime_disposable connect_timeout=3 options=-cdefault_transaction_read_only=on',
                format('SELECT * FROM orgmaster_contract.read_projed_external_qualification_v1(%L,%L)',$1,$2))
              AS q(contract_version text,request_id uuid,invitation_id text,principal_id text,google_subject text,
                board_id text,role text,status text,revision bigint,expires_at timestamptz) $$;
            REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) TO projed_runtime_disposable;`);
          assert.equal((await admin.query("SELECT has_schema_privilege('projed_runtime_disposable','joint_qa','USAGE') AS allowed")).rows[0].allowed,false);
          const created=await runActorTransaction(database,config,owner,port=>collaboration.createInvite(port,'ws-b','board-shared',{
            email:'a@example.invalid',external:true,defaultRole:'member',tokenHash:sha256(Buffer.from(randomUUID())),expiresAt:now+3600000}));
          const requestId=created.id;
          const user=await (await nativeReader(person)).actor();
          const request=await runActorTransaction(database,config,user,port=>
            collaboration.externalInvitationForRecipient(port,undefined,user,requestId));
          assert.ok(request && request.requestId===requestId);
          assert.equal(decision.origin,'http://localhost:12123');
          const statuses:number[]=[];
          const readStatuses:number[]=[];
          let loseResponse=false;
          const {publishExternalInvitation:publish,readExternalInvitationPublication:readReceipt}=createExternalInvitationServices({
            PORTAL_AI_ENVIRONMENT:'local',PROJET_EXTERNAL_INVITATION_ORIGIN:decision.origin,
            JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:privateKey,
          },async(url,init)=>{
            assert.equal(new URL(String(url)).origin,decision.origin);
            const response=await fetch(url,init);
            if(new URL(String(url)).pathname.endsWith('/readback')){
              readStatuses.push(response.status);
              return response;
            }
            statuses.push(response.status);
            if(loseResponse && response.ok){
              loseResponse=false;
              await response.body?.cancel();
              throw Error('response lost after withdrawal commit');
            }
            return response;
          });
          const verifyProjection=async(status:string)=>{
            const row=await decision.read(requestId);
            assert.equal(row.status,status);
            assert.equal(row.principal_id,user.principalId);
            assert.equal(row.request_id,requestId);
            const projected=await admin.query('SELECT * FROM orgmaster_contract.read_projed_external_qualification_v1($1,$2)',[requestId,principalId]);
            assert.deepEqual(projected.rows,[row]);
          };
          const acceptJoint=()=>runActorTransaction(database,config,user,port=>collaboration.acceptInvite(port,undefined,user,requestId));
          const submission={action:'submit' as const,...request};
          const binding={action:'bind' as const,requestId,principalId,googleSubject};
          await publish(submission);
          await publish(binding);
          await verifyProjection('PENDING');
          await assert.rejects(acceptJoint(),{code:'EXTERNAL_APPROVAL_PENDING'});
          const revision=(await decision.read(requestId)).revision;
          assert.equal(typeof revision,'string');
          await decision.approve(requestId,String(revision));
          await verifyProjection('ACTIVE');
          assert.equal((await call('invoke',list,await enroll(person))).status,404);
          assert.equal((await acceptJoint()).status,'accepted');
          await integrate(person,principalId);
          const native=await nativeReader(person);
          const session=await enroll(person);
          const result=await call('invoke',list,session);
          assert.equal(result.status,200);
          assert.ok(result.body.data.some(task=>task.id==='ai-own'));
          assert.deepEqual(result.body.data,JSON.parse(JSON.stringify(await native('ws-b','board-shared'))));
          // The native member-removal transaction commits before any notification.
          // Exercise reversed order only as a separate isolated fault test.
          const reversed=process.env.DEV023_REVERSE_WITHDRAWAL==='1';
          if(reversed){
            await assert.rejects(publish({action:'withdraw',requestId}),{code:'IDENTITY_STATE_UNAVAILABLE'});
            assert.equal(statuses.at(-1),409);
            await verifyProjection('ACTIVE');
          }
          const oldAccess=async()=>{
            const ai=await call('invoke',list,session);
            const old=await native.session();
            return {ai:ai.status,nativeRevoked:!old || old.revokedAtMs!==null};
          };
          if(reversed)assert.deepEqual(await oldAccess(),{ai:200,nativeRevoked:false});
          const withdrawal={action:'withdraw' as const,requestId};
          assert.equal(await readReceipt(withdrawal),'unknown');
          loseResponse=true;
          const removalId=randomUUID();
          let recoveredEvidence:unknown;
          if(!checkedRemoval){
            assert.deepEqual(await runActorTransaction(database,config,owner,port=>
              collaboration.removeBoardMember(port,'ws-b','board-shared',a)),[requestId]);
            await verifyProjection('ACTIVE');
            assert.deepEqual(await oldAccess(),{ai:401,nativeRevoked:true});
            assert.equal((await call('invoke',list,await enroll(person))).status,404);
            await assert.rejects(publish(withdrawal),{code:'IDENTITY_STATE_UNAVAILABLE'});
          }else{
            jointServices={publishExternalInvitation:publish,readExternalInvitationPublication:readReceipt};
            const removal=await call('invoke-checked',{operationId:removalId,operation:'board_members.delete',
              expectedDescriptorVersion,expectedKind:'command',input:{workspaceId:'ws-b',boardId:'board-shared',id:a}},bob);
            assert.equal(removal.status,200,JSON.stringify(removal.body.error));
            assert.equal((removal.body as unknown as {externalPublication:{state:string}}).externalPublication.state,'unknown');
            assert.equal((await call('operations/readback',{operationId:removalId},await enroll(person))).body.state,'not_found');
          }
          assert.equal(loseResponse,false);
          assert.deepEqual(await oldAccess(),{ai:401,nativeRevoked:true});
          if(checkedRemoval){
            const recover=async()=>{
              const res=await call('operations/readback',{operationId:removalId},bob);
              assert.equal(res.status,200,JSON.stringify(res.body.error));
              assert.equal(res.body.state,'committed');
              const result=res.body.result as {externalPublication:{state:string;ownerEvidence:unknown};completeness:{state:string}};
              assert.equal(result.externalPublication.state,'confirmed');
              assert.equal(result.completeness.state,'complete');
              return result.externalPublication.ownerEvidence;
            };
            const first=await recover();
            assert.ok(first);
            recoveredEvidence=first;
            assert.deepEqual(await recover(),first);
            assert.deepEqual(readStatuses,[200,200]);
            jointServices=undefined;
            checks.push('checked-member-removal-owner-only-operation-readback-reuses-durable-receipt');
          }
          const ack=await readReceipt(withdrawal);
          assert.ok(ack!=='unknown' && ack.state==='confirmed' && ack.evidenceKind==='irreversible_withdrawal');
          if(checkedRemoval)assert.deepEqual(recoveredEvidence,{evidenceId:ack.evidenceId,evidenceKind:ack.evidenceKind,notificationSha256:ack.notificationSha256});
          assert.deepEqual(await readReceipt(withdrawal),ack);
          assert.equal(await readReceipt({...binding,googleSubject:'wrong-subject'}),'unknown');
          for(const item of [submission,binding]){
            const original=await readReceipt(item);
            assert.ok(original!=='unknown' && original.state==='confirmed',item.action);
          }
          assert.deepEqual(readStatuses,Array(checkedRemoval?7:6).fill(200));
          assert.deepEqual(statuses,reversed?[200,200,409,200]:[200,200,200]);
          checks.push('lost-withdrawal-response-original-receipts-no-republish-old-sessions-denied');
          await verifyProjection('WITHDRAWN');
          assert.deepEqual(await oldAccess(),{ai:401,nativeRevoked:true});
          assert.equal((await call('invoke',list,await enroll(person))).status,404);
          await publish({action:'withdraw',requestId});
          assert.deepEqual(statuses,reversed?[200,200,409,200,200]:[200,200,200,200]);
          checks.push(reversed?'premature-withdrawal-rejected-retry-after-local-revocation-idempotent':
            checkedRemoval?'checked-removal-denies-old-sessions-after-lost-ack':
            'live-qualification-native-removal-denies-old-sessions-before-withdrawal-notification');
          checks.push('signed-local-http-projet-orgmaster-submit-bind-withdraw-invalid-signature-denied');
          jointPrincipal=undefined;
          checks.push('joint-orgmaster-native-decision-same-invite-accept-ai-parity-withdrawal');
        });
      }
      checks.push('platform-projed-external-signed-integration-and-local-invite-revocation');
    } finally {
      externalFixture=false;
      await admin.query('DELETE FROM projed_core.board_invites WHERE id=$1',[invite]);
      await admin.query('DROP FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)');
      await publishAiTestPrincipals(config);
    }
  }
  checks.push('checked-reads-version-kind-target-and-no-stale-effect');
  let baselineReads:{reads:number;visible:number}|undefined;
  if(process.env.DEV023_LOCK_QA==='1'){
    const baseline=platformRoot?await enroll(proof()):second;
    baselineReads=await measureMine(await sessions.resolve(baseline),0);
    const {verifyAdmissionLocks}=await import('./verify-admission-locks.js');
    await verifyAdmissionLocks(admin,sessions,proof);
    const seeded=await admin.query(`INSERT INTO projed_core.wbs_items(
      id,tenant_id,project_id,legacy_task_id,title,detail_notes,status,assignee_ids,collaborator_ids,tag_ids,
      duration_locked,node_type,sort_order,archived,created_at,updated_at)
      SELECT gen_random_uuid(),tenant_id,id,'scope-'||legacy_board_id,'task-'||legacy_board_id,'[]','todo',
        ARRAY[$1::uuid],'{}','{}',false,'task',1,false,now(),now()
      FROM projed_core.projects WHERE title='bench'`,[a]);
    assert.equal(seeded.rowCount,128);
    checks.push('admission-concurrency-and-writer-fence');
  }
  // Admission snapshots cannot acquire boards seeded after the session began.
  // Keep the old session as a negative control and measure the new grant separately.
  if (baselineReads && !platformRoot) {
    const previous = await measureMine(await sessions.resolve(second), 0);
    assert.deepEqual(previous, baselineReads);
    checks.push('pre-seed-session-does-not-expand-to-benchmark-boards');
  }
  const active = platformRoot || baselineReads ? await enroll(proof()) : second;
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},active)).status,200);
  let priorCursor:string|undefined;
  if(process.env.DEV023_LOCK_QA==='1'){
    const populatedReads=await measureMine(await sessions.resolve(active),128);
    assert.ok(baselineReads);
    assert.equal(populatedReads.reads,baselineReads.reads);
    assert.equal(populatedReads.visible,baselineReads.visible+128);
    const noise=await admin.query(`INSERT INTO projed_core.wbs_items(
      id,tenant_id,project_id,legacy_task_id,title,detail_notes,status,assignee_ids,collaborator_ids,tag_ids,
      duration_locked,node_type,sort_order,archived,created_at,updated_at)
      SELECT gen_random_uuid(),tenant_id,id,prefix||legacy_board_id,prefix||legacy_board_id,'[]',state,
        owners,helpers,'{}',false,'task',2,false,now(),now()
      FROM projed_core.projects CROSS JOIN (VALUES
        ('other-','todo',ARRAY[$2::uuid],ARRAY[$1::uuid]),
        ('done-','completed',ARRAY[$1::uuid],'{}'::uuid[])
      ) AS probe(prefix,state,owners,helpers) WHERE title='bench'`,[a,b]);
    assert.equal(noise.rowCount,256);
    const noisy=await measureMine(await sessions.resolve(active),128);
    assert.equal(noisy.reads,populatedReads.reads);
    assert.equal(noisy.visible,populatedReads.visible);
    assert.deepEqual(noisy.rows.map(t=>t.id),populatedReads.rows.map(t=>t.id));
    const linked=await admin.query(`UPDATE projed_core.wbs_items child SET parent_id=parent.id
      FROM projed_core.wbs_items parent WHERE child.project_id=parent.project_id
      AND child.legacy_task_id LIKE 'scope-bench-%'
      AND parent.legacy_task_id=replace(child.legacy_task_id,'scope-','other-')`);
    assert.equal(linked.rowCount,128);
    const nested=await measureMine(await sessions.resolve(active),128);
    assert.ok(nested.reads<=noisy.reads+1);
    for(const task of nested.rows.filter(t=>t.id.startsWith('scope-bench-'))){
      assert.equal(task.parentId,task.id.replace('scope-','other-'));
    }
    checks.push('open-mine-same-read-count-before-and-after-128-populated-boards');
    const pairs:string[]=[];
    const visited=new Set<string>();
    let next:string|undefined;
    do{
      const page=await call('invoke',{operation:'tasks.open.mine',input:{pageSize:64,...(next?{cursor:next}:{})}},active);
      assert.equal(page.status,200);
      for(const task of page.body.data){
        if(!task.id.startsWith('scope-bench-'))continue;
        assert.ok('boardId' in task && typeof task.boardId==='string');
        pairs.push(task.id+'@'+task.boardId);
      }
      next=page.body.completeness.nextCursor;
      if(next){
        priorCursor??=next;
        assert.ok(!visited.has(next)&&visited.size<10);
        visited.add(next);
      }
    }while(next);
    assert.ok(priorCursor);
    assert.deepEqual(pairs.sort(),Array.from({length:128},(_,i)=>'scope-bench-'+(i+1)+'@bench-'+(i+1)).sort());
    checks.push('128-populated-boards-exact-open-task-pagination');
  }
  const pending=await sessions.prepareAdmission();
  await admin.query('BEGIN');await admin.query('SET LOCAL ROLE projed_owner_disposable');
  await admin.query('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,0)',[actor.principalId,randomUUID()]);await admin.query('COMMIT');
  await assert.rejects(sessions.establish(proof(),pending));
  assert.equal((await call('invoke',{operation:'tasks.open.mine',input:{}},active)).status,403);
  assert.equal((await call('invoke-checked',checkedWrite,active)).status,403);
  if(priorCursor){
    const revoked=await call('invoke',{operation:'tasks.open.mine',input:{pageSize:64,cursor:priorCursor}},active);
    assert.equal(revoked.status,403);
    assert.equal(revoked.body.data,undefined);
    assert.equal(revoked.body.provenance,undefined);
    checks.push('revoked-cursor-rejected-without-source-or-data');
  }
  checks.push('central-app-principal-fence-includes-ai-only-sessions-and-pending-admissions');
  console.log(JSON.stringify({status:'PASS',checks}));
}catch(error){console.error(error);throw error;}
finally{try{await server.shutdown();}finally{await admin.end();}}
