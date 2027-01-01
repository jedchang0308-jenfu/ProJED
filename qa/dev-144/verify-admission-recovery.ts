import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sha256,type SourceProfile} from '../../server/config.js';
import type {AiProof} from '../../server/aiSessions.js';
import {publishAiTestPrincipals} from '../dev-139/s2/principalStateFixture.js';
import {signLocalAiRequest} from '../../vendor/ai-app-v1/local-workload.mjs';

// Only the disposable runner supplies this profile, binding and native PG roles.
// Run the pinned apps' own startup, session, domain and readiness code. Neither
// the staged fallback nor the former writer may run migrations after expansion.
const bridgeRoot=process.cwd();
const root=resolve(bridgeRoot,'../..');
const git=(dir:string,...args:string[])=>execFileSync('git',['-C',dir,...args],{encoding:'utf8'}).trim();
const sources={
  baseline:'87fc1d55223e2d4744aa58080ee36c400a6fba91',
  bridge:'7815349b7e8e97ffc51c8dd9ecf279f9957960f1',
  locking:'d7c025de9b390df06740dab59b0ec1d120a8026a',
  receipt:'90b61e15bcf1f97e6065ccdc8a5de28c79bae3a9',
  checked:git(root,'rev-parse','HEAD'),
};
type Revision=keyof typeof sources;
assert.equal(git(bridgeRoot,'rev-parse','HEAD'),sources.bridge);
const {loadRuntimeConfig}=await import(pathToFileURL(join(bridgeRoot,'server/config.ts')).href) as typeof import('../../server/config.js');
const config=loadRuntimeConfig();
assert.equal(config.env,'disposable');
assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
assert.equal(config.binding.runtimeRole,'projed_runtime_disposable');
assert.equal(config.profile.migrations.length,70);
const profilePath='config/dev-139/s3-read-disposable.profile.json';
const origin='http://127.0.0.1:12024';
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const key=privateKey.export({type:'pkcs8',format:'pem'}).toString();
const proof=():AiProof=>({contractVersion:'jenfu.ai-app.v1',appKey:'projed',environment:'local',
  connectionId:randomUUID(),connectionGeneration:1,authEpoch:1,
  principal:{principalId:'principal:a',employeeId:'employee-a',identityIssuer:'https://securetoken.google.com/local-test',identitySubject:'firebase-a'},
  authentication:{authenticatedAt:new Date(Date.now()-60000).toISOString(),assuranceLevel:'aal1',context:'synthetic'},
  expiresAt:new Date(Date.now()+3600000).toISOString()});
