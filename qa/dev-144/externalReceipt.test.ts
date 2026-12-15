import assert from 'node:assert/strict';
import test from 'node:test';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createExternalInvitationPublisher,createExternalInvitationReceiptReader,EXTERNAL_QUALIFICATION_VERSION} from '../../server/externalBoardInvites.js';
import {verifyLocalAiRequest} from '../../vendor/ai-app-v1/local-workload.mjs';

const origin='http://localhost:12123',path='/api/internal/projed-external-requests/v1';
const notification={action:'withdraw' as const,requestId:randomUUID()};
test('native local publisher/readback sign exact original notification to one canonical owner origin with no OIDC fallback',async()=>{
 const key=generateKeyPairSync('ed25519'),privateKey=key.privateKey.export({type:'pkcs8',format:'pem'}).toString(),publicKey=key.publicKey.export({type:'spki',format:'pem'}).toString();
 const env={PORTAL_AI_ENVIRONMENT:'local',PROJED_EXTERNAL_INVITATION_ORIGIN:origin,JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:privateKey};
 const seen:string[]=[];
 const token=async()=>{throw Error('Local request must never call formal identity provider');};
 const fetcher:typeof fetch=async(url,options)=>{
  const target=new URL(String(url));assert.equal(target.origin,origin);seen.push(target.pathname);
  assert.equal(options?.redirect,'error');assert.equal(options?.credentials,'omit');assert.equal(options?.method,'POST');
  const body=String(options?.body);assert.deepEqual(JSON.parse(body),{contractVersion:EXTERNAL_QUALIFICATION_VERSION,...notification});
  const header=new Headers(options?.headers).get('authorization')!;assert.ok(header.startsWith('JenfuLocal '));
  verifyLocalAiRequest({proof:header.slice(11),publicKey,subject:'projed',audience:origin,method:'POST',url:target.href,body});
  return target.pathname===path?new Response(null,{status:204}):Response.json({contractVersion:EXTERNAL_QUALIFICATION_VERSION,...notification,state:'received',evidenceId:'stable-native-fixture-receipt',evidenceKind:'irreversible_withdrawal',notificationSha256:'a'.repeat(64)});
 };
 await createExternalInvitationPublisher(token,fetcher,env)(notification);
 const reader=createExternalInvitationReceiptReader(token,fetcher,env);
 assert.deepEqual(await reader(notification),{state:'received',evidenceId:'stable-native-fixture-receipt',evidenceKind:'irreversible_withdrawal',notificationSha256:'a'.repeat(64)});
 assert.deepEqual(seen,[path,path+'/readback']);
});
test('local transport rejects missing/arbitrary/nonlocal origins or managed environment before sending',()=>{
 const fetcher:typeof fetch=async()=>{throw Error('Must not send');},token=async()=>{throw Error('Must not obtain credential');};
 for(const env of [
  {PORTAL_AI_ENVIRONMENT:'local'},
  {PORTAL_AI_ENVIRONMENT:'local',PROJED_EXTERNAL_INVITATION_ORIGIN:'https://orgmaster-prod-9536592944.asia-east1.run.app'},
  {PORTAL_AI_ENVIRONMENT:'local',PROJED_EXTERNAL_INVITATION_ORIGIN:'http://127.0.0.1:12123',JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:'x'},
  {PORTAL_AI_ENVIRONMENT:'local',PROJED_EXTERNAL_INVITATION_ORIGIN:origin,JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:'x',K_SERVICE:'managed'},
  {PROJED_EXTERNAL_INVITATION_ORIGIN:'https://unregistered.example.invalid'},
 ])assert.throws(()=>createExternalInvitationReceiptReader(token,fetcher,env));
});
test('production native receipt reader preserves original OIDC audience and accepts only exact received evidence',async()=>{
 const prod='https://orgmaster-prod-9536592944.asia-east1.run.app';let calls=0;
 const token=async(audience:string)=>{assert.equal(audience,prod);return 'isolated-test-identity';};
 const good={contractVersion:EXTERNAL_QUALIFICATION_VERSION,...notification,state:'received',evidenceId:'evidence-native-1',evidenceKind:'irreversible_withdrawal',notificationSha256:'a'.repeat(64)};
 const reader=createExternalInvitationReceiptReader(token,async(url,options)=>{
  calls++;assert.equal(String(url),prod+path+'/readback');assert.equal(new Headers(options?.headers).get('authorization'),'Bearer isolated-test-identity');
  return Response.json(good);
 });
 assert.equal((await reader(notification)).state,'received');assert.equal(calls,1);
 for(const patch of [{state:'unknown'},{state:'not_sent'},{requestId:randomUUID()},{action:'submit'},{contractVersion:'other'},{evidenceId:''},{evidenceKind:'unsafe\nkind'},{notificationSha256:''},{notificationSha256:undefined}]){
  const invalid=createExternalInvitationReceiptReader(token,async()=>Response.json({...good,...patch}));assert.deepEqual(await invalid(notification),{state:'unknown'});
 }
 for(const fetcher of [async()=>new Response(null,{status:404}),async()=>{throw Error('Private transport details');},async()=>new Response('x'.repeat(20000))]){
  assert.deepEqual(await createExternalInvitationReceiptReader(token,fetcher)(notification),{state:'unknown'});
 }
});
