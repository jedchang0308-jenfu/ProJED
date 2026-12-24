import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import {watchAgentStatus} from '../../../src/services/platformLogout'

test('paired agent bridge forwards only fresh, foreground requests and never polls on its own', async () => {
  const appKey = 'projed'
  const origin = 'https://jenfu-platform-prod-9536592944.asia-east1.run.app'
  const calls:AbortSignal[] = []
  const replies:{nonce:string;status:string}[] = []
  let release:((response:Response)=>void) | undefined
  let fail = false
  const parent = Object.assign(new EventTarget(),{location:{origin:'https://projed-prod-9536592944.asia-east1.run.app'}})
  const source = {postMessage:(message:{nonce:string;status:string},target:string)=>{
    assert.equal(target,origin)
    replies.push(message)
  }}
  const frame = {src:origin+'/ai-connections/pet?app='+appKey,contentWindow:source,isConnected:true}
  const page = Object.assign(new EventTarget(),{hidden:false,querySelectorAll:()=>[frame]})
  const globals = {window:parent,document:page,navigator:{onLine:true},fetch:async(path:string,init:RequestInit)=>{
    assert.equal(path,'/api/v1/session')
    calls.push(init.signal!)
    if (release) return new Promise<Response>(resolve=>{release=resolve})
    return Response.json({status:'ready'},{status:fail?503:200})
  }}
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true})
  const stop=watchAgentStatus()
  const ask=(overrides:Record<string,unknown>={})=>{
    const nonce=randomUUID()
    parent.dispatchEvent(Object.assign(new Event('message'),{source,origin,data:{type:'jenfu.agent.request.v1',appKey,nonce},...overrides}))
    return nonce
  }
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
  try {
    ask({origin:'https://other.invalid'});ask({source:{}});ask({data:{type:'jenfu.agent.request.v1',appKey,nonce:'bad'}})
    parent.dispatchEvent(new Event('offline'));const offline=ask()
    assert.deepEqual(replies.map(r=>[r.nonce,r.status]),[[offline,'error']])
    parent.dispatchEvent(new Event('online'));await tick()
    assert.equal(calls.length,0)
    release=()=>{}
    const pending=ask();ask()
    assert.equal(calls.length,1)
    page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));ask()
    assert.equal(calls[0]?.aborted,true)
    page.hidden=false;page.dispatchEvent(new Event('visibilitychange'))
    const stale=release
    release=undefined
    const valid=ask()
    stale(Response.json({status:'ready'}));await tick()
    assert.deepEqual(replies.filter(r=>r.status==='ready').map(r=>r.nonce),[valid])
    assert.deepEqual(replies.filter(r=>r.nonce===pending).map(r=>r.status),['error'])
    fail=true;ask();await tick()
    assert.equal(replies.at(-1)?.status,'error')
    fail=false
    const replay=async(seconds:number)=>{
      const before=calls.length
      for(let t=0;t<1800;t+=seconds){ask();await tick()}
      return calls.length-before
    }
    // Same visible 30 minutes, old and new Platform frame message cadences.
    assert.equal(await replay(30),60)
    assert.equal(await replay(360),5)
    const n=calls.length
    parent.dispatchEvent(new Event('pagehide'));ask();assert.equal(calls.length,n)
    parent.dispatchEvent(new Event('pageshow'));ask();await tick();assert.equal(calls.length,n+1)
    stop();ask();assert.equal(calls.length,n+1)
  } finally {
    stop()
    for(const key of Object.keys(globals)){
      const descriptor=previous[key]
      if(descriptor)Object.defineProperty(globalThis,key,descriptor)
      else Reflect.deleteProperty(globalThis,key)
    }
  }
})
