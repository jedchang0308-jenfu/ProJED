import {mainOrigin as app,quickOrigin} from './origins.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {request} from 'node:http';
import {buildSync} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {rememberedDeviceEnabled} from '../../src/services/sessionPolicy.ts';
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
const fixtureOid=async client=>(await client.query("SELECT oid FROM pg_database WHERE datname='jenfu_stg'")).rows[0].oid;
const upgradedOid=await fixtureOid(init);
await init.query('REVOKE CONNECT ON DATABASE jenfu_stg FROM PUBLIC');
await init.query('CREATE ROLE cloudsqliamserviceaccount NOLOGIN');
await init.query("COMMENT ON DATABASE jenfu_stg IS 'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C'");
const runtime='dev023-stg-projed-runtime@jenfu-platform-nonprod.iam';
const migrator='dev023-stg-projed-migrator@jenfu-platform-nonprod.iam';
for(const user of [runtime,migrator])await init.query('CREATE ROLE "' + user + '" LOGIN IN ROLE cloudsqliamserviceaccount');
const bootstrap=readFileSync('staging/dev023/bootstrap.sql','utf8');
await assert.rejects(init.query(bootstrap),/unexpected target/);
await init.end();
const creds={host:'127.0.0.1',database:'jenfu_stg',port,password:'isolated-ci-only'};
const {start,migrate,inspect,currentCount,preReceiptCount}=await import('./server.mjs');
process.env.PGPASSWORD=creds.password;
async function asMigrator(action){
 const client=new pg.Client({...creds,user:migrator});
 await client.connect();
 try{return await action(client);}finally{await client.end();}
}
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
  assert.equal(migrations.length,currentCount);
  assert.equal(migrations.at(-4).checksum,'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
  assert.equal(migrations.at(-1).checksum,'0792b3b265046d0e75dddf851387a6279ca15cc3abac5eca0f36d56014fc9812');
  assert.equal(migrations.at(-2).checksum,'7feacada9deb1ec0dedca5fab8bde4bf9823e47ea35ff4fdc1aac821f1c79cee');
  assert.equal(migrations.at(-3).checksum,'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7');
  for(let round=0;round<2;round++){
    await db.query('SET SESSION AUTHORIZATION "' + migrator + '"');
    await db.query('SET ROLE projed_migrator_disposable');
    await db.query("SELECT pg_advisory_lock(hashtextextended('projed:migration:dev139',0))");
    await applySourceMigrations(db,round===0?migrations.slice(0,preReceiptCount):migrations,'projed_owner_disposable');
    await db.query('SELECT pg_advisory_unlock_all()');
    await db.query('RESET SESSION AUTHORIZATION');
    await db.query(readFileSync('staging/dev023/seal.sql','utf8'));
    await db.query(bootstrap);
    if(round===0){
      for(const user of [runtime,migrator])await db.query('ALTER ROLE "' + user + '" PASSWORD \'isolated-ci-only\'');
      const ledgerSize=async()=> (await db.query('SELECT version FROM projed_core.schema_migrations')).rowCount;
      assert.equal(await ledgerSize(),preReceiptCount);
      await assert.rejects(asMigrator(migrate),/STG_RECEIPT_CONSUMER_REQUIRED/);
      assert.equal(await ledgerSize(),preReceiptCount);
      await db.query('CREATE ROLE jenfu_orgmaster_migrator NOLOGIN');
      assert.equal(await asMigrator(inspect),preReceiptCount);
      const bridge=await start();
      try{
        const url='http://127.0.0.1:'+bridge.addr.port;
        const check=async()=>{
          assert.equal((await fetch(url+'/health/ready')).status,200);
          assert.equal((await fetch(url+'/api/ai/v1/describe',{headers:{'x-request-id':crypto.randomUUID()}})).status,401);
        };
        await check();
        await asMigrator(migrate);
        assert.equal(await asMigrator(inspect),currentCount);
        await check();
        const view='projed_contract.v_external_withdrawal_receipts_v1';
        await db.query('REVOKE SELECT ON '+view+' FROM jenfu_orgmaster_migrator');
        await assert.rejects(asMigrator(inspect),/STG_RECEIPT_CONTRACT_INVALID/);
        await assert.rejects(asMigrator(migrate),/STG_RECEIPT_CONTRACT_INVALID/);
        assert.equal(await ledgerSize(),currentCount);
        await db.query('GRANT SELECT ON '+view+' TO jenfu_orgmaster_migrator');
        assert.equal(await asMigrator(inspect),currentCount);
        await db.query('GRANT SELECT ON '+view+' TO projed_runtime_disposable');
        await assert.rejects(asMigrator(inspect),/STG_RECEIPT_CONTRACT_INVALID/);
        await db.query('REVOKE SELECT ON '+view+' FROM projed_runtime_disposable');
        await db.query('GRANT SELECT(id) ON projed_core.board_invites TO jenfu_orgmaster_migrator');
        await assert.rejects(asMigrator(inspect),/STG_RECEIPT_CONTRACT_INVALID/);
        await db.query('REVOKE SELECT(id) ON projed_core.board_invites FROM jenfu_orgmaster_migrator');
        assert.equal(await asMigrator(inspect),currentCount);
        console.log('PASS sealed pre-receipt to current same process, missing consumer, lost grant and excess access denied');
      }finally{await bridge.http.shutdown();}
    }
  }
  await db.query('SET ROLE jenfu_orgmaster_migrator');
  const receipts=await db.query('SELECT * FROM projed_contract.v_external_withdrawal_receipts_v1');
  assert.deepEqual(receipts.fields.map(field=>field.name),['request_id']);
  assert.equal(receipts.rowCount,0);
  await db.query('RESET ROLE');
  assert.equal((await db.query("SELECT has_table_privilege('projed_runtime_disposable','projed_contract.v_external_withdrawal_receipts_v1','SELECT') AS allowed")).rows[0].allowed,false);
  await db.query('SET SESSION AUTHORIZATION "' + runtime + '"');
  await db.query('SET ROLE projed_runtime_disposable');
  assert.equal((await db.query('SELECT version FROM projed_core.schema_migrations')).rowCount,currentCount);
  assert.equal((await db.query("SELECT has_database_privilege(current_user,current_database(),'CREATE') AS allowed")).rows[0].allowed,false);
  await assert.rejects(db.query('SET ROLE projed_owner_disposable'),{code:'42501'});
  console.log('PASS STG bootstrap, complete manifest, sealed replay, runtime and isolation');
}finally {await db.end();}