const markers:string[]=[];
const contention:{holder:Revision;waiter:Revision;waitingMode:string;elapsedMs:number}[]=[];
const locks:{revision:Revision;mode:string;elapsedMs:number}[]=[];
function source(revision:Revision) {
  const dir=revision==='checked'?root:resolve(root,'output','admission-'+revision);
  assert.equal(git(dir,'rev-parse','HEAD'),sources[revision]);
  assert.equal(git(dir,'status','--porcelain','--untracked-files=no'),'');
  const bytes=readFileSync(join(dir,profilePath));
  const profile=JSON.parse(bytes.toString()) as SourceProfile;
  assert.equal(profile.migrations.length,revision==='checked'?74:revision==='receipt'?72:revision==='locking'?71:70);
  const hashes=Object.fromEntries(profile.migrations.map(m=>[m.path,sha256(readFileSync(join(dir,m.path)))]));
  for(const [file,checksum] of Object.entries(config.binding.migrationSha256))assert.equal(hashes[file],checksum,file);
  if(profile.migrations.length>=71)assert.equal(hashes['db/migrations/0069_ai_admission_fence_v1.sql'],
    'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
  if(profile.migrations.length>=72)assert.equal(hashes['db/migrations/0070_external_withdrawal_receipt_v1.sql'],
    'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7');
  const binding={...config.binding,profileSha256:sha256(bytes),migrationSha256:hashes};
  return {dir,binding,expected:profile.migrations.map(m=>({version:m.version,checksum:hashes[m.path]!}))};
}

async function open(revision:Revision,count:70|71|72|73|74,rejected=false) {
  const {dir,binding,expected}=source(revision);
  const module=(name:string)=>import(pathToFileURL(join(dir,'server',name+'.ts')).href);
  const {loadRuntimeConfig:load}=await module('config') as typeof import('../../server/config.js');
  const {RuntimeDatabase}=await module('db') as typeof import('../../server/db.js');
  const {createKernelHttpServer}=await module('http') as typeof import('../../server/http.js');
  const {AiSessions}=await module('aiSessions') as typeof import('../../server/aiSessions.js');
  const {createAiTransport}=await module('aiTransport') as typeof import('../../server/aiTransport.js');
  const {resolveGoogleMappingInTransaction}=await module('principalMappings') as typeof import('../../server/principalMappings.js');
  const env={...process.env,PROJED_SOURCE_PROFILE:profilePath,PROJED_RUNTIME_BINDING_FILE:undefined,PROJED_RUNTIME_BINDING_JSON:JSON.stringify(binding)};
  const runtime=(()=>{process.chdir(dir);try{return load(env);}finally{process.chdir(bridgeRoot);}})();
  const db=new RuntimeDatabase(runtime);
  try {
    const lease=await db.checkout();
    try {assert.equal(Number((await lease.client.query('SELECT count(*) n FROM projed_core.schema_migrations')).rows[0].n),count);}
    finally{lease.release();}
    if(rejected){
      await assert.rejects(db.assertRuntimeBoundary(expected),{code:'DB_BOUNDARY_INVALID'});
      assert.equal(await db.readiness(expected),false);
      markers.push(revision+'-rejects-'+count);
      await db.end();return null;
    }
    for(const policy of ['strict','ai-disabled'] as const) {
      await db.assertRuntimeBoundary(expected,policy);
      assert.equal(await db.readiness(expected,policy),true);
    }
    // Only the QA resolver coordinates a deterministic race. Neither app
    // changes its own SQL, lock order, timeouts or transaction implementation.
    let competing:{start:()=>void;mode:string}|undefined;
    const sessions=new AiSessions(db,origin,async(client,p)=>{
      const lock=await client.query(`SELECT mode FROM pg_locks WHERE pid=pg_backend_pid() AND locktype='advisory' AND granted
        AND classid=(hashtextextended('projed:runtime-transaction:v1',0)>>32 & 4294967295)::oid
        AND objid=(hashtextextended('projed:runtime-transaction:v1',0)&4294967295)::oid`);
      const mode=count>=71&&(revision==='locking'||revision==='receipt'||revision==='checked')?'ShareLock':'ExclusiveLock';
      assert.deepEqual(lock.rows,[{mode}]);
      if(competing){
        const rival=competing;competing=undefined;
        rival.start();
        const started=performance.now();
        for(;;){
          const waiting=await client.query(`SELECT mode FROM pg_locks WHERE locktype='advisory'
            AND NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`);
          if(waiting.rows.length){assert.deepEqual(waiting.rows,[{mode:rival.mode}]);break;}
          assert.ok(performance.now()-started<750,'Other revision did not queue within the lock budget');
          await new Promise(resolve=>setTimeout(resolve,5));
        }
      }
      const native=await resolveGoogleMappingInTransaction(client,{...p.principal,googleSubject:'synthetic-google-a',mappingRevision:'12'});
      assert.equal(native.status,'active');
      if(native.status!=='active')throw Error('mapping');
      return {localUserId:native.localUserId,accountGuardRevision:native.accountGuardRevision,googleSubject:'synthetic-google-a',principalKind:'employee'};
    },async()=>null);
    const transport=createAiTransport({PORTAL_AI_ENVIRONMENT:'local',PROJED_AI_PLATFORM_ORIGIN:'http://127.0.0.1:12023',
      JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:key,JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON:JSON.stringify({platform:publicKey.export({type:'spki',format:'pem'}).toString()})},origin);
    const handoffs=new Map<string,AiProof>();
    const server=createKernelHttpServer(runtime,db,expected,{ai:{origin,...transport,sessions,exchange:async code=>{
      const p=handoffs.get(code);handoffs.delete(code);assert.ok(p);return p;
    }}});
    const {port}=await server.listen();
    const local='http://127.0.0.1:'+port;
    const ready=async()=>assert.equal((await fetch(local+'/health/ready')).status,200);
    await ready();markers.push(revision+'-ready-'+count);
    async function call(action:string,body:Record<string,unknown>,token?:string,status=200){
      const requestId=randomUUID();
      const payload=JSON.stringify({contractVersion:'jenfu.ai-app.v1',requestId,...body});
      const path='/api/ai/v1/'+action;
      const signature=signLocalAiRequest({privateKey:key,subject:'platform',audience:origin,method:'POST',url:origin+path,body:payload});
      const response=await fetch(local+path,{method:'POST',headers:{authorization:'JenfuLocal '+signature,
        'content-type':'application/json','x-request-id':requestId,...(token?{'x-jenfu-ai-session':token}:{})},body:payload});
      const data=await response.json() as {error?:{code:string};data:{id:string;title:string}[];sessionToken:string};
      assert.equal(response.status,status,revision+'/'+action+': '+(data.error?.code??response.status));
      return data;
    }
    const enroll=async(p=proof(),status=200)=>{
      const handoffCode=randomUUID();handoffs.set(handoffCode,p);
      const start=performance.now();
      const result=await call('sessions',{handoffCode},undefined,status);
      if(status===200){
        assert.equal(typeof result.sessionToken,'string');
        locks.push({revision,mode:count>=71&&(revision==='locking'||revision==='receipt'||revision==='checked')?'shared':'exclusive',elapsedMs:Math.round(performance.now()-start)});
      }
      return result.sessionToken as string;
    };
    const list=async(token:string,title:string)=>{
      const result=await call('invoke',{operation:'tasks.list',input:{workspaceId:'ws-a',boardId:'board-a'}},token);
      assert.equal(result.data.find((t:{id:string})=>t.id==='task-a')?.title,title);
      await call('invoke',{operation:'tasks.list',input:{workspaceId:'ws-b',boardId:'board-private'}},token,404);
    };
    function queueRival(start:()=>void,mode:string){competing={start,mode};}
    return {revision,ready,enroll,call,list,queueRival,close:()=>server.shutdown()};
  } catch(error){await db.end();throw error;}
}

type App=NonNullable<Awaited<ReturnType<typeof open>>>;
async function overlap(holder:App,waiter:App,waitingProof=proof()){
  const start=performance.now();
  const waitingMode=waiter.revision==='bridge'?'ExclusiveLock':'ShareLock';
  let release!:()=>void;
  const blocked=new Promise<void>(resolve=>{release=resolve;});
  holder.queueRival(release,waitingMode);
  const results=await Promise.all([holder.enroll(),blocked.then(()=>waiter.enroll(waitingProof))]);
  contention.push({holder:holder.revision,waiter:waiter.revision,waitingMode,elapsedMs:Math.round(performance.now()-start)});
  return results;
}

await publishAiTestPrincipals(config);
const former=(await open('baseline',70))!;
const original=await former.enroll();
await former.list(original,'A task');
await former.close();
const bridge=(await open('bridge',70))!;
const pending=proof();
const before=await bridge.enroll(pending);
await bridge.list(original,'A task');
const command={operation:'tasks.update',operationId:randomUUID(),input:{workspaceId:'ws-a',boardId:'board-a',id:'task-a',value:{title:'persisted'}}};
const saved=await bridge.call('invoke',command,before);
const target=source('locking');
const file=join(dirname(config.bindingPath),'forward-71.json');
writeFileSync(file,JSON.stringify(target.binding),{flag:'wx'});
for(let i=0;i<2;i++)execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{cwd:target.dir,stdio:'inherit',
  env:{...process.env,PROJED_RUNTIME_BINDING_FILE:file,PROJED_SOURCE_PROFILE:profilePath}});
