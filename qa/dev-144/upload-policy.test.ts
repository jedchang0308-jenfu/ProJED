import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {executeAiMeetingUpload} from '../../server/aiMeetingUpload.js';
import {MeetingUploadRepository} from '../../server/meetingUpload.js';
import type {ActorQueryPort} from '../../server/actorTransaction.js';
import {AiError,object} from '../../server/aiContract.js';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createAiHttpDispatcher,type AiHttpOptions} from '../../server/aiHttp.js';
import type {RuntimeConfig} from '../../server/config.js';
import type {RuntimeDatabase} from '../../server/db.js';
import type {MeetingAudioStorage} from '../../server/meetingAudioStorage.js';

const captureId=randomUUID(),recordId=randomUUID();
const input=(kind:string)=>({operation:'complete-upload',captureId,expectedSourceVersion:1,audioManifestHash:'a',pointerManifestHash:'p',sourceCompleteness:kind,audioManifest:kind==='complete'?[{segmentIndex:0,epoch:0,bytes:1,startOffsetMs:0,endOffsetMs:1,overlapMs:0,gapBeforeMs:0,mime:'audio/webm',sha256:'a'.repeat(64),objectPath:'synthetic-not-uploaded'}]:[]});
test('explicit null never falls back and preserves native ASR qualification refusal',async()=>{
 await assert.rejects(executeAiMeetingUpload({} as ActorQueryPort,input('missing'),null),error=>error instanceof Error&&'code' in error&&error.code==='ASR_PROVIDER_UNQUALIFIED');
});
test('default and qualified upload modes cannot enter paid complete SQL after original native authority check',async()=>{
 let queries=0,authority=0,execute=0;
 const port={query:async()=>{queries++;return {rows:[{record_id:recordId}]};},authorizeMeetingCaptureMutation:async(r:string,c:string)=>{assert.equal(r,recordId);assert.equal(c,captureId);authority++;}} as unknown as ActorQueryPort;
 class QualifiedSpy extends MeetingUploadRepository{constructor(){super({cloudSpeech:true});}override async execute(){execute++;throw Error('Paid SQL must never run');}}
 for(const repo of [undefined,new QualifiedSpy()])await assert.rejects(executeAiMeetingUpload(port,input('complete'),repo),error=>error instanceof AiError&&error.aiCode==='not_onboarded'&&error.status===409&&error.retryable===false);
 assert.equal(queries,2);assert.equal(authority,2);assert.equal(execute,0);
});

test('real HTTP dispatcher preserves hard-refusal 409/false, native null 503 and private-resource 404',async()=>{
 // Socket/dispatcher mapping only: SQL and admitted identity are explicit test
 // doubles. Real PG effects and authorization remain in the prior PG receipts.
 const statements:string[]=[];
 let visible=true;
 const database={checkout:async()=>({release:()=>{},client:{query:async(sql:string)=>{
  statements.push(sql);
  if(sql.includes('actor_context_valid_v1'))return {rows:[{valid:true}]};
  if(sql.startsWith('SELECT record_id::text'))return {rows:visible?[{record_id:recordId}]:[]};
  if(sql.includes('actor_can_write_record_v1'))return {rows:[{allowed:true}]};
  return {rows:[],rowCount:0};
 }}})} as unknown as RuntimeDatabase;
 const config={env:'disposable',profile:{runtime:{timeouts:{transactionMillis:5000,statementMillis:1000,lockMillis:1000,idleInTransactionMillis:1000}}}} as RuntimeConfig;
 const actor={principalId:'synthetic-http-only',localUserId:randomUUID(),contextId:randomUUID(),entry:'main',accountGuardRevision:'1',expiresAtMs:Date.now()+60000};
 const options={environment:'local',origin:'http://localhost',verifyWorkload:async()=>{},exchange:async()=>{throw Error('No admission');},sessions:{resolve:async()=>actor}} as unknown as AiHttpOptions;
 let dispatch=createAiHttpDispatcher(config,database,options,{} as MeetingAudioStorage);
 const server=createServer(async(req,res)=>{
  const result=await dispatch(req,String(req.headers['x-request-id']));
  res.writeHead(result.status??404,{'content-type':'application/json'});res.end(JSON.stringify(result.body));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const address=server.address();assert.ok(address&&typeof address!=='string');
  const invoke=async()=>{const requestId=randomUUID(),operationId=randomUUID();const r=await fetch(`http://127.0.0.1:${address.port}/api/ai/v1/invoke`,{method:'POST',headers:{'content-type':'application/json','x-request-id':requestId},body:JSON.stringify({contractVersion:'jenfu.ai-app.v1',requestId,operationId,operation:'meeting.audio.complete_upload',input:{value:input('complete')}})});return {status:r.status,body:await r.json()};};
  const refused=await invoke();assert.equal(refused.status,409);assert.equal(object(object(refused.body).error).code,'not_onboarded');assert.equal(object(object(refused.body).error).retryable,false);
  assert.ok(statements.some(sql=>sql.includes('actor_can_write_record_v1')));
  assert.ok(!statements.some(sql=>/complete_meeting_upload_v1|INSERT INTO/i.test(sql)));
  visible=false;const hidden=await invoke();assert.equal(hidden.status,404);assert.equal(object(object(hidden.body).error).code,'not_found');
  dispatch=createAiHttpDispatcher(config,database,options,{} as MeetingAudioStorage,{uploads:null});
  const unqualified=await invoke();assert.equal(unqualified.status,503);assert.equal(object(object(unqualified.body).error).code,'source_unavailable');
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
