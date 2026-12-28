import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadRuntimeConfig,sha256} from '../../dist-server/server/config.js';
import {RuntimeDatabase} from '../../dist-server/server/db.js';
import {createKernelHttpServer} from '../../dist-server/server/http.js';
import {createRuntimeSessionAuth} from '../../dist-server/server/runtimeSessionAuth.js';
import {runtimeMigrationPolicy} from '../../dist-server/server/migrationCompatibility.js';
import {prepareManagedDatabaseSession} from '../../dist-server/shared/dev139ManagedDatabase.mjs';
import {applySourceMigrations} from '../../scripts/lib/dev139-apply-migrations.mjs';

import {mainOrigin as origin,quickOrigin} from './origins.mjs';
const platform='https://jenfu-platform-stg-1055054506544.asia-east1.run.app';
const dbUrl='postgresql://dev023-stg-projed-runtime%40jenfu-platform-nonprod.iam@127.0.0.1:5432/jenfu_stg';
const env={
 PROJED_ENV:'managed',PROJED_APP_ENTRY:'main',PROJED_RUNTIME_BINDING_FILE:'binding.json',
 PROJED_DATABASE_URL:dbUrl,PROJED_PUBLIC_APP_URL:origin,PROJED_MAIN_PUBLIC_ORIGIN:origin,PROJED_QUICK_PUBLIC_ORIGIN:quickOrigin,
 PROJED_SSO_BROKER_ORIGIN:platform,PROJED_AI_PLATFORM_ORIGIN:platform,
 PROJED_AI_ENABLED:'1',PORTAL_AI_ENVIRONMENT:'staging',
 PROJED_AI_PLATFORM_SERVICE_SUBJECT:'105366197582286091124',
 PROJED_AI_PLATFORM_SERVICE_EMAIL:'dev010-stg-platform-runtime@jenfu-platform-nonprod.iam.gserviceaccount.com',
};
Object.assign(process.env,env);
const config=loadRuntimeConfig({...env,PORT:process.env.PORT});
export const binding=config.binding;
assert.equal(binding.databaseName,'jenfu_stg');
assert.equal(binding.cloudSqlInstance,'jenfu-platform-nonprod:asia-east1:jenfu-platform-nonprod-pg');
assert.equal(config.profile.runtime.pool.max,2);
const migrations=config.profile.migrations.map(({version,path})=>{
 const sql=readFileSync(path,'utf8'),checksum=sha256(Buffer.from(sql));
 assert.equal(checksum,binding.migrationSha256[path]);
 return {version,sql,checksum};
});
assert.deepEqual(Object.keys(binding.migrationSha256).sort(),config.profile.migrations.map(m=>m.path).sort());
assert.equal(migrations.at(-1).version,'0070_external_withdrawal_receipt_v1');
export const currentCount=migrations.length,preReceiptCount=currentCount-1;
const expected=migrations.map(({version,checksum})=>({version,checksum}));

async function verifyLedger(client,phase){
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 try{
  await client.query('SET LOCAL ROLE projed_owner_disposable');
  const guard=(await client.query(`SELECT
    current_database()='jenfu_stg' AND shobj_description(oid,'pg_database')=
      'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C' AS target,
    EXISTS(SELECT FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator'
      AND NOT (rolcanlogin OR rolsuper OR rolbypassrls)) AS consumer,
    to_regnamespace('projed_core') IS NULL AND to_regnamespace('projed_contract') IS NULL AS fresh,
    has_database_privilege(current_user,current_database(),'CREATE') AS can_create
    FROM pg_database WHERE datname=current_database()`)).rows[0];
  assert(guard?.target,'STG_MARKER_REQUIRED');
  assert(guard.consumer,'STG_RECEIPT_CONSUMER_REQUIRED');
  if(phase==='before' && guard.fresh && guard.can_create){
   await client.query('COMMIT');
   return 0;
  }
  assert.equal(guard.can_create,phase==='bootstrap-result','STG_OWNER_NOT_SEALED');
  const ledger=await client.query('SELECT version,checksum FROM projed_core.schema_migrations ORDER BY version COLLATE "C"');
  assert(ledger.rowCount===currentCount||((phase==='before'||phase==='inspect')&&ledger.rowCount===preReceiptCount),'STG_LEDGER_LENGTH');
  assert.deepEqual(ledger.rows,expected.slice(0,ledger.rowCount).toSorted((a,b)=>a.version<b.version?-1:1),'STG_LEDGER_CONTENT_MISMATCH');
  const view='projed_contract.v_external_withdrawal_receipts_v1';
  const receipt=await client.query(`SELECT c.relkind='v' AND c.relowner=current_user::regrole
      AND 'security_barrier=true'=ANY(c.reloptions)
      AND (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
        WHERE attrelid=c.oid AND attnum>0 AND NOT attisdropped)=ARRAY['request_id']
      AND EXISTS(SELECT FROM pg_attribute WHERE attrelid=c.oid AND attname='request_id'
        AND atttypid='uuid'::regtype AND NOT attisdropped)
      AND has_schema_privilege('jenfu_orgmaster_migrator',c.relnamespace,'USAGE')
      AND has_table_privilege('jenfu_orgmaster_migrator',c.oid,'SELECT')
      AND NOT has_any_column_privilege('jenfu_orgmaster_migrator','projed_core.board_invites','SELECT')
      AND NOT has_any_column_privilege('projed_runtime_disposable',c.oid,'SELECT') AS valid
    FROM pg_class c WHERE c.oid=to_regclass($1)`,[view]);
  if(ledger.rowCount===preReceiptCount)assert.equal(receipt.rowCount,0,'STG_RECEIPT_AHEAD_OF_LEDGER');
  else assert(receipt.rows[0]?.valid,'STG_RECEIPT_CONTRACT_INVALID');
  await client.query('COMMIT');
  return ledger.rowCount;
 }catch(error){
  await client.query('ROLLBACK');
  throw error;
 }
}

// The read-only entry accepts only a sealed installation, never an empty bootstrap.
export async function inspect(client){
 await prepareManagedDatabaseSession(client,binding,'migrator');
 await client.query("SET lock_timeout='5s'");
 return verifyLedger(client,'inspect');
}

export async function migrate(client){
 await prepareManagedDatabaseSession(client,binding,'migrator');
 await client.query("SET lock_timeout='5s'");
 const lock="hashtextextended('projed:migration:dev139',0)";
 await client.query('SELECT pg_advisory_lock('+lock+')');
 try{
  const before=await verifyLedger(client,'before');
  await applySourceMigrations(client,migrations,config.profile.roles.owner);
  const count=await verifyLedger(client,before===0?'bootstrap-result':'after');
  console.log('STG migration ledger and receipt verified',count,before===0?'seal-required':'sealed');
 }finally{await client.query('SELECT pg_advisory_unlock('+lock+')');}
}

export async function start(){
 const database=new RuntimeDatabase(config);
 const auth=createRuntimeSessionAuth(config,database,env);
 assert.equal(auth.ai?.environment,'staging');
 await database.assertRuntimeBoundary(expected,runtimeMigrationPolicy(undefined,true));
 const http=createKernelHttpServer(config,database,expected,auth);
 const addr=await http.listen();
 console.log('STG ProJet ready',addr.port);
 return {http,addr};
}