await bridge.ready();
await bridge.list(await bridge.enroll(),'persisted');
markers.push('forward-71-applied-and-replayed-with-bridge-running');
await open('baseline',71,true);
const candidate=(await open('locking',71))!;
await candidate.list(before,'persisted');
const first=proof();
const [oldToken,newToken]=await overlap(bridge,candidate,first);
await candidate.list(oldToken,'persisted');
await bridge.list(newToken,'persisted');
await bridge.close();
const checked=(await open('checked',71))!;
const rejectLegacy = async (app:App, token:string) => {
  await app.call('invoke',{operation:'tasks.list',input:{workspaceId:'ws-a',boardId:'board-a'}},token,403);
};
await rejectLegacy(checked,before);
const refreshed=await checked.enroll(pending);
await checked.list(refreshed,'persisted');
await checked.call('invoke-checked',{operation:'tasks.open.mine',input:{pageSize:1},
  expectedDescriptorVersion:'projed.ai.2026-12-07.v7',expectedKind:'query'},await checked.enroll(first));
await candidate.close();
await checked.close();
const rollback=(await open('bridge',71))!;
await rollback.list(newToken,'persisted');
await rollback.call('invoke-checked',{...command,expectedKind:'command',
  expectedDescriptorVersion:'projed.ai.2026-12-07.v7'},before,404);
