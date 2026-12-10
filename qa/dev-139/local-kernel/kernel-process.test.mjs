import {URL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {setTimeout,clearTimeout} from 'node:timers';
import console from 'node:console';
import process from 'node:process';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {get} from 'node:http';
import {createServer as createTcpServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {startLocalKernel} from '../../../scripts/local-host/kernel-process.ts';

const entry=new URL('./kernel-fixture.mjs',import.meta.url);
const origin='http://localhost:31000';
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'projed-kernel-lifecycle-'));
 const marker=randomUUID(),record=join(root,'child.json');
 writeFileSync(join(root,'owner.json'),JSON.stringify({purpose:'kernel-lifecycle-fixture',marker}));
 return {root,record,marker,env:{KERNEL_FIXTURE_RECORD:record,KERNEL_FIXTURE_MARKER:marker}};
}
function remove(f){
 assert.ok(resolve(f.root).startsWith(resolve(tmpdir())+sep));
 assert.equal(JSON.parse(readFileSync(join(f.root,'owner.json'),'utf8')).marker,f.marker);
 rmSync(f.root,{recursive:true,force:true});
}
function request(url){return new Promise((done,reject)=>{
 const req=get(url,{agent:false,headers:{connection:'close'}},res=>{let body='';res.on('data',chunk=>{body+=chunk;});res.once('end',()=>done({status:res.statusCode,body:JSON.parse(body)}));});
 req.setTimeout(2000,()=>req.destroy(Error('fixture request timeout')));req.once('error',reject);
});}
async function released(address){
 const listener=createTcpServer();
 await new Promise((done,reject)=>{listener.once('error',reject);listener.listen(address.port,address.host,done);});
 await new Promise(done=>listener.close(done));
}
function noProcess(pid){assert.throws(()=>process.kill(pid,0),error=>error.code==='ESRCH');}
function message(child,type,timeout=5000){return new Promise((done,reject)=>{
 const timer=setTimeout(()=>finish(Error('fixture message timeout: '+type)),timeout);
 const onMessage=value=>{if(value?.type===type)finish(null,value);};
 const onError=error=>finish(error);const onExit=code=>finish(Error('fixture probe exited before '+type+': '+code));
 function finish(error,value){clearTimeout(timer);child.off('message',onMessage);child.off('error',onError);child.off('exit',onExit);if(error)reject(error);else done(value);}
 child.on('message',onMessage);child.once('error',onError);child.once('exit',onExit);
});}

test('real child startup handshake forwards typed start context and serves its own loopback port',{timeout:30000},async()=>{
 const f=fixture();let kernel;
 try{
   const central={brokerOrigin:'http://localhost:12000',callerToken:'synthetic-fixture-only'};
   kernel=await startLocalKernel(f.env,origin,central,entry);
   assert.equal(kernel.address.host,'127.0.0.1');assert.ok(kernel.address.port>0);assert.ok(kernel.pid>0);
   const response=await request(`http://${kernel.address.host}:${kernel.address.port}`);
   assert.equal(response.status,200);assert.equal(response.body.pid,kernel.pid);assert.equal(response.body.marker,f.marker);
   assert.equal(response.body.origin,origin);assert.equal(response.body.centralOrigin,central.brokerOrigin);
 }finally{if(kernel){await kernel.shutdown();noProcess(kernel.pid);await released(kernel.address);}remove(f);}
});

test('native shutdown waits for child exit, releases its port and remains idempotent',{timeout:30000},async()=>{
 const f=fixture();let kernel;
 try{
   kernel=await startLocalKernel(f.env,origin,undefined,entry);
   await Promise.all([kernel.shutdown(),kernel.shutdown()]);
   noProcess(kernel.pid);await released(kernel.address);
   assert.equal(JSON.parse(readFileSync(f.record,'utf8')).stopped,true);
 }finally{if(kernel)await kernel.shutdown();remove(f);}
});

