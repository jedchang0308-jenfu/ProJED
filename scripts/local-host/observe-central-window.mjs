// Task-owned observer: normal HTTP only; cookies/codes stay in memory until stop.
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const portal = 'http://localhost:12000', integrated = 'http://127.0.0.1:12042', standalone = 'http://localhost:12041';
const directory = resolve('output/local-host/shared-private');
mkdirSync(directory, { recursive: true });
const reportFile = directory + '/window-observer-' + Date.now() + '.ndjson';
const actors = new Map(), intents = new Map();
const digest = value => createHash('sha256').update(value).digest('hex');
function emit(value) {
  const result = { at: new Date().toISOString(), pid: process.pid, ...value };
  appendFileSync(reportFile, JSON.stringify(result) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(result));
}
function browser() { return new Map(); }
async function request(cookies, url, method = 'GET', body, extra = {}) {
  const target = new URL(url);
  assert.ok([portal, integrated, standalone].includes(target.origin));
  const jar = cookies.get(target.origin) ?? new Map();
  const response = await fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { origin: target.origin, cookie: [...jar].map(([k,v]) => k+'='+v).join('; '),
      ...(body === undefined ? {} : {'content-type':'application/json'}), ...extra },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
  for (const line of response.headers.getSetCookie()) {
    const pair = line.split(';')[0], index = pair.indexOf('=');
    jar.set(pair.slice(0,index),pair.slice(index+1));
  }
  cookies.set(target.origin,jar);
  return response;
}
function counts(origin = integrated) {
  const file = directory + (origin === standalone ? '/standalone-upstream.ndjson' : '/integrated-upstream.ndjson');
  let rows = [];
  try { rows = readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (error) { if(error.code !== 'ENOENT')throw error; }
  return Object.fromEntries(['effective-authority','upstream-sql','upstream-http'].map(kind => [kind,rows.filter(row=>row.kind===kind).length]));
}
function delta(before,after) { return Object.fromEntries(Object.keys(after).map(kind=>[kind,after[kind]-before[kind]])); }
async function profile(cookies,origin) {
  const response = await request(cookies,origin+'/api/v1/session');
  assert.equal(response.status,200,'native session');
  return (await response.json()).data;
}
async function intent(cookies) {
  const response = await request(cookies,integrated+'/api/v1/session/login','POST',{entry:'main',returnPath:'/'});
  assert.equal(response.status,200,'native start');
  const url = new URL((await response.json()).data.authorizationUrl);
  assert.equal(url.origin,portal);
  const authorized = await request(cookies,url.href);
  assert.equal(authorized.status,303,'Portal authorize');
  const callback = new URL(authorized.headers.get('location'));
  assert.equal(callback.origin,integrated);
  assert.equal(callback.pathname,'/api/auth/jenfu-sso/callback');
  return callback.href;
}
async function command(input) {
  const traceOrigin = input.command === 'standalone' ? standalone : actors.get(input.actor)?.origin ?? integrated;
  const before = counts(traceOrigin);
  if(input.command === 'standalone') {
    const cookies=browser();
    assert.equal((await request(cookies,standalone+'/api/local-host/login','POST',{person:'admin'})).status,200);
    actors.set('standalone',{cookies,origin:standalone,profile:await profile(cookies,standalone)});
  } else if(input.command === 'login') {
    assert.match(input.name,/^[a-z0-9-]{1,40}$/);
    assert.equal(typeof input.identityId,'string');
    assert.match(input.localUserId,/^[a-f0-9-]{36}$/);
    const cookies=browser();
    assert.equal((await request(cookies,portal+'/api/auth/local-test/session','POST',{identityId:input.identityId})).status,200,'central login');
    const callback=await intent(cookies);
    const accepted=await request(cookies,callback);
    assert.equal(accepted.status,303,'native callback');
    const current=await profile(cookies,integrated);
    assert.equal(current.localUserId,input.localUserId,'exact owner account pin');
    actors.set(input.name,{cookies,origin:integrated,profile:current});
  } else if(input.command === 'intent') {
    assert.match(input.name,/^[a-z0-9-]{1,40}$/);
    assert.ok(!intents.has(input.name),'held intent name is unique');
    const actor=actors.get(input.actor);assert.ok(actor);
    const cookies=browser();
    // Copy only Portal state; never send the existing App cookie to the login start.
    const source=new Map(actor.cookies.get(portal));assert.ok(source.size);
    const sourceSessionSha256=digest(JSON.stringify([...source].sort(([a],[b])=>a.localeCompare(b))));
    assert.ok(![...intents.values()].some(value=>value.sourceSessionSha256===sourceSessionSha256&&!value.attempted),
      'each pending intent requires its own independently authenticated Portal Session');
    cookies.set(portal,source);
    const sourceResponse=await request(cookies,portal+'/api/auth/me');assert.equal(sourceResponse.status,200);
    const sourceSessionExpiresAt=(await sourceResponse.json()).session.expiresAt;
    assert.ok(Date.parse(sourceSessionExpiresAt)>Date.now()+60000,'source Session outlives the code observation');
    const createdAt=Date.now(),url=await intent(cookies),code=new URL(url).searchParams.get('code');assert.ok(code);
    const codeSha256=digest(code);
    intents.set(input.name,{cookies,url,createdAt,sourceSessionSha256,codeSha256,attempted:false});
    emit({event:'held-intent',name:input.name,actor:input.actor,sourceSessionSha256,codeSha256,
      mintStartedAt:new Date(createdAt).toISOString(),sourceSessionExpiresAt,
      earliestCodeExpiryBySourceAnd60sTtl:new Date(Math.min(createdAt+60000,Date.parse(sourceSessionExpiresAt))).toISOString(),
      maximumObservationAgeMs:55000,attempted:false,
      otherPendingFromSameSource:0});
  } else if(input.command === 'callback') {
    const pending=intents.get(input.name);assert.ok(pending);
    assert.equal(pending.attempted,false,'held callback is attempted once');
    const ageMs=Date.now()-pending.createdAt;
    assert.ok(ageMs < 55000,'old intent evidence must precede expiry');
    pending.attempted=true;
    const response=await request(pending.cookies,pending.url);
    emit({event:'held-callback',name:input.name,sourceSessionSha256:pending.sourceSessionSha256,
      codeSha256:pending.codeSha256,ageMs,firstAttempt:true,status:response.status});
    assert.equal(response.status,input.expectedStatus,'held callback');
    intents.delete(input.name);
  } else if(input.command === 'probe') {
    const actor=actors.get(input.actor);assert.ok(actor);
    const response=await request(actor.cookies,actor.origin+'/api/v1/session');
    assert.equal(response.status,input.expectedStatus,'held session');
    if(response.status===200)assert.equal((await response.json()).data.localUserId,actor.profile.localUserId);
  } else if(input.command === 'business') {
    const actor=actors.get(input.actor);assert.ok(actor);
    const fixture=JSON.parse(readFileSync('output/playwright/dev139-admin-ui/fixture.json','utf8'));
    const board='/api/v1/workspaces/'+fixture.workspace.id+'/boards/'+fixture.board.id;
    const headers={'x-projed-expected-account-id':actor.profile.localUserId,'x-projed-expected-context-id':actor.profile.authContextId};
    const access=await request(actor.cookies,actor.origin+board+'/access','GET',undefined,headers);
    assert.equal(access.status,input.expectedStatus,'private Board access');
    if(input.expectedStatus===200) {
      assert.ok((await access.json()).data.capabilities.includes('edit_task'));
      const task={id:randomUUID(),title:'DEV021 true producer '+randomUUID(),parentId:null,status:'todo',order:1};
      assert.equal((await request(actor.cookies,actor.origin+board+'/tasks','POST',task,headers)).status,201,'task create');
      assert.equal((await request(actor.cookies,actor.origin+board+'/tasks/'+task.id,'PATCH',{title:task.title+' edited'},headers)).status,200,'task edit');
      const records=await request(actor.cookies,actor.origin+board+'/records','GET',undefined,headers);assert.equal(records.status,200);
      const record=(await records.json()).data.find(item=>item.id===fixture.recordId);assert.ok(record,'other author private record');
      assert.equal(record.createdBy,fixture.ownerId,'exact original private author');
      assert.notEqual(record.createdBy,actor.profile.localUserId,'private fixture stays another author');
      const saved=await request(actor.cookies,actor.origin+board+'/records/'+record.id,'PUT',{...record,title:record.title+' producer verified'},headers);
      assert.equal(saved.status,200,'private record save');
      const updated=(await saved.json()).data;
      assert.equal(updated.createdBy,fixture.ownerId);assert.equal(updated.updatedBy,actor.profile.localUserId);
      emit({event:'business-evidence',actor:input.actor,taskId:task.id,recordId:record.id,boardId:fixture.board.id});
    } else {
      const write=await request(actor.cookies,actor.origin+board+'/tasks','POST',
        {id:randomUUID(),title:'DEV021 rejected write',parentId:null,status:'todo',order:1},headers);
      assert.equal(write.status,input.expectedStatus,'direct task write denied');
    }
  } else if(input.command === 'logout') {
    const actor=actors.get(input.actor);assert.ok(actor);
    const response=await request(actor.cookies,actor.origin+'/api/v1/session/logout','POST',{},
      {'x-projed-expected-account-id':actor.profile.localUserId,'x-projed-expected-context-id':actor.profile.authContextId});
    assert.equal(response.status,200);actors.delete(input.actor);
  } else throw Error('Unknown observer command');
  const observed=delta(before,counts(traceOrigin));
  if (['business','probe'].includes(input.command)) assert.deepEqual(observed,
    {'effective-authority':0,'upstream-sql':0,'upstream-http':0},'ordinary requests do not query upstream');
  if(input.command==='login') assert.deepEqual(observed,
    {'effective-authority':1,'upstream-sql':0,'upstream-http':1},'one native login resolution and code exchange');
  emit({event:'check',command:input.command,actor:input.actor ?? input.name ?? 'standalone',expectedStatus:input.expectedStatus,
    status:'PASS',upstreamDelta:observed});
}
emit({event:'observer-ready',reportFile,sourceSha256:digest(readFileSync(import.meta.filename))});
const lines=createInterface({input:process.stdin});
for await (const line of lines) {
  if(line.trim()==='stop')break;
  try { await command(JSON.parse(line)); }
  catch(error) { emit({event:'check',status:'FAIL',code:error.code ?? error.name,message:error.code==='ERR_ASSERTION'?error.message:'Observer command failed'}); }
}
actors.clear();intents.clear();emit({event:'observer-stopped'});