markers.push('rollback-checked-endpoint-not-served');
assert.deepEqual(await rollback.call('invoke',command,before),saved);
const back=await rollback.enroll();
await rollback.call('connections/revoke',{connectionId:first.connectionId,connectionGeneration:1});
await rollback.call('invoke',{operation:'tasks.open.mine',input:{}},newToken,401);
const again=(await open('checked',71))!;
await rejectLegacy(again,back);
await rejectLegacy(again,original);
await again.list(refreshed,'persisted');
await again.enroll(first,401);
await again.call('invoke',{operation:'tasks.open.mine',input:{}},newToken,401);
assert.deepEqual(await again.call('invoke',command,refreshed),saved);
await overlap(again,rollback);
await rollback.close();await again.close();
markers.push('old-and-new-no-deadlock-in-both-orders','task-and-command-receipt-survive','private-board-denied','revocation-survives-reentry');
// The 71-only kernel must leave before 0070. Keep the compatible recovery
// process serving while the candidate migrates, then restart it on 72.
const staged=(await open('receipt',71))!;
await staged.list(before,'persisted');
const live=await staged.enroll();
const updated=source('receipt');
const expansion=join(dirname(config.bindingPath),'forward-72.json');
writeFileSync(expansion,JSON.stringify(updated.binding),{flag:'wx'});
for(let i=0;i<2;i++)execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{cwd:updated.dir,stdio:'inherit',
  env:{...process.env,PROJED_RUNTIME_BINDING_FILE:expansion,PROJED_SOURCE_PROFILE:profilePath}});
await staged.ready();
await staged.list(live,'persisted');
await staged.close();
markers.push('forward-72-applied-and-replayed-with-recovery-running');
await open('locking',72,true);
for(const revision of ['checked','receipt','checked'] as const){
  const current=(await open(revision,72))!;
  try {
    if(revision==='checked') await rejectLegacy(current,live);
    else await current.list(live,'persisted');
    await current.list(refreshed,'persisted');
    await current.list(await current.enroll(),'persisted');
    assert.deepEqual(await current.call('invoke',command,refreshed),saved);
    await current.enroll(first,401);
    await current.call('invoke',{operation:'tasks.open.mine',input:{}},newToken,401);
  } finally {await current.close();}
}
markers.push('ledger-72-rollback-reentry-preserves-task-receipt-private-denial-and-revocation');
// Only this privacy-aware build is a recovery target after 0071.
const privacy=source('checked');
const current72=(await open('checked',72))!;
const retained=await current72.enroll();
const privacyBinding=join(dirname(config.bindingPath),'forward-74.json');
writeFileSync(privacyBinding,JSON.stringify(privacy.binding),{flag:'wx'});
for(let i=0;i<2;i++)execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{cwd:privacy.dir,stdio:'inherit',
  env:{...process.env,PROJED_RUNTIME_BINDING_FILE:privacyBinding,PROJED_SOURCE_PROFILE:profilePath}});
await current72.ready();
await current72.list(retained,'persisted');
await current72.close();
await open('receipt',74,true);
const current74=(await open('checked',74))!;
try {
  await rejectLegacy(current74,live);
  await current74.list(retained,'persisted');
  await current74.list(await current74.enroll(),'persisted');
  assert.deepEqual(await current74.call('invoke',command,refreshed),saved);
  await current74.enroll(first,401);
} finally {await current74.close();}
markers.push('forward-74-retains-direct-access-denies-legacy-and-private-board');
console.log(JSON.stringify({status:'PASS',checks:markers,recovery:{sources,locks,contention,receiptSha256:updated.binding.migrationSha256['db/migrations/0070_external_withdrawal_receipt_v1.sql'],forwardSha256:target.binding.migrationSha256['db/migrations/0069_ai_admission_fence_v1.sql']}}));
