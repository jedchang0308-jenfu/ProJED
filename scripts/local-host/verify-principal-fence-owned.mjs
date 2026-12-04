import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
const root=resolve('output/local-host');mkdirSync(root,{recursive:true});
let postgresBin=process.env.PGBIN?.trim()||process.env.PROJED_LOCAL_POSTGRES_BIN?.trim();
if(!postgresBin){
 try{postgresBin=dirname(execFileSync('where.exe',['initdb.exe'],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']}).split(/\r?\n/).find(Boolean));}
 catch{postgresBin='C:/Program Files/PostgreSQL/18/bin';}
}
const env={...process.env,NODE_ENV:'development',PROJED_LOCAL_PORT:'22441',PROJED_LOCAL_DATA_ROOT:resolve('output/local-host/ci-principal-fence-data'),
 PROJED_LOCAL_POSTGRES_BIN:postgresBin};
for(const key of ['PROJED_LOCAL_RUNTIME_ENV_FILE','PROJED_LOCAL_DATA_SERVICE_BINDING','PROJED_LOCAL_DATA_SERVICE_CLI',
 'PROJED_LOCAL_PORTAL_BINDING','PROJED_LOCAL_ACCOUNT_BINDING'])delete env[key];
// Only this entry owns the standalone runtime/provider; never stop an existing listener.
const host=spawn(process.execPath,['--import','tsx','scripts/local-host/main.ts'],{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
let log='';host.stdout.on('data',data=>{log+=data;});host.stderr.on('data',data=>{log+=data;});
let passed=false;
try {
 for(let i=0;i<180&&!log.includes('local-host-ready');i++){if(host.exitCode!==null)throw Error('Task host exited before ready');await wait(250);}
 assert.ok(log.includes('local-host-ready'),'Task-owned host did not become ready');
 const verifier=spawn(process.execPath,['--import','tsx','scripts/local-host/verify-principal-fence.mjs'],{env,windowsHide:true,stdio:'inherit'});
 const code=await new Promise((done,reject)=>{verifier.once('exit',done);verifier.once('error',reject);});
 assert.equal(code,0,'Principal fence verifier failed');passed=true;
} finally {
 if(host.exitCode===null){host.stdin.write('stop\n');await Promise.race([new Promise(done=>host.once('exit',done)),wait(10000)]);}
 writeFileSync(root+'/principal-fence-owned-runtime.log',log);
 assert.notEqual(host.exitCode,null,'Task-owned host must stop normally');
 assert.ok(log.includes('"databaseStopped":true'),'Last task-owned provider must stop');
 writeFileSync(root+'/principal-fence-owned.json',JSON.stringify({status:passed?'PASS':'FAIL',entry:'npm run local:host',runtimeStopped:true,databaseStopped:true,
  scope:'task-owned isolated synthetic authority plus native PostgreSQL/HTTP; no actual Google proof'},null,2));
}