await asMigrator(migrate);
const {http,addr}=await start();
try{
 const origin='http://127.0.0.1:'+addr.port;
 assert.equal((await fetch(origin+'/health/ready')).status,200);
 assert.equal((await fetch(origin+'/api/ai/v1/describe',{headers:{'x-request-id':crypto.randomUUID()}})).status,401);
 // Only use the isolated server and database. Never visit the returned SSO URL.
 assert.notEqual(app,quickOrigin);
 const portal='https://jenfu-platform-stg-1055054506544.asia-east1.run.app';
 const login=(entry,rememberDevice,hostOrigin)=>new Promise((resolve,reject)=>{
   const payload={entry,returnPath:entry==='main'?'/?boardInviteToken=synthetic-invite':'/quick-task/',
     ...(rememberDevice?{rememberDevice:true}:{})};
   const req=request(origin+'/api/v1/session/login',{method:'POST',headers:{
     host:new URL(hostOrigin).host,origin:hostOrigin,'content-type':'application/json'}},res=>{
     let body='';
     res.setEncoding('utf8').on('data',part=>{body+=part;}).on('end',()=>resolve({status:res.statusCode,body}));
     res.on('error',reject);
   });
   req.on('error',reject).end(JSON.stringify(payload));
 });
 assert.equal(rememberedDeviceEnabled,true);
 const code=buildSync({entryPoints:['src/services/platformLogout.ts'],bundle:true,write:false,
   format:'iife',globalName:'linked',define:{'import.meta.env.DEV':'false'}}).outputFiles[0].text;
 const window={location:{origin:app}};
 const linked=runInNewContext(code+';linked',{window});
 assert.equal(linked.isLinkedPortal(),true);
 assert.equal(new URL(linked.agentSettingsUrls().manage).origin,portal);
 window.location.origin=quickOrigin;
 assert.equal(linked.isLinkedPortal(),true);
 const links=buildSync({entryPoints:['src/features/quickTaskCapture/origins.ts'],bundle:true,write:false,format:'iife',globalName:'links'}).outputFiles[0].text;
 const nav=runInNewContext(links+';links');
 assert.equal(nav.getQuickCaptureUrl(app),quickOrigin+'/quick-task/');
 assert.equal(nav.getMainInstallUrl(quickOrigin),app+'/');
 assert.equal(nav.isQuickProductionOrigin(app),false);
 assert.equal(nav.isMainProductionOrigin(quickOrigin),false);
 window.location.origin=app+'.invalid';
 assert.equal(linked.isLinkedPortal(),false);
 for(const entry of ['main','quick']) for(const remember of [true,false]){
   const host=entry==='quick'?quickOrigin:app;
   assert.equal((await login(entry,remember,entry==='quick'?app:quickOrigin)).status,403);
   const result=await login(entry,remember,host);
   assert.equal(result.status,200);
   const sso=new URL(JSON.parse(result.body).data.authorizationUrl);
   assert.equal(sso.origin+sso.pathname,portal+'/api/sso/authorize');
   assert.equal(sso.searchParams.get('client_id'),'projed');
   assert.equal(sso.searchParams.get('redirect_uri'),host+'/api/auth/jenfu-sso/callback');
   assert(!sso.href.includes('synthetic-invite'));
 }
 console.log('PASS STG managed app startup, readiness, workload rejection and Main/Quick login intents');
}finally{await http.shutdown();}

