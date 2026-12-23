import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {sha256,type RuntimeConfig} from '../../server/config.js';
import {acceptedMigrationLedgers,migrationLedgerMatches,runtimeMigrationPolicy} from '../../server/migrationCompatibility.js';
import {productionAiEnvironment,PROJED_AI_PRODUCTION} from '../../shared/projedAiDeployment.mjs';

const profile=JSON.parse(readFileSync('config/dev-139/s3-managed.profile.json','utf8'));
const expected=profile.migrations.map(({version,path}:{version:string;path:string})=>({version,checksum:sha256(readFileSync(path))}));
const config={profile,binding:{migrationSha256:Object.fromEntries(profile.migrations.map(({path}:{path:string},i:number)=>[path,expected[i].checksum]))}} as RuntimeConfig;
test('only the explicitly AI-disabled binary accepts the complete pinned 61-row predecessor',()=>{
  const policy=runtimeMigrationPolicy({campaign:'normal',routes:[]},false);
  const accepted=acceptedMigrationLedgers(expected,config,policy);
  assert.deepEqual(accepted.map(x=>x.length),[72,71,70,68,61]);
  assert.deepEqual(acceptedMigrationLedgers(expected,config,'strict').map(x=>x.length),[72,71,70,68]);
  for(const n of [61,68,70,71,72])assert.equal(migrationLedgerMatches(expected.slice(0,n),accepted),true);
  for(const n of [59,60,62,63,64,65,66,67,69])assert.equal(migrationLedgerMatches(expected.slice(0,n),accepted),false);
  for(const enabled of [true,undefined])assert.equal(migrationLedgerMatches(expected.slice(0,61),acceptedMigrationLedgers(expected,config,runtimeMigrationPolicy(null,enabled))),false);
  const corrupt=structuredClone(expected);corrupt[60].checksum='0'.repeat(64);
  assert.equal(migrationLedgerMatches(corrupt.slice(0,61),accepted),false);
  assert.equal(acceptedMigrationLedgers(corrupt,config,policy).length,1);
  const duplicate=[...expected.slice(0,60),expected[59]];
  assert.equal(migrationLedgerMatches(duplicate,accepted),false);
});
test('formal flags contain only existing workload pins, with no local key/provider fallback',()=>{
  const flags=productionAiEnvironment('enabled');
  const env=Object.fromEntries(flags.map(x=>[x.name,x.value]));
  assert.equal(env.PROJED_AI_ENABLED,'1');
  assert.equal(env.PORTAL_AI_ENVIRONMENT,'production');
  assert.equal(env.PROJED_AI_PLATFORM_ORIGIN,PROJED_AI_PRODUCTION.platformOrigin);
  assert.equal(env.PROJED_AI_PLATFORM_SERVICE_SUBJECT,'101029748006912113815');
  assert.equal(flags.some(x=>/LOCAL|KEY|GEMINI|VERTEX|MODEL/.test(x.name)),false);
  assert.equal(productionAiEnvironment('disabled').find(x=>x.name==='PROJED_AI_ENABLED')?.value,'0');
  assert.throws(()=>productionAiEnvironment('local'));
});
