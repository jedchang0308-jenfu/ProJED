import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {loadRuntimeConfig} from '../../server/config.ts';
import {RuntimeDatabase} from '../../server/db.ts';
const env=JSON.parse(readFileSync('output/local-host/shared-private/runtime-env.json'));
const config=loadRuntimeConfig({...env,PROJED_ENV:'disposable',PROJED_APP_ENTRY:'main',PORT:'0'});
const database=new RuntimeDatabase(config);
const lease=await database.checkout();
try {
  const roles=(await lease.client.query('SELECT session_user::text AS login,current_user::text AS runtime')).rows[0];
  assert.deepEqual(roles,{login:'projed_local_runtime_login',runtime:'projed_runtime_disposable'});
  assert.equal((await lease.client.query("SELECT rolcanlogin FROM pg_roles WHERE rolname=current_user")).rows[0].rolcanlogin,false);
  const owner=await lease.client.query('SELECT * FROM orgmaster_contract.read_projed_application_administrators_v1(NULL::text,NULL::text) LIMIT 0');
  assert.equal(owner.fields.length,18);
  await assert.rejects(lease.client.query("UPDATE projed_core.account_authorization_guards SET active=false"),error=>error.code==='42501');
}finally {lease.release();await database.end();}
const origin='http://localhost:12041';
async function login(person){
  const response=await fetch(origin+'/api/local-host/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({person})});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const session=(await (await fetch(origin+'/api/v1/session',{headers:{cookie}})).json()).data;
  return {cookie,origin,'content-type':'application/json','x-projed-expected-account-id':session.localUserId,
    'x-projed-expected-context-id':session.authContextId};
}
const admin=await login('admin'),viewer=await login('viewer'),outsider=await login('outsider');
const path='/api/v1/workspaces/64d753a4-7471-45eb-9ec1-8ba0907755a1/boards/64d753a4-7471-45eb-9ec1-8ba0907755a2/tasks';
const created=await fetch(origin+path,{method:'POST',headers:admin,body:JSON.stringify({id:randomUUID(),title:'DEV021 owner shared binding '+randomUUID(),parentId:null,status:'todo',order:100})});
assert.equal(created.status,201);
const task=(await created.json()).data;
assert.equal((await fetch(origin+path+'/'+task.id,{method:'PATCH',headers:viewer,body:JSON.stringify({title:'must deny'})})).status,403);
assert.ok([403,404].includes((await fetch(origin+path,{headers:outsider})).status));
const read=await fetch(origin+path,{headers:admin});
assert.equal(read.status,200);
assert.ok((await read.json()).data.some(item=>item.id===task.id));
writeFileSync('output/local-host/shared-binding.json',JSON.stringify({status:'PASS',port:53461,
  connectionLogin:'projed_local_runtime_login',privilegeGroup:'projed_runtime_disposable',groupCanLogin:false,
  results:['exact dedicated login switches to NOLOGIN group','runtime cannot update authorization guards',
    'real owner view shape and ACL','native API create/read persists','viewer write denied','nonmember read denied'],taskId:task.id},null,2));
console.log('PASS shared disposable login, native API, RLS and owner ACL');
