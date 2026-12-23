/** Signed real HTTP + disposable native PG/storage/publisher. No real provider,
 * external mail, managed credentials, or other worktree runtime is touched. */
import assert from 'node:assert/strict';
import pg from 'pg';
import {publishAiTestPrincipals} from '../dev-139/s2/principalStateFixture.js';
import {readFileSync} from 'node:fs';
import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import {loadRuntimeConfig,sha256} from '../../server/config.js';
import {RuntimeDatabase} from '../../server/db.js';
import {AiSessions,type AiProof} from '../../server/aiSessions.js';
import {AI_CONTRACT,object,digest} from '../../server/aiContract.js';
import {createAiTransport} from '../../server/aiTransport.js';
import {createKernelHttpServer} from '../../server/http.js';
import {resolveGoogleMappingInTransaction} from '../../server/principalMappings.js';
import {signLocalAiRequest} from '../../vendor/ai-app-v1/local-workload.mjs';
import {makeFakeStorage} from '../dev-139/s3/meeting-audio-storage-fixture.js';
import {createExternalInvitationPublisher} from '../../server/externalBoardInvites.js';
import {KernelError} from '../../server/errors.js';
import {runActorTransaction} from '../../server/actorTransaction.js';

const config=loadRuntimeConfig();assert.equal(config.env,'disposable');
assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
const database=new RuntimeDatabase(config),origin='http://127.0.0.1:12024',checks:string[]=[];
const sessions=new AiSessions(database,origin,async(client,proof)=>{
 const who=proof.principal.identitySubject==='firebase-a'?'a':proof.principal.identitySubject==='firebase-b'?'b':null;
 assert.ok(who);assert.equal(proof.principal.principalId,'principal:'+who);
 const mapped=await resolveGoogleMappingInTransaction(client,{...proof.principal,googleSubject:'synthetic-google-'+who,mappingRevision:'12'});
 assert.equal(mapped.status,'active');if(mapped.status!=='active')throw Error('mapping');
 return {localUserId:mapped.localUserId,accountGuardRevision:mapped.accountGuardRevision,googleSubject:'synthetic-google-'+who,principalKind:'employee'};
},async()=>null);
const pair=generateKeyPairSync('ed25519'),privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'}).toString(),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString();
const transport=createAiTransport({PORTAL_AI_ENVIRONMENT:'local',PROJED_AI_PLATFORM_ORIGIN:'http://127.0.0.1:12023',JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:privateKey,
 JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON:JSON.stringify({platform:publicKey})},origin);
