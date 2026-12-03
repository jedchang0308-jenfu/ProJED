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
assert.ok(spaces.some(item => item.id === workspace.id));
for (const capability of ['read_workspace','manage_workspace_settings','manage_workspace_members','create_board',
  'delete_workspace','read_activity','read_audit','write_audit']) {
  assert.ok(spaces.find(item => item.id === workspace.id).sessionCapabilities.includes(capability));
}
const access = await request(admin,boardPath+'/access','GET');
assert.equal(access.canConfigureRolePermissions,true);
assert.equal(access.canInviteExternal,true);
for (const capability of ['read_board','edit_board_settings','move_board_between_workspaces','manage_board_members',
  'create_task','edit_task','move_task','delete_task','manage_task_reference','assign_task','create_dependency',
  'delete_dependency','read_activity','write_activity','read_audit','write_audit']) assert.ok(access.capabilities.includes(capability));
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
    assert.ok(boardCapabilities.rows.every(row => row.allowed === true));
    const workspaceCapabilities = spaces.find(item => item.id === workspace.id).sessionCapabilities;
    const workspaceResults = await port.query(`SELECT capability,
      projed_core.actor_has_workspace_capability_v1($1::uuid,capability) AS allowed FROM unnest($2::text[]) capability`,
      [workspace.id,workspaceCapabilities]);
    assert.ok(workspaceResults.rows.every(row => row.allowed === true));
    const extra = await port.query(`SELECT projed_core.actor_can_configure_role_permissions_v1($1::uuid,$2::uuid) AS configure,
      projed_core.actor_can_write_tags_v1($1::uuid) AS tags`,[workspace.id,board.id]);
    assert.equal(extra.rows[0].configure,true);
    assert.equal(extra.rows[0].tags,true);
  });
} finally { await database.end(); }
results.push('every native workspace and Board capability guard allows the bound administrator Session');
results.push('system administrator receives every Board capability without membership');
await request(admin,base,'PATCH',{title:'Admin updated workspace'});
await request(admin,boardPath,'PATCH',{title:'Admin updated board'});
const task = await request(admin,boardPath+'/tasks','POST',{id:randomUUID(),title:'Admin-created task',parentId:null,status:'todo',order:1},201);
await request(admin,boardPath+'/tasks/'+task.id,'PATCH',{title:'Admin edited task'});
await request(admin,boardPath+'/tasks/'+task.id,'DELETE');
results.push('workspace settings and Board task CRUD allowed');
const tagId = randomUUID();
await request(admin,base+'/tags','POST',{id:tagId,name:'App administrator tag',color:'blue',order:1},201);
await request(admin,base+'/tags/'+tagId,'DELETE');
results.push('workspace tags are writable through the server capability guard');
const matrix=await request(admin,boardPath+'/role-permissions','GET');
await request(admin,boardPath+'/role-permissions','PUT',{permissions:matrix});
admin=await login('admin');
owner=await login('outsider');
const target=await request(owner,'/api/v1/workspaces','POST',{title:'Admin transfer target '+randomUUID()},201);
const movable=await request(owner,base+'/boards','POST',{title:'Administrator transfer fixture'},201);
const transferPath=base+'/boards/'+movable.id;
const preview=await request(admin,transferPath+'/transfer:preview','POST',{targetWorkspaceId:target.id});
assert.equal(preview.blocked,false);
await request(admin,transferPath+'/transfer','POST',{targetWorkspaceId:target.id,expectedBoardTitle:movable.title});
await request(admin,'/api/v1/workspaces/'+target.id+'/boards/'+movable.id,'DELETE');
await request(admin,'/api/v1/workspaces/'+target.id,'DELETE');
owner=await login('outsider');
results.push('administrator updates complete role matrix and transfers Board between unrelated workspaces');
const records = await request(admin,boardPath+'/records','GET');
assert.ok(records.some(item => item.id === record.id));
const updatedRecord = await request(admin,boardPath+'/records','POST',{...recordInput,id:record.id,title:'Administrator edited private record'},201);
assert.equal(updatedRecord.createdBy,owner.profile.localUserId);
assert.equal(updatedRecord.updatedBy,admin.profile.localUserId);
results.push('private record read and edit preserves original author and records actual editor');
const meeting = await request(owner,boardPath+'/records','POST',{
  type:'meeting',title:'Private meeting for administrator',content:'task-owned meeting',status:'draft',visibility:'private',
  occurredAt:Date.now(),taskLinks:[],
},201);
const capture = await request(admin,'/api/v1/meeting-control','POST',{
  operation:'begin',tenantId:workspace.id,projectId:board.id,recordId:meeting.id,idempotencyKey:randomUUID(),
});
await request(admin,'/api/v1/meeting-control','POST',{
  operation:'cancel',captureId:capture.captureId,expectedSourceVersion:capture.sourceVersion,reason:'isolated acceptance complete',
});
results.push('private meeting capture begin and cancel allowed through normal state checks');
await request(admin,boardPath+'/backup/source','GET');
await request(admin,boardPath+'/backup/fingerprint','GET');
results.push('backup source and fingerprint are readable outside membership scope');
await request(admin,'/api/v1/preferences/layout','PATCH',{updates:{taskWorkbenchWidth:330}});
const preferences = await request(admin,'/api/v1/preferences/layout','GET');
assert.equal(preferences.taskWorkbenchWidth,330);
const captureId = 'task_workbench_unplaced_'+randomUUID();
const quickInput = {captureId,title:'App administrator Quick '+randomUUID(),workspaceHint:null};
await request(admin,'/api/v1/quick-tasks','POST',quickInput,201);
await request(admin,'/api/v1/quick-tasks','POST',quickInput);
results.push('account preferences and immutable-owner Quick receipt replay remain functional');
const rag = await fetch(origin+base+'/rag:query',{method:'POST',headers:admin.headers,
  body:JSON.stringify({projectId:board.id,query:'isolated authorization check'})});
