import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadRuntimeConfig,sha256} from '../../dist-server/server/config.js';
import {RuntimeDatabase} from '../../dist-server/server/db.js';
import {createKernelHttpServer} from '../../dist-server/server/http.js';
import {createRuntimeSessionAuth} from '../../dist-server/server/runtimeSessionAuth.js';
import {runtimeMigrationPolicy} from '../../dist-server/server/migrationCompatibility.js';
import {prepareManagedDatabaseSession} from '../../dist-server/shared/dev139ManagedDatabase.mjs';
import {applySourceMigrations} from '../../scripts/lib/dev139-apply-migrations.mjs';

const origin='https://projed-stg-1055054506544.asia-east1.run.app';
const platform='https://jenfu-platform-stg-1055054506544.asia-east1.run.app';
const dbUrl='postgresql://dev023-stg-projed-runtime%40jenfu-platform-nonprod.iam@127.0.0.1:5432/jenfu_stg';
const env={
 PROJED_ENV:'managed',PROJED_APP_ENTRY:'main',PROJED_RUNTIME_BINDING_FILE:'binding.json',
 PROJED_DATABASE_URL:dbUrl,PROJED_PUBLIC_APP_URL:origin,PROJED_MAIN_PUBLIC_ORIGIN:origin,
 PROJED_SSO_BROKER_ORIGIN:platform,PROJED_AI_PLATFORM_ORIGIN:platform,
 PROJED_AI_ENABLED:'1',PORTAL_AI_ENVIRONMENT:'staging',
 PROJED_AI_PLATFORM_SERVICE_SUBJECT:'105366197582286091124',
 PROJED_AI_PLATFORM_SERVICE_EMAIL:'dev010-stg-platform-runtime@jenfu-platform-nonprod.iam.gserviceaccount.com',
 PROJED_REMEMBERED_DEVICE_ENABLED:'false',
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
assert.equal(migrations.length,71);
const expected=migrations.map(({version,checksum})=>({version,checksum}));

export async function migrate(client){
 await prepareManagedDatabaseSession(client,binding,'migrator');
 await client.query("SET lock_timeout='5s'");
 await client.query("SELECT pg_advisory_lock(hashtextextended('projed:migration:dev139',0))");
 await applySourceMigrations(client,migrations,config.profile.roles.owner);
 await client.query('SET ROLE projed_owner_disposable');
 const result=await client.query('SELECT version,checksum FROM projed_core.schema_migrations ORDER BY version COLLATE "C"');
 assert.deepEqual(result.rows,expected.toSorted((a,b)=>a.version<b.version?-1:1));
 console.log('STG migration ledger verified',result.rowCount);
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
