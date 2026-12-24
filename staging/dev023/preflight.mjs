import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
import assert from 'node:assert/strict';
import {binding} from './staging/dev023/server.mjs';
import {prepareManagedDatabaseSession} from './dist-server/shared/dev139ManagedDatabase.mjs';
const rt='dev023-stg-projed-runtime@jenfu-platform-nonprod.iam',mg='dev023-stg-projed-migrator@jenfu-platform-nonprod.iam';
assert.equal(process.env.CLOUD_RUN_JOB,'projed-stg-migrate');
assert.equal(binding.iamLogins.runtime,rt);
assert.equal(binding.iamLogins.migrator,mg);
const proxy=spawn('/cloud-sql-proxy',['--private-ip','--auto-iam-authn','--address=127.0.0.1','--port=5432',binding.cloudSqlInstance],{stdio:'inherit'});
let client;
try{
 for(let i=0;i<15;i++){
  client=new pg.Client({host:'127.0.0.1',database:'jenfu_stg',port:5432,user:mg,connectionTimeoutMillis:7500});
  try{await client.connect();break;}catch(error){await client.end().catch(()=>{});if(error.code!=='ECONNREFUSED'||i===14)throw error;await wait(500);}
 }
 await client.query('BEGIN READ ONLY');
 await prepareManagedDatabaseSession(client,binding,'migrator');
 const rows=(await client.query(`SELECT
  to_regnamespace('projed_core') IS NULL AND to_regnamespace('projed_contract') IS NULL AS fresh,
  shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database')='JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C' AS marker,
  has_database_privilege('projed_owner_disposable',current_database(),'CREATE') AS owner_create,
  has_database_privilege(login,current_database(),'CONNECT') AS connect,
  NOT has_database_privilege(login,current_database(),'CREATE') AS no_create,
  NOT has_database_privilege(login,'jenfu_dev','CONNECT') AS no_dev
  FROM unnest($1::text[]) AS t(login)`,[[rt,mg]])).rows;
 await client.query('COMMIT');
 console.log(JSON.stringify({event:'STG_CHECK',rows}));
 assert(rows.length===2&&rows.every(r=>Object.values(r).every(v=>v===true)));
}catch(error){console.error('STG_CHECK_ERROR',error.code??error.name);process.exitCode=1;}
finally{await client?.end().catch(()=>{});proxy.kill('SIGTERM');}
