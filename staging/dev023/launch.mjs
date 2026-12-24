import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {createConnection} from 'node:net';
import pg from 'pg';
import {binding,inspect,migrate,start} from './server.mjs';

const readOnly=process.argv[2]==='inspect';
const job=readOnly||process.argv[2]==='migrate';
let proxy,http,closing=false;
async function stop(code){
 if(closing)return;
 closing=true;
 setTimeout(()=>process.exit(1),8500).unref();
 try{await http?.shutdown();}finally{proxy?.kill('SIGTERM');process.exitCode=code;}
}
async function metadata(path){
 const res=await fetch('http://metadata.google.internal/computeMetadata/v1/'+path,{
  headers:{'Metadata-Flavor':'Google'},redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!res.ok||res.headers.get('Metadata-Flavor')!=='Google')throw Error('No cloud identity');
 return (await res.text()).trim();
}
try{
 const login=binding.iamLogins[job?'migrator':'runtime'];
 if(await metadata('project/project-id')!=='jenfu-platform-nonprod'||
    await metadata('instance/service-accounts/default/email')!==login+'.gserviceaccount.com'||
    (job?process.env.CLOUD_RUN_JOB!=='projed-stg-migrate':process.env.K_SERVICE!=='projed-stg'))throw Error('Target mismatch');
 proxy=spawn('/cloud-sql-proxy',['--private-ip','--auto-iam-authn','--address=127.0.0.1','--port=5432',binding.cloudSqlInstance],{stdio:'inherit'});
 proxy.once('exit',()=>void stop(1));
 process.once('SIGTERM',()=>void stop(job?1:0));
 for(let i=0;i<100;i++){
  const ready=await new Promise(resolve=>{
   const socket=createConnection(5432,'127.0.0.1');
   socket.on('connect',()=>{socket.destroy();resolve(true);});
   socket.on('error',()=>resolve(false));
  });
  if(ready)break;
  await wait(100);
 }
 if(job){
  const client=new pg.Client({user:login,database:binding.databaseName,host:'127.0.0.1',port:5432,connectionTimeoutMillis:15000});
  await client.connect();
  try{
   if(readOnly)console.log('STG sealed ledger verified',await inspect(client));
   else await migrate(client);
  }finally{await client.end();}
  await stop(0);
 }else ({http}=await start());
}catch(error){
 console.error('STG failed',error.code??error.name,(/^STG_[A-Z_]+$/.test(error.message)?error.message:error.stack?.split('\n').find(line=>line.trim().startsWith('at '))?.trim()));
 await stop(1);
}
