import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {AI_CONTRACT,AiError} from '../../server/aiContract.js';
import {createAiHttpDispatcher,type AiHttpOptions} from '../../server/aiHttp.js';

test('admission reports only reached phases and never logs proof, token or dependency errors',async t=>{
  const log=t.mock.method(console,'info',()=>{});
  for(const stop of ['workload','prepare','exchange','establish','ok','sink']){
    const requestId=randomUUID();
    const fail=(phase:string)=>{
      if(stop===phase) throw phase==='workload'?new AiError('unauthenticated',401):new Error('private-error');
    };
    const options={
      environment:'test',verifyWorkload:async()=>fail('workload'),
      sessions:{prepareAdmission:async()=>fail('prepare'),establish:async()=>{fail('establish');return 'private-token';}},
      exchange:async()=>{fail('exchange');return {
        contractVersion:AI_CONTRACT,appKey:'projed',environment:'test',connectionId:randomUUID(),
        principal:{principalId:'private-user',identityIssuer:'private-org',identitySubject:'private-subject',employeeId:null},
        authentication:{authenticatedAt:new Date().toISOString(),assuranceLevel:'aal1'},
        expiresAt:new Date(Date.now()+60000).toISOString(),authEpoch:1,connectionGeneration:1
      };}
    } as unknown as AiHttpOptions;
    const dispatch=createAiHttpDispatcher({} as never,{} as never,options);
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify({requestId,contractVersion:AI_CONTRACT,handoffCode:'private-code'}))]),
      {method:'POST',url:'/api/ai/v1/sessions',headers:{'x-request-id':requestId}}) as unknown as IncomingMessage;
    if(stop==='sink') log.mock.mockImplementation(()=>{throw Error('sink');});
    const result=await dispatch(req,requestId);
    const success=stop==='ok'||stop==='sink';
    assert.equal(result.status,success?200:stop==='workload'?401:503);
    if(success) assert.equal(result.body,'private-token');
    const raw=String(log.mock.calls.at(-1)?.arguments[0]);
    assert.doesNotMatch(raw,/private-/);
    const event=JSON.parse(raw);
    assert.equal(event.requestId,requestId);
    assert.equal(event.status,result.status);
    assert.equal(event.outcome,success?'ok':stop==='workload'?'unauthenticated':'source_unavailable');
    const phases=['input','workload','contract','prepare','exchange','establish'];
    assert.equal(event.phase,success?'establish':stop);
    assert.deepEqual(Object.keys(event.elapsedMs),phases.slice(0,phases.indexOf(event.phase)+1));
    for(const ms of Object.values<number>(event.elapsedMs)) assert.ok(Number.isInteger(ms)&&ms>=0);
  }
  assert.equal(log.mock.callCount(),6);
});
