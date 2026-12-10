import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, type IncomingMessage } from 'node:http';
import { createHash } from 'node:crypto';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { createLocalAuth } from '../../../scripts/local-host/auth.js';
import { setSessionCookie } from '../../../server/sessionCookies.js';

test('local callback waits beyond five seconds for one bounded broker exchange without retrying', {timeout:20000}, async t => {
  let exchanges=0, earlyClose=false;
  const broker=createServer((request,response)=>{
    exchanges++;request.resume();
    response.once('close',()=>{if(!response.writableEnded)earlyClose=true;});
    setTimeout(()=>{response.writeHead(503,{'content-type':'application/json'});response.end('{}');},6000);
  });
  await new Promise<void>(done=>broker.listen(0,'127.0.0.1',done));
  const address=broker.address();assert(address&&typeof address!=='string');
  const brokerOrigin='http://127.0.0.1:'+address.port,origin='http://127.0.0.1:13142';
  const loginToken=Buffer.alloc(32,31).toString('base64url'),state=Buffer.alloc(32,32).toString('base64url');
  const cookie=setSessionCookie({environment:'development',publicOrigin:origin,localSessionMode:'joint',loginToken,expiresAtMs:Date.now()+60000}).split(';')[0];
  const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
  const login={token_hash:hash(loginToken),state_hash:hash(state),entry:'main',public_origin:origin,return_path:'/',
    old_session_hash:null,code_verifier:Buffer.alloc(32,33).toString('base64url'),status:'pending',claim_hash:null,
    completed_session_hash:null,expires_at_ms:String(Date.now()+60000),remember_device:false};
  const database={checkout:async()=>({client:{query:async(sql:string)=>({rows:sql.includes('FROM projed_core.app_login_intents')?[login]:[]})},release:()=>{}})} as unknown as RuntimeDatabase;
  const config={env:'disposable',host:'127.0.0.1',binding:{databaseName:'dev139_s3_'+'a'.repeat(32),connectionMode:'loopback'},profile:{database:{host:'127.0.0.1'}}} as unknown as RuntimeConfig;
  const auth=createLocalAuth(config,database,origin,{brokerOrigin,callerToken:'a'.repeat(43)});
  const diagnostics:Array<{errorType?:string}>=[],deadlines:number[]=[];
  t.mock.method(console,'error',(line:string)=>diagnostics.push(JSON.parse(line)));
  const nativeTimeout=AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal,'timeout',(ms:number)=>{deadlines.push(ms);return nativeTimeout(ms);});
  try{
    const url='/api/auth/jenfu-sso/callback?'+new URLSearchParams({code:Buffer.alloc(32,34).toString('base64url'),state,iss:brokerOrigin+'/api/sso'});
    const started=performance.now();
    const result=await auth.dispatchAuth!({url,method:'GET',headers:{host:new URL(origin).host,cookie}} as IncomingMessage,'slow-broker-test');
    assert(performance.now()-started>=5900,'exchange must reach the actual slow broker response');
    assert.equal(result.status,401,'a rejected exchange remains fail closed');
    assert.equal(exchanges,1,'never retry a one-shot code after uncertain exchange');
    assert.equal(earlyClose,false,'the client must not abort a valid wait at five seconds');
    assert.deepEqual(deadlines,[30000]);
    assert(!diagnostics.some(d=>d.errorType==='TimeoutError'));
  }finally{broker.closeAllConnections();await new Promise<void>((resolve,reject)=>broker.close(error=>error?reject(error):resolve()));}
});
