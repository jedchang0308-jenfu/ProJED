import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {applySourceMigrations} from '../../scripts/lib/dev139-apply-migrations.mjs';
assert.equal(process.env.GITHUB_ACTIONS,'true');
const port=Number(process.env.TEST_PG_PORT);
assert(Number.isInteger(port)&&port>1024&&port<=65535);
const admin=database=>new pg.Client({host:'127.0.0.1',port,user:'postgres',database,password:'isolated-ci-only'});
const init=admin('postgres');
await init.connect();
await init.query('CREATE DATABASE jenfu_dev');
await init.query('REVOKE CONNECT ON DATABASE jenfu_dev FROM PUBLIC');
await init.query('CREATE DATABASE jenfu_stg');
await init.query('REVOKE CONNECT ON DATABASE jenfu_stg FROM PUBLIC');
await init.query('CREATE ROLE cloudsqliamserviceaccount NOLOGIN');
const runtime='dev023-stg-projed-runtime@jenfu-platform-nonprod.iam';
const migrator='dev023-stg-projed-migrator@jenfu-platform-nonprod.iam';
for(const user of [runtime,migrator])await init.query('CREATE ROLE "' + user + '" LOGIN IN ROLE cloudsqliamserviceaccount');
const bootstrap=readFileSync('staging/dev023/bootstrap.sql','utf8');
await assert.rejects(init.query(bootstrap),/unexpected target/);
await init.end();
const db=admin('jenfu_stg');
await db.connect();
try {
  await db.query(bootstrap);
  await db.query(bootstrap);
  const profile=JSON.parse(readFileSync('config/dev-139/s3-managed.profile.json'));
  const migrations=profile.migrations.map(({version,path})=>{
    const sql=readFileSync(path,'utf8');
    return {version,sql,checksum:createHash('sha256').update(sql).digest('hex')};
  });
  assert.equal(migrations.length,71);
  assert.equal(migrations.at(-1).checksum,'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
  for(let round=0;round<2;round++){
    await db.query('SET SESSION AUTHORIZATION "' + migrator + '"');
    await db.query('SET ROLE projed_migrator_disposable');
    await db.query("SELECT pg_advisory_lock(hashtextextended('projed:migration:dev139',0))");
    await applySourceMigrations(db,migrations,'projed_owner_disposable');
    await db.query('SELECT pg_advisory_unlock_all()');
    await db.query('RESET SESSION AUTHORIZATION');
    await db.query(readFileSync('staging/dev023/seal.sql','utf8'));
    await db.query(bootstrap);
  }
  await db.query('SET SESSION AUTHORIZATION "' + runtime + '"');
  await db.query('SET ROLE projed_runtime_disposable');
  assert.equal((await db.query('SELECT version FROM projed_core.schema_migrations')).rowCount,71);
  assert.equal((await db.query("SELECT has_database_privilege(current_user,current_database(),'CREATE') AS allowed")).rows[0].allowed,false);
  await assert.rejects(db.query('SET ROLE projed_owner_disposable'),{code:'42501'});
  console.log('PASS STG bootstrap, 71 migrations, sealed replay, runtime and isolation');
}finally {await db.end();}

const creds={host:'127.0.0.1',database:'jenfu_stg',port,password:'isolated-ci-only'};
const owner=admin('jenfu_stg');
await owner.connect();
for(const user of [runtime,migrator])await owner.query('ALTER ROLE "' + user + '" PASSWORD \'isolated-ci-only\'');
await owner.end();
const {start,migrate}=await import('./server.mjs');
const client=new pg.Client({...creds,user:migrator});
await client.connect();
try{await migrate(client);}finally{await client.end();}
process.env.PGPASSWORD=creds.password;
const {http,addr}=await start();
try{
 const origin='http://127.0.0.1:'+addr.port;
 assert.equal((await fetch(origin+'/health/ready')).status,200);
 assert.equal((await fetch(origin+'/api/ai/v1/describe',{method:'POST',body:'{}',headers:{'content-type':'application/json'}})).status,401);
 console.log('PASS STG managed app startup, readiness and workload rejection');
}finally{await http.shutdown();}
