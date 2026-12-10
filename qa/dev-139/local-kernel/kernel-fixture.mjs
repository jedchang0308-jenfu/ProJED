import process from 'node:process';
import {createServer} from 'node:http';
import {writeFileSync} from 'node:fs';
let server,closing=false,started=false;
const file=process.env.KERNEL_FIXTURE_RECORD;
const marker=process.env.KERNEL_FIXTURE_MARKER;
let current={purpose:'kernel-lifecycle-fixture',pid:process.pid,marker};
const record=value=>{current={...current,...value};writeFileSync(file,JSON.stringify(current));};
process.on('exit',code=>record({exited:true,exitCode:code}));
function stop(reason){
 if(closing)return;closing=true;record({stopping:true,stopReason:reason});
 if(server?.listening){server.close(()=>{record({stopped:true});process.exit(0);});server.closeAllConnections();}
 else process.exit(0);
}
process.on('disconnect',()=>stop('disconnect'));
process.on('message',message=>{
 if(message?.type==='shutdown'){stop('shutdown');return;}
 if(message?.type!=='start'||started)return;
 started=true;
 server=createServer((request,response)=>{
   response.writeHead(200,{'content-type':'application/json','connection':'close'});
   response.end(JSON.stringify({pid:process.pid,marker,origin:message.origin,centralOrigin:message.central?.brokerOrigin??null}));
 });
 server.listen(0,'127.0.0.1',()=>{
   const port=server.address().port;
   record({port,origin:message.origin,centralOrigin:message.central?.brokerOrigin??null});
   if(process.env.KERNEL_FIXTURE_EARLY_EXIT==='1'){process.exit(17);return;}
   process.send({type:'ready',host:'127.0.0.1',port});
 });
});