assert.equal(rag.status,503);
assert.equal((await rag.json()).error.code,'RAG_PROVIDER_UNAVAILABLE');
results.push('RAG authorization allows the scope and retains provider qualification precondition');
const datedTask = await request(admin,boardPath+'/tasks','POST',{
  id:randomUUID(),title:'Administrator calendar task',parentId:null,status:'todo',order:2,
  startDate:'2026-12-03',endDate:'2026-12-03',
},201);
const calendar = await request(admin,'/api/v1/calendar-subscriptions','POST',{name:'Administrator current rights',
  filters:{version:4,v4_scope_type:'per_board_filter_snapshot',workspace_ids:[workspace.id],project_ids:[board.id],
    board_filters:{[board.id]:{included:true,date_types:['start_date','due_date'],filters:{
      statuses:[],due:{includeOverdue:false,upcomingWithinDays:null},people:{ids:[],includeUnassigned:true},tagIds:[],keyword:'',
    }}}},
});
const feed = await fetch(origin+calendar.feedUrl);
assert.equal(feed.status,200);
assert.ok((await feed.text()).includes('Administrator calendar task'));
results.push('Calendar bearer rebuilds current full administrator authority for nonmember resources');
const created = await request(admin,base+'/boards','POST',{title:'Admin creates Board without workspace membership'},201);
await request(admin,base+'/boards/'+created.id,'DELETE');
results.push('administrator creates and deletes Board without persisted workspace role');
const laterWorkspace = await request(owner,'/api/v1/workspaces','POST',{title:'Created after admin login '+randomUUID()},201);
const laterBoard = await request(admin,'/api/v1/workspaces/'+laterWorkspace.id+'/boards','POST',{title:'Administrator on new resource'},201);
await request(admin,'/api/v1/workspaces/'+laterWorkspace.id+'/boards/'+laterBoard.id,'DELETE');
await request(admin,'/api/v1/workspaces/'+laterWorkspace.id,'DELETE');
results.push('global administrative authority covers resources created after login');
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
  assert.equal(preserved.find(item => item.id === record.id).title,'Administrator edited private record');
  const restrictedFeed = await fetch(origin+calendar.feedUrl);
  assert.ok(!(await restrictedFeed.text()).includes('Administrator calendar task'));
  results.push('local administrative revocation fences old sessions and fresh login loses unrelated scopes');
} finally {
  await operator.query("UPDATE projed_local.people SET application_system_admin=true WHERE subject='projed:standalone:admin'");
  await operator.end();
}
writeFileSync('output/local-host/application-admin.json',JSON.stringify({status:'PASS',results,workspaceId:workspace.id,boardId:board.id,
  boardCapabilities:[...PERMISSION_CAPABILITIES],calendarTaskId:datedTask.id},null,2));
console.log(JSON.stringify({status:'PASS',results}));
