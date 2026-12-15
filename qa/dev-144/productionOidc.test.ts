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
