import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {paginate,AiError} from '../../server/aiContract.js';
import {getTaskAssigneeIds} from '../../src/utils/taskAssignments.js';
import {normalizeManualTaskStatus,isTaskOverdue} from '../../src/utils/taskStatus.js';
import {signLocalAiRequest,verifyLocalAiRequest} from '../../vendor/ai-app-v1/local-workload.mjs';
import {inputSchema,validateInput} from '../../server/aiSchemas.js';
import {setSessionCookie,parseSessionCookie,clearSessionCookie,sessionCookieName} from '../../server/sessionCookies.js';
import {businessDay,businessHandler} from '../../server/aiBusiness.js';

test('primary assignees include co-owners and legacy, never collaborators or names',()=>{
  assert.deepEqual(getTaskAssigneeIds({assigneeIds:['a','b'],assigneeId:'a'}),['a','b']);
  assert.deepEqual(getTaskAssigneeIds({assigneeId:'legacy'}),['legacy']);
  assert.deepEqual(getTaskAssigneeIds({assigneeIds:[],assigneeId:'legacy'}),['legacy']);
});
test('native status and archive/overdue semantics are preserved',()=>{
  assert.equal(normalizeManualTaskStatus('delayed'),'todo');
  assert.equal(normalizeManualTaskStatus('unsure'),'todo');
  assert.equal(normalizeManualTaskStatus('completed'),'completed');
  assert.equal(isTaskOverdue({status:'todo',endDate:'2020-01-01',isArchived:true}),false);
  assert.equal(isTaskOverdue({status:'completed',endDate:'2020-01-01'}),false);
});
test('cursor binds account, session, operation, query and source snapshot',()=>{
  const scope={principalId:'principal:a',contextId:randomUUID(),secret:'secret',operation:'tasks.open.mine'};
  const rows=[{id:'one'},{id:'two'},{id:'three'}];
  const first=paginate(rows,{pageSize:1},scope);assert.equal(first.completeness.state,'page');
  const cursor=first.completeness.nextCursor;
  assert.deepEqual(paginate(rows,{cursor,pageSize:1},scope).data,[{id:'two'}]);
  for(const binding of [{...scope,principalId:'same name, other account'},{...scope,contextId:randomUUID()},{...scope,operation:'tasks.list'}]){
    assert.throws(()=>paginate(rows,{cursor,pageSize:1},binding),AiError);
  }
  assert.throws(()=>paginate([...rows,{id:'four'}],{cursor,pageSize:1},scope),AiError);
  assert.throws(()=>paginate(rows,{cursor:cursor!.slice(0,-1)+'x',pageSize:1},scope),AiError);
  assert.throws(()=>paginate(rows,{cursor,pageSize:2},scope),AiError);
});
test('shared local workload proves exact caller, audience, method, body and expiry',()=>{
  const pair=generateKeyPairSync('ed25519');
  const privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'}).toString();
  const publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString();
  const data={subject:'platform',audience:'http://127.0.0.1:12024',method:'POST',url:'http://127.0.0.1:12024/api/ai/v1/invoke',body:'{}',now:Date.now()};
  const proof=signLocalAiRequest({...data,privateKey});verifyLocalAiRequest({...data,proof,publicKey});
  for(const patch of [{subject:'projed'},{body:'{"principalId":"other"}'},{method:'GET'},{audience:'http://127.0.0.1:12025'},{now:data.now+31000}]){
    assert.throws(()=>verifyLocalAiRequest({...data,...patch,proof,publicKey}));
  }
});
test('discoverable schemas accept native commands and reject caller-selected identity/invalid assignments',()=>{
  validateInput({workspaceId:'workspace',boardId:'board',id:'task',value:{title:'changed',assigneeIds:['one','two']}},inputSchema('tasks.update',true));
  validateInput({workspaceId:'workspace',boardId:'board',id:'user',role:'member'},inputSchema('board_members.upsert',true));
  validateInput({workspaceId:'workspace',boardId:'board',value:{kind:'move',taskId:'task',sourceParentId:null,destination:{parentId:null,position:'append'},protectedTaskIds:[]}},inputSchema('tasks.order.update',true));
  validateInput({id:'own-calendar',active:false},inputSchema('calendar.set_active',true));
  for(const value of [{principalId:'other'},{pageSize:201},{cursor:3}])assert.throws(()=>validateInput(value,inputSchema('tasks.open.mine',false)),AiError);
  assert.throws(()=>validateInput({workspaceId:'w',boardId:'b',id:'t',value:{assigneeIds:[1]}},inputSchema('tasks.update',true)),AiError);
});
test('localhost ports retain separate sessions, intents and logout cookies; production remains compatible',()=>{
  const a={environment:'development' as const,publicOrigin:'http://localhost:1040'},b={...a,publicOrigin:'http://localhost:12024'};
  const one=Buffer.alloc(32,1).toString('base64url'),two=Buffer.alloc(32,2).toString('base64url'),intent=Buffer.alloc(32,3).toString('base64url');
  const now=Date.now();const common={nowMs:now,expiresAtMs:now+60000,sourceSessionExpiresAtMs:now+60000};
  const first=setSessionCookie({...common,...a,sessionToken:one,loginToken:intent}).split(';')[0]!;
  const second=setSessionCookie({...common,...b,sessionToken:two}).split(';')[0]!;
  assert.notEqual(first.split('=')[0],second.split('=')[0]);
  const request={headers:{cookie:`${first}; ${second}; __session=${one}`}};
  assert.deepEqual(parseSessionCookie(request,a),{sessionToken:one,loginToken:intent});
  assert.deepEqual(parseSessionCookie(request,b),{sessionToken:two});
  assert.ok(clearSessionCookie(b).startsWith(sessionCookieName(b)+'='));
  assert.ok(!clearSessionCookie(b).startsWith(sessionCookieName(a)+'='));
  assert.deepEqual(parseSessionCookie({headers:{cookie:first}},b),{});
  assert.equal(sessionCookieName({environment:'production',publicOrigin:'https://projed.example.invalid'}),'__session');
});
test('business dates use Taipei calendar days and operation discovery rejects inherited names',()=>{
  assert.equal(businessDay(Date.parse('2026-12-04T16:00:00Z')).format('YYYY-MM-DD'),'2026-12-05');
  assert.equal(businessDay(Date.parse('2026-12-04T15:59:59Z')).format('YYYY-MM-DD'),'2026-12-04');
  for(const name of ['constructor','__proto__','toString','unknown.operation'])assert.throws(()=>businessHandler(name),AiError);
});
