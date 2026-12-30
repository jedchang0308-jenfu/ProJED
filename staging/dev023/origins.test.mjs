import assert from 'node:assert/strict';
import test from 'node:test';
import {mainOrigin,quickOrigin,stagingSettings} from './origins.mjs';

test('STG main, quick and AI share the intended broker and keep separate sites',()=>{
 const env=stagingSettings({});
 assert.equal(env.PROJED_MAIN_PUBLIC_ORIGIN,mainOrigin);
 assert.equal(env.PROJED_PUBLIC_APP_URL,mainOrigin);
 assert.equal(env.PROJED_QUICK_PUBLIC_ORIGIN,quickOrigin);
 assert.notEqual(mainOrigin,quickOrigin);
 assert.equal(env.PROJED_SSO_BROKER_ORIGIN,'https://jenfu-platform-stg-1055054506544.asia-east1.run.app');
 assert.equal(env.PROJED_AI_PLATFORM_ORIGIN,env.PROJED_SSO_BROKER_ORIGIN);
 assert.equal(env.PORTAL_AI_ENVIRONMENT,'staging');
 assert.equal(env.PROJED_AI_ENABLED,'1');
 assert.equal(env.PROJED_APP_ENTRY,'main');
 assert.equal(env.PROJED_ENV,'managed');
});
test('all STG settings reject conflicting aliases without exposing values or mutating inputs',()=>{
 const env=stagingSettings({});
 for(const key of Object.keys(env)){
  const alias=key.replace(/^PROJED_/,'PROJET_');
  const both={...env,[alias]:env[key]};
  assert.deepEqual(stagingSettings(both),env);
  for(const name of new Set([key,alias])){
   for(const value of ['','wrong-private-value']){
    const input=Object.freeze({...both,[name]:value});
    assert.throws(()=>stagingSettings(input),{message:'STG_SETTING_CONFLICT:'+name});
   }
  }
 }
});