// Keep the upgraded database intact for the rest of this disposable CI job.
// Only rename the exact fixture created above, after the kernel has shut down.
const cluster=admin('postgres');
await cluster.connect();
try{
 assert.equal(await fixtureOid(cluster),upgradedOid);
 await cluster.query('ALTER DATABASE jenfu_stg RENAME TO dev023_ci_upgraded');
 await cluster.query('CREATE DATABASE jenfu_stg');
 assert.notEqual(await fixtureOid(cluster),upgradedOid);
 await cluster.query('REVOKE CONNECT ON DATABASE jenfu_stg FROM PUBLIC');
}finally{await cluster.end();}
const fresh=admin('jenfu_stg');
await fresh.connect();
try{
 await fresh.query(bootstrap);
 await assert.rejects(asMigrator(migrate),/STG_MARKER_REQUIRED/);
 assert.equal((await fresh.query("SELECT to_regnamespace('projed_core') AS schema")).rows[0].schema,null);
 await fresh.query("COMMENT ON DATABASE jenfu_stg IS 'JENFU_ENVIRONMENT=staging;DEV=DEV-010;SLICE=N1C'");
 await asMigrator(migrate);
 await assert.rejects(asMigrator(inspect),/STG_OWNER_NOT_SEALED/);
 await assert.rejects(asMigrator(migrate),/STG_OWNER_NOT_SEALED/);
 await fresh.query(readFileSync('staging/dev023/seal.sql','utf8'));
 assert.equal(await asMigrator(inspect),currentCount);
 await asMigrator(migrate);
 console.log('PASS fresh manifest, missing marker and unsealed replay denied, sealed replay verified');
}finally{await fresh.end();}
