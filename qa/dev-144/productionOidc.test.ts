import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,exportJWK,createLocalJWKSet,SignJWT} from 'jose';
import {verifyGoogleAiWorkload,createAiTransport} from '../../server/aiTransport.js';
import {productionAiEnvironment,PROJED_AI_PRODUCTION as pins} from '../../shared/projedAiDeployment.mjs';
import type {IncomingMessage} from 'node:http';

test('Google workload signature and exact production service pins, without Google/model calls',async()=>{
  const {privateKey,publicKey}=await generateKeyPair('RS256');
  const key={...await exportJWK(publicKey),kid:'isolated-test',alg:'RS256'};
  const resolver=createLocalJWKSet({keys:[key]});
  const env=Object.fromEntries(productionAiEnvironment('enabled').map(x=>[x.name,x.value]));
  const now=Math.floor(Date.now()/1000);
  const claims={iss:'https://accounts.google.com',sub:pins.platformSubject,aud:pins.origin,iat:now,exp:now+60,
    email:pins.platformEmail,email_verified:true};
  const sign=(patch:Record<string,unknown>={})=>new SignJWT({...claims,...patch}).setProtectedHeader({alg:'RS256',kid:key.kid}).sign(privateKey);
  await verifyGoogleAiWorkload(await sign(),resolver,env,pins.origin);
  for(const patch of [{iss:'https://untrusted.invalid'},{sub:'another-workload'},{email:'another@service.invalid'},
    {email_verified:false},{aud:pins.platformOrigin},{aud:[pins.origin,pins.platformOrigin]},
    {exp:now-10},{iat:now-3601,exp:now+60},{iat:undefined},{sub:undefined}]){
    await assert.rejects(verifyGoogleAiWorkload(await sign(patch),resolver,env,pins.origin));
  }
  const other=await generateKeyPair('RS256');
  const forged=await new SignJWT(claims).setProtectedHeader({alg:'RS256',kid:key.kid}).sign(other.privateKey);
  await assert.rejects(verifyGoogleAiWorkload(forged,resolver,env,pins.origin));
  const transport=createAiTransport(env,pins.origin);
  await assert.rejects(transport.verifyWorkload({headers:{authorization:'JenfuLocal never-production'},method:'POST',url:'/api/ai/v1/describe'} as IncomingMessage,'{}'),
    (e:unknown)=>typeof e==='object'&&e!==null&&'status'in e&&e.status===401);
});

test('invalid handoff is a refusal, not an outage',async t=>{
  const {generateKeyPairSync}=await import('node:crypto');
  const key=generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'}).toString();
  const transport=createAiTransport({PORTAL_AI_ENVIRONMENT:'local',PROJED_AI_PLATFORM_ORIGIN:'http://127.0.0.1:12023',
    JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:key},'http://127.0.0.1:12123');
  const send=t.mock.method(globalThis,'fetch');
  for(const [status,code,expected] of [[400,'invalid_grant',401],[400,'invalid_request',503],[503,'invalid_grant',503],[401,'unauthenticated',401]] as const){
    send.mock.mockImplementationOnce(async()=>Response.json({contractVersion:'jenfu.ai-app.v1',error:{code}},{status}));
    await assert.rejects(transport.exchange('invalid'),{status:expected,aiCode:expected===401?'unauthenticated':'source_unavailable'});
  }
  assert.equal(send.mock.callCount(),4);
});
