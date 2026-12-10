import {setTimeout} from 'node:timers';
import process from 'node:process';
import {get} from 'node:http';
import {writeFileSync} from 'node:fs';
process.send({type:'probe-ready'});
process.once('message',message=>{
 if(message?.type!=='probe')process.exit(2);
 setTimeout(()=>{
   const requestedAt=Date.now();
   const request=get(message.url,{agent:false,headers:{connection:'close'}},response=>{
     let body='';response.on('data',chunk=>{body+=chunk;});response.once('end',()=>finish({status:response.statusCode,body:JSON.parse(body)}));
   });
   request.setTimeout(2000,()=>request.destroy(Error('fixture probe timeout')));
   request.once('error',error=>finish({error:error.message}));
   let done=false;
   function finish(extra){
     if(done)return;done=true;
     const result={requestedAt,completedAt:Date.now(),...extra};writeFileSync(message.file,JSON.stringify(result));
     process.exit(result.status===200?0:1);
   }
 },150);
});