const fake=makeFakeStorage();let failRead=0,dropAck=false,notifications=0,rejectBeforeAccept=false;
let publishGate:{arrive:()=>void;wait:Promise<void>}|undefined,absenceBarrier:{arrive:()=>void;wait:Promise<void>}|undefined;
const accepted=new Set<string>();
const knownNotSent=new Set<string>();
const publisher=createExternalInvitationPublisher(async()=> 'isolated-fixture-token',async(url,options)=>{
 assert.equal(String(url),'https://orgmaster-prod-9536592944.asia-east1.run.app/api/internal/projed-external-requests/v1');
 const message=object(JSON.parse(String(options?.body)));assert.equal(message.contractVersion,'orgmaster.projed-external-qualification.v1');
 const {contractVersion:_version,...notification}=message;void _version;
 const key=digest(notification);notifications++;
 if(rejectBeforeAccept){rejectBeforeAccept=false;knownNotSent.add(key);throw Error('Fixture proves request was never sent');}
 accepted.add(key);knownNotSent.delete(key);
 if(publishGate){const gate=publishGate;publishGate=undefined;gate.arrive();await gate.wait;}
 if(dropAck){dropAck=false;throw Error('fixture accepted but ACK lost');}
 return new Response('{}',{status:200});
});
const server=createKernelHttpServer(config,database,config.profile.migrations.map(m=>({version:m.version,checksum:sha256(readFileSync(m.path))})),{
 ai:{...transport,origin,sessions,exchange:async()=>{throw Error('Not used by fixture');}},
 resolveActor:request=>sessions.resolve(request.headers['x-jenfu-ai-session']),publishExternalInvitation:publisher,
 // A fixture receipt is backed by the sink's accepted notification set. This
 // is not a claim that production OrgMaster has exposed an owner receipt reader.
 readExternalInvitationPublication:async notification=>{
  const key=digest(notification);if(accepted.has(key))return {state:'confirmed' as const,evidenceId:'fixture-ack-'+key,evidenceKind:{submit:'immutable_original_request',bind:'once_bound_identity',withdraw:'irreversible_withdrawal'}[notification.action],notificationSha256:key};
  if(knownNotSent.has(key)){if(absenceBarrier){const gate=absenceBarrier;gate.arrive();await gate.wait;}return 'not_sent';}
  return 'unknown';
 },
 meetingAudioStorage:{...fake.storage,read:async(key,signal)=>{if(failRead>0){failRead--;throw new KernelError('MEETING_STORAGE_UNAVAILABLE','Fixture read transport unavailable',503);}return fake.storage.read(key,signal);}},
});
let base='';
async function enroll(who:string,connectionId=randomUUID()){
 const p:AiProof={contractVersion:AI_CONTRACT,appKey:'projed',environment:'local',connectionId,connectionGeneration:1,
  principal:{principalId:'principal:'+who,employeeId:'employee-'+who,identityIssuer:'https://securetoken.google.com/local-test',identitySubject:'firebase-'+who},authEpoch:1,
  authentication:{authenticatedAt:new Date(Date.now()-60000).toISOString(),assuranceLevel:'aal1',context:'synthetic effects fixture'},expiresAt:new Date(Date.now()+3600000).toISOString()};
 return (await sessions.establish(p,await sessions.prepareAdmission())).sessionToken;
}
async function call(token:string,operation:string,input:Record<string,unknown>,operationId?:string,path='invoke',extra:Record<string,unknown>={}){
 const requestId=randomUUID(),raw=JSON.stringify({contractVersion:AI_CONTRACT,requestId,operation,input,...(operationId?{operationId}:{}),...extra}),url=origin+'/api/ai/v1/'+path;
 const response=await fetch(base+'/api/ai/v1/'+path,{method:'POST',headers:{'x-request-id':requestId,'x-jenfu-ai-session':token,'content-type':'application/json',
  authorization:'JenfuLocal '+signLocalAiRequest({privateKey,subject:'platform',audience:origin,method:'POST',url,body:raw})},body:raw});
 return {status:response.status,body:object(await response.json())};
}
const readback=(token:string,id:string)=>call(token,'',{},id,'operations/readback');
async function command(token:string,operation:string,input:Record<string,unknown>,id=randomUUID()){
 const result=await call(token,operation,input,id);assert.equal(result.status,200,operation+': '+JSON.stringify(result.body));return result;
}
try{
 const address=await server.listen();base='http://127.0.0.1:'+address.port;
 await publishAiTestPrincipals(config);
 const a=await enroll('a'),b=await enroll('b');
 const failures:unknown[]=[];
 try{
 const record=await command(a,'records.upsert',{workspaceId:'ws-a',boardId:'board-a',value:{type:'meeting',title:'isolated AI audio',content:'fixture only',occurredAt:Date.now(),status:'draft',visibility:'private',taskLinks:[]}});
 const recordId=String(object(record.body.data).id);
 const begin=await command(a,'meeting.capture',{value:{operation:'begin',tenantId:'ws-a',projectId:'board-a',recordId,idempotencyKey:randomUUID()}});
 const captureId=String(object(begin.body.data).captureId),bytes=Buffer.alloc(900*1024,17); // base64 request exceeds the former 1 MiB JSON ceiling
 async function reserve(index:number){return object((await command(a,'meeting.audio.reserve',{value:{operation:'reserve-segment',captureId,expectedSourceVersion:1,segmentIndex:index,mime:'audio/webm',bytes:bytes.length,epoch:0,startOffsetMs:index*1000,endOffsetMs:(index+1)*1000}})).body.data);}
 const first=await reserve(0),uploadInput={value:{segmentId:first.segmentId,captureId,expectedSourceVersion:1,segmentIndex:0,mime:'audio/webm',content:bytes.toString('base64')}};
 const uploadId=randomUUID(),uploaded=await command(a,'attachments.audio.upload',uploadInput,uploadId);
 assert.deepEqual((await command(a,'attachments.audio.upload',uploadInput,uploadId)).body,uploaded.body);assert.equal(fake.uploadCount(),1);
 assert.equal((await readback(a,uploadId)).body.state,'committed');
 assert.equal((await readback(b,uploadId)).body.state,'not_found');
 assert.equal((await call(a,'attachments.audio.upload',{value:{...uploadInput.value,content:Buffer.alloc(1024,18).toString('base64')}},uploadId)).status,409);
 const downloaded=await call(a,'attachments.audio.read',{resourceId:recordId,attachmentId:first.segmentId,action:'download',offset:10,maxBytes:100});assert.equal(downloaded.status,200);
 assert.deepEqual(Buffer.from(String(object(downloaded.body.data).content),'base64'),bytes.subarray(10,110));
 assert.equal(object((object(downloaded.body.provenance).sources as unknown[])[0]).version,createHash('sha256').update(bytes).digest('hex'));
 assert.equal((await call(b,'attachments.audio.read',{resourceId:recordId,attachmentId:first.segmentId,action:'preview'})).status,404);
 const actor=await sessions.resolve(a);
 const normal=await fetch(base+'/api/v1/meeting-audio/'+first.segmentId,{headers:{'x-jenfu-ai-session':a,'x-projed-record-id':recordId,
  'x-projed-expected-account-id':actor.localUserId,'x-projed-expected-context-id':actor.contextId}});
 assert.equal(normal.status,200);assert.deepEqual(Buffer.from(await normal.arrayBuffer()),bytes);
 checks.push('native-protected-audio-parity-complete-bytes-bounded-download-invisible-actor-idempotent-replay-conflict');
 const second=await reserve(1);fake.setFailureMode(1,'store-then-throw');failRead=1;
 const unknownId=randomUUID(),secondInput={value:{...uploadInput.value,segmentId:second.segmentId,segmentIndex:1}};
 const unknown=await call(a,'attachments.audio.upload',secondInput,unknownId);assert.equal(unknown.status,503);assert.equal(object(unknown.body.error).code,'operation_unknown');
 assert.equal(fake.uploadCount(),2);
 const resolved=await readback(a,unknownId);assert.equal(resolved.body.state,'committed');assert.equal(fake.uploadCount(),2);
 await command(a,'meeting.audio.verify',{value:{operation:'verify-segment',captureId,expectedSourceVersion:1,segmentIndex:1}});
 checks.push('native-storage-unknown-write-readback-preserves-original-token-and-never-reuploads');
 const third=await reserve(2),connection=randomUUID(),shortLived=await enroll('a',connection);
 let arrive!:()=>void,release!:()=>void;
 const entered=new Promise<void>(resolve=>{arrive=resolve;}),wait=new Promise<void>(resolve=>{release=resolve;});
 fake.setDeferredSegment(2,{entered,arrive,release,wait});
 const lateOperation=randomUUID(),lateUpload=call(shortLived,'attachments.audio.upload',{value:{...uploadInput.value,segmentId:third.segmentId,segmentIndex:2}},lateOperation);
 try{
  await Promise.race([entered,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Owned storage gate not reached')),8000);timer.unref();})]);
  const revoke=await call('','',{},undefined,'connections/revoke',{connectionId:connection,connectionGeneration:1});assert.equal(revoke.status,200);
 }finally{release();}
 const denied=await lateUpload;assert.equal(denied.status,401,JSON.stringify(denied.body));
 assert.equal((await readback(a,lateOperation)).body.state,'committed');assert.equal(fake.uploadCount(),3);
 checks.push('revoke-during-native-storage-write-denies-old-session-and-new-authorized-readback-settles-once');
 await command(a,'meeting.capture',{value:{operation:'stop',captureId,expectedSourceVersion:1,
  epochManifest:[{epoch:0,captureOffsetMs:0,monotonicStart:1000,durationMs:3000,gapBeforeMs:0}],finalPointerSequence:-1,gaps:[],pointerLoss:false}});
 const manifest=[first,second,third].map((r,index)=>({segmentIndex:index,epoch:0,bytes:bytes.length,startOffsetMs:index*1000,endOffsetMs:(index+1)*1000,overlapMs:0,gapBeforeMs:0,
  mime:'audio/webm',sha256:createHash('sha256').update(bytes).digest('hex'),objectPath:r.path}));
 const completionId=randomUUID(),completion={value:{operation:'complete-upload',captureId,expectedSourceVersion:1,audioManifestHash:digest(manifest),pointerManifestHash:digest([]),sourceCompleteness:'complete',audioManifest:manifest}};
 const refusedComplete=await call(a,'meeting.audio.complete_upload',completion,completionId);
 assert.equal(refusedComplete.status,409);assert.equal(object(refusedComplete.body.error).code,'not_onboarded');
 assert.equal((await readback(a,completionId)).body.state,'not_found');
 const partialId=randomUUID(),partial={value:{...completion.value,sourceCompleteness:'partial'}};
 const incomplete=await command(a,'meeting.audio.complete_upload',partial,partialId);
 assert.equal(object(incomplete.body.data).sourceComplete,false);assert.equal(object(incomplete.body.data).runId,null);
 assert.deepEqual((await command(a,'meeting.audio.complete_upload',partial,partialId)).body,incomplete.body);
 assert.equal((await readback(a,partialId)).body.state,'committed');
 checks.push('native-reserve-upload-verify-incomplete-state-original-readback-paid-complete-rejected');
 }catch(error){failures.push(error);console.error(error);}
 try{
 const inviteId=randomUUID(),inviteInput={workspaceId:'ws-a',boardId:'board-a',value:{email:'dev144-external@example.invalid',tokenHash:sha256('isolated-secret-token-16chars'),expiresAt:Date.now()+3600000,defaultRole:'viewer',external:true}};
 dropAck=true;const invite=await command(a,'invites.create',inviteInput,inviteId);assert.equal(object(invite.body.externalPublication).state,'unknown');assert.equal(notifications,1);
 const receipt=await readback(a,inviteId);assert.equal(object(object(receipt.body.result).externalPublication).state,'confirmed');assert.equal(notifications,1);
 assert.ok(String(object(object(object(receipt.body.result).externalPublication).ownerEvidence).evidenceId).startsWith('fixture-ack-'));
 assert.deepEqual(object(object((await readback(a,inviteId)).body.result).externalPublication),object(receipt.body.result).externalPublication);
 assert.equal((await readback(b,inviteId)).body.state,'not_found');
 const revokeId=randomUUID(),revoked=await command(a,'invites.revoke',{workspaceId:'ws-a',boardId:'board-a',id:object(invite.body.data).id},revokeId);
 assert.equal(object(revoked.body.externalPublication).state,'confirmed');assert.equal(notifications,2);
 assert.equal(object(object((await readback(a,revokeId)).body.result).externalPublication).state,'confirmed');assert.equal(notifications,2);
 checks.push('native-external-invite-atomic-intent-lost-ack-owner-readback-no-resend-withdraw-receipt-principal-isolation');
 const recipientToken='isolated-recipient-token-16chars';
 await command(a,'invites.create',{...inviteInput,value:{...inviteInput.value,email:'b@example.invalid',tokenHash:sha256(recipientToken)}});
 const recipientOperation=randomUUID();dropAck=true;
 const preflight=await call(b,'invites.accept',{value:{token:recipientToken}},recipientOperation);
 assert.equal(preflight.status,503,JSON.stringify(preflight.body));assert.equal(object(preflight.body.error).code,'operation_unknown');
 const beforeRead=notifications,pending=await readback(b,recipientOperation);assert.equal(pending.body.state,'pending');
 assert.equal(object(pending.body.result).acceptance,'not_committed');assert.equal(notifications,beforeRead);
 dropAck=true;const binding=await call(b,'invites.accept',{value:{token:recipientToken}},recipientOperation);
 assert.equal(binding.status,503,JSON.stringify(binding.body));assert.equal(object(binding.body.error).code,'operation_unknown');assert.equal(notifications,beforeRead+1);
 const bound=await readback(b,recipientOperation);assert.equal(bound.body.state,'pending');
 assert.equal(object(object(bound.body.result).externalPublication).action,'bind');assert.equal(object(object(bound.body.result).externalPublication).state,'confirmed');
 assert.equal(notifications,beforeRead+1);
 assert.equal((await call(b,'invites.accept',{value:{token:recipientToken,unused:'different'}},recipientOperation)).status,409);
 checks.push('external-recipient-native-submit-bind-preflight-unknown-ack-stays-pending-and-does-not-claim-acceptance');
 const raceId=randomUUID(),raceInput={...inviteInput,value:{...inviteInput.value,email:'dev144-race@example.invalid',tokenHash:sha256(randomUUID())}};
 const beforeRace=notifications,raced=await Promise.all([call(a,'invites.create',raceInput,raceId),call(a,'invites.create',raceInput,raceId)]);
 for(const response of raced)assert.equal(response.status,200,JSON.stringify(response.body));
 assert.equal(object(raced[0].body.data).id,object(raced[1].body.data).id);assert.equal(notifications,beforeRace+1);
 assert.equal(object(object((await readback(a,raceId)).body.result).externalPublication).state,'confirmed');
 checks.push('concurrent-original-operation-id-creates-one-invitation-and-claims-one-publisher-send');
 for(const token of [a,b])await runActorTransaction(database,config,await sessions.resolve(token),async port=>{
  const journal=JSON.stringify((await port.query('SELECT input,result FROM projed_core.ai_effect_receipts UNION ALL SELECT input,result FROM projed_core.ai_operations')).rows);
  assert.ok(!journal.includes(recipientToken),'Bearer invitation token must not be journaled');
  assert.ok(!journal.includes(Buffer.alloc(900*1024,17).toString('base64')),'Audio bytes must not be journaled');
 },{readOnly:true});
 checks.push('operation-journals-store-neither-raw-audio-bytes-nor-bearer-invitation-token');
 const retryId=randomUUID(),retryInput={...inviteInput,value:{...inviteInput.value,email:'dev144-proven-notsent@example.invalid',tokenHash:sha256(randomUUID())}};
 const attempts=notifications;rejectBeforeAccept=true;
 const unsent=await command(a,'invites.create',retryInput,retryId);assert.equal(object(unsent.body.externalPublication).state,'unknown');
 let readers=0,releaseReaders!:()=>void,releasePublisher!:()=>void,publisherEntered!:()=>void;
 const readersWait=new Promise<void>(resolve=>{releaseReaders=resolve;}),publisherWait=new Promise<void>(resolve=>{releasePublisher=resolve;});
 const sending=new Promise<void>(resolve=>{publisherEntered=resolve;});
 absenceBarrier={arrive:()=>{if(++readers===2)releaseReaders();},wait:readersWait};
 publishGate={arrive:publisherEntered,wait:publisherWait};
 const readbacks=[readback(a,retryId),readback(a,retryId)];
 try{
  await Promise.race([sending,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Notification fixture gate not reached')),8000);timer.unref();})]);
  const concurrent=await Promise.race(readbacks);assert.equal(concurrent.status,200);
  assert.equal(object(object(concurrent.body.result).externalPublication).state,'dispatching','Losing readback cannot reset another request dispatch');
 }finally{absenceBarrier=undefined;releaseReaders();releasePublisher();}
 for(const response of await Promise.all(readbacks))assert.equal(response.status,200);
 assert.equal(notifications,attempts+2); // one proven not-sent attempt plus one safe original notification retry
 assert.equal(object(object((await readback(a,retryId)).body.result).externalPublication).state,'confirmed');
 checks.push('authoritative-not-sent-readback-race-keeps-the-other-send-claim-and-retries-original-notification-once');
 }catch(error){failures.push(error);console.error(error);}
 try{
 const target=new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!),runtime=new URL(config.databaseUrl);
 assert.equal(target.hostname,'127.0.0.1');assert.equal(target.pathname,'/'+config.binding.databaseName);assert.equal(target.port,runtime.port);
 const admin=new pg.Client({connectionString:target.href});await admin.connect();
 try{
 const manager=await sessions.resolve(b),member=await sessions.resolve(a);
 const raw=async(token:string,path:string,method='DELETE')=>{
  const actor=token===b?manager:member;
  const response=await fetch(base+'/api/v1/workspaces/ws-b/boards/'+path,{method,headers:{
   origin:base,'x-jenfu-ai-session':token,'x-projed-expected-account-id':actor.localUserId,'x-projed-expected-context-id':actor.contextId,
  }});
  return {status:response.status,body:object(await response.json())};
 };
 const old=randomUUID(),current=randomUUID(),other=randomUUID(),board='22222222-2222-4222-8222-222222222222';
 await admin.query(`CREATE TABLE orgmaster_contract.fixture_withdrawal(id uuid PRIMARY KEY,status text);
  CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
  RETURNS TABLE(contract_version text,request_id uuid,invitation_id text,principal_id text,board_id text,status text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
   SELECT 'orgmaster.projed-external-qualification.v1'::text,id,id::text,'principal:a'::text,'${board}'::text,status
   FROM orgmaster_contract.fixture_withdrawal WHERE id::text=$1 AND $2='principal:a'
  $$;
  REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) TO projed_runtime_disposable`);
 async function fixture(id:string,removed=false){
  await admin.query(`INSERT INTO projed_core.board_invites(id,tenant_id,project_id,legacy_workspace_id,legacy_board_id,email,token_hash,default_role,status,invited_by,expires_at,accepted_at,
   external_inviter_principal_id,external_recipient_principal_id,external_recipient_user_id,external_access_revoked_at)
   VALUES($1,'12222222-2222-4222-8222-222222222222',$2,'ws-b','board-shared','a@example.invalid',$3,'member','accepted',$4,now()+interval '1 day',now(),
   'principal:b','principal:a',$5,CASE WHEN $6 THEN now() END)`,[id,board,sha256(id),manager.localUserId,member.localUserId,removed]);
  await admin.query("INSERT INTO orgmaster_contract.fixture_withdrawal VALUES($1,'ACTIVE')",[id]);
 }
 await fixture(old,true);await fixture(current);
 const list=async()=>{
  const response=await raw(b,'board-shared/invites','GET');assert.equal(response.status,200,JSON.stringify(response.body));
  return (response.body.data as Record<string,unknown>[]).filter(item=>item.withdrawalPending).map(item=>item.id).sort();
 };
 const start=notifications;
 assert.deepEqual(await list(),[old]);
 assert.ok([403,404].includes((await raw(a,'board-shared/invites','GET')).status));
 assert.ok([403,404].includes((await raw(a,'board-shared/invites/'+old)).status));
 assert.equal((await raw(b,'board-private/invites/'+old)).status,404);
 assert.equal((await raw(b,'board-shared/invites/'+current)).status,404);
 assert.equal((await raw(b,'board-shared/members/'+manager.localUserId)).status,403);
 assert.equal(notifications,start);
 rejectBeforeAccept=true;
 const removed=await raw(b,'board-shared/members/'+member.localUserId);
 assert.equal(removed.status,200,JSON.stringify(removed.body));assert.deepEqual(removed.body.pendingWithdrawals,[current]);
 assert.deepEqual(await list(),[current,old].sort());
 assert.equal((await raw(b,'board-shared/invites/'+old)).status,200);
 assert.ok(accepted.has(digest({action:'withdraw',requestId:old})));
 await admin.query("UPDATE orgmaster_contract.fixture_withdrawal SET status='WITHDRAWN' WHERE id=$1",[old]);
 assert.deepEqual(await list(),[current]);
 const scope={workspaceId:'ws-b',boardId:'board-shared'};
 await command(b,'invites.revoke',{...scope,id:current});
 assert.ok(accepted.has(digest({action:'withdraw',requestId:current})));
 await admin.query("UPDATE orgmaster_contract.fixture_withdrawal SET status='WITHDRAWN' WHERE id=$1",[current]);
 assert.deepEqual(await list(),[]);
 checks.push('manager-only-removed-qualification-list-exact-retry-no-other-board-no-live-invite');
 await admin.query(`INSERT INTO projed_core.project_members(tenant_id,project_id,user_id,role,member_email,member_display_name)
  VALUES('12222222-2222-4222-8222-222222222222',$1,$2,'member','a@example.invalid','A')`,[board,member.localUserId]);
 await admin.query("UPDATE projed_core.actor_scope_access SET active=true WHERE project_id=$1 AND local_user_id=$2",[board,member.localUserId]);
 const second=randomUUID();
 await fixture(other);await fixture(second);
 const op=randomUUID(),before=notifications;
 dropAck=true;
 const deleted=await command(b,'board_members.delete',{...scope,id:member.localUserId},op);
 assert.equal(object(deleted.body.externalPublication).state,'unknown');
 assert.deepEqual(new Set(object(deleted.body.externalPublication).requestIds as string[]),new Set([other,second]));
 for(const requestId of [other,second])assert.ok(accepted.has(digest({action:'withdraw',requestId})));
 assert.equal(object(object((await readback(b,op)).body.result).externalPublication).state,'confirmed');
 assert.equal(notifications,before+2);
 checks.push('ai-member-delete-exact-withdraw-lost-ack-owner-readback-no-repeat');
 }finally{await admin.end();}
 }catch(error){failures.push(error);console.error(error);}
 if(failures.length)throw new AggregateError(failures,'Independent effects scenarios failed');
 console.log(JSON.stringify({status:'PASS',checks,scope:'disposable real native HTTP/PG with existing byte-preserving storage fixture and native publisher fixture',
  productionOwnerReceiptReader:'NOT_CONFIGURED_NEEDS_OWNER_CONTRACT',actualProvider:'NOT_RUN',realUser:'NOT_RUN'}));
}finally{await server.shutdown();fake.clear();}
