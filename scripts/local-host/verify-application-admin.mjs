import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { loadRuntimeConfig } from '../../server/config.ts';
import { RuntimeDatabase } from '../../server/db.ts';
import { runActorTransaction } from '../../server/actorTransaction.ts';
import { PERMISSION_CAPABILITIES } from '../../server/domainRead.ts';
import { createLocalAuth } from './auth.ts';
const origin = 'http://localhost:22441';
const results = [];
async function login(person) {
  const response = await fetch(origin+'/api/local-host/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({person})});
  assert.equal(response.status,200,await response.text());
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const profile = (await (await fetch(origin+'/api/v1/session',{headers:{cookie}})).json()).data;
  return {cookie,headers:{cookie,origin,'content-type':'application/json',
    'x-projed-expected-account-id':profile.localUserId,'x-projed-expected-context-id':profile.authContextId},profile};
}
async function request(actor,path,method,body,status=200) {
  const response = await fetch(origin+path,{method,headers:actor.headers,...(body === undefined ? {} : {body:JSON.stringify(body)})});
  const value = await response.json();
  assert.equal(response.status,status,JSON.stringify({path,method,code:value.error?.code}));
  return value.data;
}
let owner = await login('outsider');
const workspace = await request(owner,'/api/v1/workspaces','POST',{title:'Admin boundary '+randomUUID()},201);
const base = '/api/v1/workspaces/'+workspace.id;
const board = await request(owner,base+'/boards','POST',{title:'Private owner board'},201);
const boardPath = base+'/boards/'+board.id;
const recordInput = {type:'work_log',title:'Private author record',content:'task-owned fixture',status:'draft',visibility:'private',
  startedAt:Date.now()-1000,endedAt:Date.now(),taskLinks:[]};
const record = await request(owner,boardPath+'/records','POST',recordInput,201);
const viewer = await login('viewer');
assert.ok([403,404].includes((await fetch(origin+boardPath+'/tasks',{headers:viewer.headers})).status));
results.push('ordinary user denied outside membership scope');
let admin = await login('admin');
const spaces = await request(admin,'/api/v1/workspaces','GET');
assert.ok(!spaces.some(item => item.id === workspace.id));
async function denied(path,method='GET',body) {
  const response = await fetch(origin+path,{method,headers:admin.headers,...(body ? {body:JSON.stringify(body)} : {})});
  assert.ok([403,404].includes(response.status),method+' '+path+' '+response.status);
}
for (const suffix of ['/access','/tasks','/records','/backup/source','/backup/fingerprint','/role-permissions','/members']) {
  await denied(boardPath+suffix);
}
await denied(boardPath,'PATCH',{title:'Forbidden'});
await denied(base+'/boards','POST',{title:'Forbidden'});
await denied(base+'/rag:query','POST',{projectId:board.id,query:'isolated authorization check'});
results.push('unshared content and mutations denied to application administrator');
const settings = JSON.parse(readFileSync('output/local-host/data/settings.json'));
const config = loadRuntimeConfig({PROJED_ENV:'disposable',PROJED_APP_ENTRY:'main',
  PROJED_SOURCE_PROFILE:'config/dev-139/s3-read-disposable.profile.json',
  PROJED_RUNTIME_BINDING_FILE:'output/local-host/data/binding.json',
  PROJED_DATABASE_URL:`postgresql://projed_runtime_disposable:${settings.rolePasswords.projed_runtime_disposable}@127.0.0.1:${settings.databasePort}/${settings.databaseName}`});
const database = new RuntimeDatabase(config);
try {
  const verifiedActor = await createLocalAuth(config,database,origin).resolveActor({headers:{cookie:admin.cookie}});
  await runActorTransaction(database,config,verifiedActor,async port => {
    const boardCapabilities = await port.query(`SELECT capability,
      projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,capability) AS allowed
      FROM unnest($3::text[]) capability`,[workspace.id,board.id,[...PERMISSION_CAPABILITIES]]);
    assert.ok(boardCapabilities.rows.every(row => row.allowed === false));
    const workspaceCapabilities = ['read_workspace','manage_workspace_settings','manage_workspace_members','create_board','delete_workspace','read_activity','read_audit','write_audit'];
    const workspaceResults = await port.query(`SELECT capability,
      projed_core.actor_has_workspace_capability_v1($1::uuid,capability) AS allowed FROM unnest($2::text[]) capability`,
      [workspace.id,workspaceCapabilities]);
    assert.ok(workspaceResults.rows.every(row => row.allowed === false));
    const extra = await port.query(`SELECT projed_core.actor_can_configure_role_permissions_v1($1::uuid,$2::uuid) AS configure,
      projed_core.actor_can_write_tags_v1($1::uuid) AS tags`,[workspace.id,board.id]);
    assert.equal(extra.rows[0].configure,false);
    assert.equal(extra.rows[0].tags,false);
  });
} finally { await database.end(); }
results.push('native database capability checks deny nonmember administrator');
owner=await login('outsider');
assert.ok((await request(owner,boardPath+'/access','GET')).capabilities.includes('read_board'));
await request(owner,boardPath+'/backup/source','GET');
await request(owner,boardPath+'/backup/fingerprint','GET');
await request(admin,'/api/v1/preferences/layout','PATCH',{updates:{taskWorkbenchWidth:330}});
const preferences = await request(admin,'/api/v1/preferences/layout','GET');
assert.equal(preferences.taskWorkbenchWidth,330);
const captureId = 'task_workbench_unplaced_'+randomUUID();
const quickInput = {captureId,title:'App administrator Quick '+randomUUID(),workspaceHint:null};
await request(admin,'/api/v1/quick-tasks','POST',quickInput,201);
await request(admin,'/api/v1/quick-tasks','POST',quickInput);
results.push('account preferences and immutable-owner Quick receipt replay remain functional');
const datedTask = await request(owner,boardPath+'/tasks','POST',{
  id:randomUUID(),title:'Administrator calendar task',parentId:null,status:'todo',order:2,
  startDate:'2026-12-03',endDate:'2026-12-03',
},201);
const calendar = await request(owner,'/api/v1/calendar-subscriptions','POST',{name:'Administrator current rights',
  filters:{version:4,v4_scope_type:'per_board_filter_snapshot',workspace_ids:[workspace.id],project_ids:[board.id],
    board_filters:{[board.id]:{included:true,date_types:['start_date','due_date'],filters:{
      statuses:[],due:{includeOverdue:false,upcomingWithinDays:null},people:{ids:[],includeUnassigned:true},tagIds:[],keyword:'',
    }}}},
});
const feed = await fetch(origin+calendar.feedUrl);
assert.equal(feed.status,200);
assert.ok((await feed.text()).includes('Administrator calendar task'));
results.push('owner retains board, backup and calendar access');
const laterWorkspace = await request(owner,'/api/v1/workspaces','POST',{title:'Created after admin login '+randomUUID()},201);
await denied('/api/v1/workspaces/'+laterWorkspace.id+'/boards','POST',{title:'Forbidden'});
await request(owner,'/api/v1/workspaces/'+laterWorkspace.id,'DELETE');
const operator = new pg.Client({host:'127.0.0.1',port:settings.databasePort,user:'postgres',password:settings.password,database:settings.databaseName});
await operator.connect();
try {
  const members = await operator.query('SELECT 1 FROM projed_core.tenant_members WHERE tenant_id=$1 AND user_id=$2',[workspace.id,admin.profile.localUserId]);
  assert.equal(members.rowCount,0);
  await operator.query("UPDATE projed_local.people SET application_system_admin=false WHERE subject='projed:standalone:admin'");
  assert.equal((await fetch(origin+'/api/v1/session',{headers:{cookie:admin.cookie}})).status,401);
  const after = await login('admin');
  assert.ok([403,404].includes((await fetch(origin+boardPath+'/tasks',{headers:after.headers})).status));
  const preserved = await request(owner,boardPath+'/records','GET');
  assert.equal(preserved.find(item => item.id === record.id).title,recordInput.title);
  results.push('revocation fences old sessions and the private record remains unchanged');
} finally {
  await operator.query("UPDATE projed_local.people SET application_system_admin=true WHERE subject='projed:standalone:admin'");
  await operator.end();
}
writeFileSync('output/local-host/application-admin.json',JSON.stringify({status:'PASS',results,workspaceId:workspace.id,boardId:board.id,
  deniedBoardCapabilities:[...PERMISSION_CAPABILITIES],calendarTaskId:datedTask.id},null,2));
console.log(JSON.stringify({status:'PASS',results}));