test('separate native child responds during a measured 5.5s parent CPU stall',{timeout:30000},async()=>{
 const f=fixture();let kernel,probe,probeClosed;
 try{
   kernel=await startLocalKernel(f.env,origin,undefined,entry);
   probe=fork(new URL('./http-probe.mjs',import.meta.url),[],{execArgv:[],stdio:['ignore','ignore','inherit','ipc'],windowsHide:true});
   probeClosed=once(probe,'exit');
   await message(probe,'probe-ready');
   const evidence=join(f.root,'during-stall.json');
   const blockStarted=Date.now();
   probe.send({type:'probe',url:`http://${kernel.address.host}:${kernel.address.port}`,file:evidence});
   const until=performance.now()+5500;while(performance.now()<until){Math.sqrt(Math.random());}
   const blockEnded=Date.now();
   assert.ok(existsSync(evidence),'separate probe must finish while its parent event loop is blocked');
   const result=JSON.parse(readFileSync(evidence,'utf8'));
   assert.equal(result.status,200);assert.equal(result.body.pid,kernel.pid);assert.equal(result.body.marker,f.marker);
   assert.ok(result.requestedAt>=blockStarted);assert.ok(result.completedAt<blockEnded);
   assert.ok(result.completedAt-result.requestedAt<2000);
   const [code]=await probeClosed;assert.equal(code,0);
   console.log(JSON.stringify({event:'kernel-parent-cpu-stall-proof',parentBlockedMs:blockEnded-blockStarted,childResponseMs:result.completedAt-result.requestedAt,responseFinishedDuringStall:true}));
 }finally{
   if(probe){if(probe.connected)probe.disconnect();if(probeClosed)await probeClosed;}
   if(kernel){await kernel.shutdown();noProcess(kernel.pid);await released(kernel.address);}remove(f);
 }
});

test('startup early exit rejects with its first failure and leaves no child or listener',{timeout:30000},async()=>{
 const f=fixture();
 try{
   await assert.rejects(startLocalKernel({...f.env,KERNEL_FIXTURE_EARLY_EXIT:'1'},origin,undefined,entry),/exited before ready \(17\)/);
   const record=JSON.parse(readFileSync(f.record,'utf8'));
   assert.equal(record.marker,f.marker);noProcess(record.pid);await released({host:'127.0.0.1',port:record.port});
 }finally{remove(f);}
});


test('owner IPC disconnect reclaims its native fixture child and releases its port',{timeout:30000},async()=>{
 const f=fixture();let owner,closed,ready;
 try{
   owner=fork(new URL('./owner-fixture.mjs',import.meta.url),[],{env:{...process.env,...f.env},execArgv:['--import','tsx'],stdio:['ignore','inherit','inherit','ipc'],windowsHide:true});
   closed=once(owner,'exit');ready=await message(owner,'owner-ready');
   const response=await request(`http://${ready.address.host}:${ready.address.port}`);
   assert.equal(response.status,200);assert.equal(response.body.pid,ready.childPid);assert.equal(response.body.marker,f.marker);
   owner.disconnect();
   const [code]=await closed;assert.equal(code,0);
   const deadline=performance.now()+2000;
   let stopped=false;
   while(performance.now()<deadline){
     try{process.kill(ready.childPid,0);}catch(error){if(error.code!=='ESRCH')throw error;stopped=true;break;}
     await new Promise(done=>setTimeout(done,25));
   }
   assert.equal(stopped,true,'native fixture must exit after its owner disconnects');
   const finalRecord=JSON.parse(readFileSync(f.record,'utf8'));
   assert.equal(finalRecord.stopped,true,JSON.stringify({stopping:finalRecord.stopping,stopReason:finalRecord.stopReason,exited:finalRecord.exited,exitCode:finalRecord.exitCode}));
   await released(ready.address);
 }finally{
   if(owner?.connected)owner.disconnect();if(closed)await closed;
   remove(f);
 }
});
