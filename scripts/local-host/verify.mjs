import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';

const origin = process.env.PROJED_LOCAL_TEST_ORIGIN ?? 'http://localhost:22441';
const results = [];
async function login(person, previous) {
  const response = await fetch(origin + '/api/local-host/login', { method:'POST',
    headers:{origin,'content-type':'application/json',...(previous ? {cookie:previous.cookie} : {})},body:JSON.stringify({person}) });
  assert.equal(response.status,200,await response.text());
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const session = await fetch(origin + '/api/v1/session',{headers:{cookie}});
  assert.equal(session.status,200);
  const {data} = await session.json();
  return {cookie,headers:{cookie,origin,'content-type':'application/json',
    'x-projed-expected-account-id':data.localUserId,'x-projed-expected-context-id':data.authContextId},data};
}
const board = '/api/v1/workspaces/64d753a4-7471-45eb-9ec1-8ba0907755a1/boards/64d753a4-7471-45eb-9ec1-8ba0907755a2';
const admin = await login('admin');
results.push('admin login and protected session');
const id = randomUUID();
let response = await fetch(origin + board + '/tasks',{method:'POST',headers:admin.headers,
  body:JSON.stringify({id,title:'DEV-021 isolated persisted task',parentId:null,status:'todo',order:1})});
assert.equal(response.status,201,await response.text());
results.push('normal task creation through runtime transaction');
response = await fetch(origin + board + '/tasks',{headers:admin.headers});
assert.equal(response.status,200,await response.text());
results.push('authorized board snapshot');
const viewer = await login('viewer');
response = await fetch(origin + board + '/tasks/' + id,{method:'PATCH',headers:viewer.headers,body:JSON.stringify({title:'forbidden'})});
assert.equal(response.status,403,await response.text());
results.push('viewer direct write denied');
const outsider = await login('outsider');
response = await fetch(origin + board + '/tasks',{headers:outsider.headers});
assert.ok([403,404].includes(response.status),await response.text());
results.push('nonmember direct read denied');
const changed = await login('viewer',admin);
response = await fetch(origin + '/api/v1/session',{headers:{cookie:admin.cookie}});
assert.equal(response.status,401);
results.push('switch identity revokes previous session');
response = await fetch(origin + '/api/v1/session/logout',{method:'POST',headers:changed.headers});
assert.equal(response.status,200,await response.text());
response = await fetch(origin + '/api/v1/session',{headers:{cookie:changed.cookie}});
assert.equal(response.status,401);
results.push('logout revokes session');
const again = await login('admin');
response = await fetch(origin + board + '/tasks',{headers:again.headers});
assert.equal(response.status,200);
assert.ok(JSON.stringify(await response.json()).includes('DEV-021 isolated persisted task'));
results.push('task persists after logout and relogin');
mkdirSync('output/local-host',{recursive:true});
writeFileSync('output/local-host/verification.json',JSON.stringify({status:'PASS',origin,results,taskId:id},null,2));
console.log(JSON.stringify({status:'PASS',results}));
