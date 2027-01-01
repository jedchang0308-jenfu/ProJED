import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadRuntimeConfig,sha256,type RuntimeConfig} from '../../server/config.js';
import {RuntimeDatabase} from '../../server/db.js';
import {runtimeMigrationPolicy} from '../../server/migrationCompatibility.js';

export async function verifyAiRecoveryPostgres(database:RuntimeDatabase,config:RuntimeConfig,count:61|71|72|73|74){
  assert.equal(config.env,'disposable');assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
  const expected=config.profile.migrations.map(m=>({version:m.version,checksum:sha256(readFileSync(m.path))}));
  const lease=await database.checkout();
  try {assert.equal(Number((await lease.client.query('SELECT count(*) AS n FROM projed_core.schema_migrations')).rows[0].n),count);}
  finally{lease.release();}
  const off=runtimeMigrationPolicy(null,false),on=runtimeMigrationPolicy(null,true);
  await database.assertRuntimeBoundary(expected,off);assert.equal(await database.readiness(expected,off),true);
  if(count===61){
    await assert.rejects(database.assertRuntimeBoundary(expected,on),{code:'DB_BOUNDARY_INVALID'});
    assert.equal(await database.readiness(expected,on),false);
  }else{await database.assertRuntimeBoundary(expected,on);assert.equal(await database.readiness(expected,on),true);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const config=loadRuntimeConfig(),database=new RuntimeDatabase(config);
 try{await verifyAiRecoveryPostgres(database,config,74);console.log(JSON.stringify({status:'PASS',checks:['real-74-ai-enabled-and-disabled-runtime-boundary-readiness']}));}
 finally{await database.end();}
}
