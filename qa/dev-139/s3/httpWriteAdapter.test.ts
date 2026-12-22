import { createHttpDomainReadAdapter } from '../../../src/services/httpApi/domainReadAdapter';
import { taskDetailsWriteOutcomeUnknown } from '../../../src/components/taskDetailsSaveFailure';
import { buildTaskTreeClonePlan } from '../../../src/features/taskClonePlan';
import assert from 'node:assert/strict';
import { normalizeTaskAssignmentUpdates } from '../../../src/utils/taskAssignments';
import test from 'node:test';

import { createHttpCollaborationAdapter } from '../../../src/services/httpApi/collaborationAdapter';
import { createHttpDomainWriteAdapter } from '../../../src/services/httpApi/domainWriteAdapter';
import { HttpApiClient, HttpApiError } from '../../../src/services/httpApi/httpApiClient';
import type { TaskNode } from '../../../src/types';

const json = (value: unknown, status = 200, requestId = 'synthetic-request') => new Response(JSON.stringify(value), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'x-request-id': requestId },
});

const task: TaskNode = {
  id: 'task-a', workspaceId: 'ws-a', boardId: 'board-a', parentId: null,
  title: 'Task', detailNotes: [], status: 'todo', assigneeIds: [], collaboratorIds: [], tagIds: [],
  order: 1, isArchived: false,
};

test('atomic ordering and notes use scoped HTTP bodies, canonical metadata and abort signals', async () => {
  const captures: Array<{ path: string; init?: RequestInit }> = [];
  const snapshot = { detailNotes: [{ id:'note',title:'Title',content:'Text' }],description:null,updatedAt:123 };
  const patch = { id:task.id,parentId:null,order:1024,status:'todo',storageId:'canonical-task',createdAt:10,updatedAt:123 };
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (input,init) => {
    captures.push({ path:String(input),init });
    return json({ data:String(input).endsWith('tasks:commit-order') ? { nodes:[patch],reopenedParent:false } : { status:'conflict',snapshot } });
  }));
  const signal = new AbortController().signal;
  const result = await adapter.commitBoardOrder({ kind:'create',workspaceId:'ws-a',boardId:'board-a',node:{...task,storageId:'untrusted',updatedAt:999},destination:{parentId:null,position:'append'},protectedTaskIds:[],reopenParent:true },signal);
  assert.deepEqual(result.nodes,[patch]);
  await adapter.commitBoardOrder({ kind:'move',workspaceId:'ws-a',boardId:'board-a',taskId:task.id,sourceParentId:null,destination:{parentId:null,position:'before',anchorId:'other'},protectedTaskIds:['pending'] },signal);
  const cas = await adapter.compareAndSetNotes('ws-a','board-a','task-a',snapshot,snapshot,signal);
  assert.deepEqual(cas,{status:'conflict',snapshot,requestId:'synthetic-request'});
  assert.deepEqual(captures.map(value => value.path),[
    '/api/v1/workspaces/ws-a/boards/board-a/tasks:commit-order',
    '/api/v1/workspaces/ws-a/boards/board-a/tasks:commit-order',
    '/api/v1/workspaces/ws-a/boards/board-a/tasks/task-a/notes:compare-and-set',
  ]);
  const body = JSON.parse(String(captures[0]!.init!.body));
  assert.equal(body.node.workspaceId,undefined);
  assert.equal(body.node.storageId,undefined);
  assert.equal(body.node.updatedAt,undefined);
  assert.equal(body.canEdit,undefined);
  assert.equal(body.reopenParent,true);
  assert.deepEqual(JSON.parse(String(captures[1]!.init!.body)), { kind:'move',taskId:task.id,sourceParentId:null,destination:{parentId:null,position:'before',anchorId:'other'},protectedTaskIds:['pending'] });
  assert.deepEqual(JSON.parse(String(captures[2]!.init!.body)),{expected:snapshot,next:snapshot});
  assert.ok(captures.every(value => value.init?.signal === signal));
});

test('atomic write adapters reject malformed results and preserve permission failures', async () => {
  const command = { kind:'move' as const,workspaceId:'ws-a',boardId:'board-a',taskId:task.id,sourceParentId:null,destination:{parentId:null,position:'append' as const},protectedTaskIds:[] };
  const patch = { id:task.id,parentId:null,order:1,status:'todo',storageId:'canonical',createdAt:1,updatedAt:2 };
  for (const result of [{nodes:[],reopenedParent:false},{nodes:[patch,patch],reopenedParent:false},{nodes:[{...patch,order:null}],reopenedParent:false}]) {
    const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({data:result})));
    await assert.rejects(adapter.commitBoardOrder(command),/HTTP_API_INVALID_TASK_ORDER/);
  }
  const empty = {detailNotes:[],description:null};
  for (const result of [{status:'unknown',snapshot:{...empty,updatedAt:2}},{status:'persisted',snapshot:{detailNotes:[{id:'invalid'}],description:null,updatedAt:2}}]) {
    const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({data:result})));
    await assert.rejects(adapter.compareAndSetNotes('ws-a','board-a','task-a',empty,empty), {
      code: 'INVALID_RESPONSE', requestId: 'synthetic-request',
    });
  }
  const malformedUpdate = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({ data: { id: 'task-a' } })));
  await assert.rejects(malformedUpdate.updateTask('ws-a','board-a','task-a',{ title: 'Updated' }), {
    code: 'INVALID_RESPONSE', requestId: 'synthetic-request',
  });
  const denied = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({error:{code:'ACCESS_DENIED',requestId:'qa',retryable:false}},403)));
  await assert.rejects(denied.commitBoardOrder(command),(error:unknown) => error instanceof HttpApiError && error.status === 403);
});

test('write adapter sends scoped JSON commands without bearer credentials', async () => {
  const captures: Array<{ path: string; init?: RequestInit }> = [];
  const client = new HttpApiClient(async (input, init) => {
    captures.push({ path: String(input), init });
    const path = String(input);
    if (path === '/api/v1/workspaces/ws-a/tags') {
      return json({ data: { id: 'tag-a', workspaceId: 'ws-a', name: 'Tag', color: 'green', order: 1 } }, 201);
    }
    return json({ data: init?.method === 'PATCH' ? {...task,title:'Updated'} : task }, path.endsWith('/tasks') ? 201 : 200);
  });
  const adapter = createHttpDomainWriteAdapter(client);
  await adapter.createTask('ws-a', 'board-a', task);
  await adapter.updateTask('ws-a', 'board-a', 'task-a', { title: 'Updated', storageId: 'ignored' });
  await adapter.setTaskTags('ws-a', 'board-a', 'task-a', ['tag-a']);
  await adapter.createTag('ws-a', { id: 'tag-a', workspaceId: 'ws-a', name: 'Tag', color: 'green', order: 1 });

  assert.deepEqual(captures.map(item => [item.init?.method, item.path]), [
    ['POST', '/api/v1/workspaces/ws-a/boards/board-a/tasks'],
    ['PATCH', '/api/v1/workspaces/ws-a/boards/board-a/tasks/task-a'],
    ['PUT', '/api/v1/workspaces/ws-a/boards/board-a/tasks/task-a/tags'],
    ['POST', '/api/v1/workspaces/ws-a/tags'],
  ]);
  for (const capture of captures) {
    const headers = new Headers(capture.init?.headers);
    assert.match(headers.get('content-type') ?? '', /^application\/json/);
    assert.equal(headers.get('authorization'), null);
    assert.equal(capture.init?.credentials, 'same-origin');
  }
  assert.deepEqual(JSON.parse(String(captures[1]?.init?.body)), { title: 'Updated' });
});

test('batch commands preserve one request and delete commands send no body', async () => {
  const captures: Array<{ path: string; init?: RequestInit }> = [];
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (input, init) => {
    captures.push({ path: String(input), init });
    return json(String(input).endsWith('tasks:batch-update') ? { data: [{...task,order:2}] } : { data: null });
  }));
  const updated = await adapter.batchUpdateTasks('ws-a', 'board-a', [
    { id: 'task-a', data: { order: 2 } },
  ]);
  await adapter.deleteTask('ws-a', 'board-a', 'task-a');
  assert.equal(updated[0]?.id, 'task-a');
  assert.deepEqual(JSON.parse(String(captures[0]?.init?.body)), {
    updates: [{ id: 'task-a', data: { order: 2 } }],
  });
  assert.equal(captures[1]?.init?.method, 'DELETE');
  assert.equal(captures[1]?.init?.body, undefined);
});

test('write adapter encodes resource refs before dispatch', async () => {
  const paths: string[] = [];
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (input) => {
    paths.push(String(input));
    return json({ data: {...task,id:'task one',workspaceId:'workspace A',boardId:'board?#B',title:'Updated'} });
  }));
  await adapter.updateTask('workspace A', 'board?#B', 'task one', { title: 'Updated' });
  assert.equal(paths[0], '/api/v1/workspaces/workspace%20A/boards/board%3F%23B/tasks/task%20one');
  await assert.rejects(adapter.updateTask('workspace/A', 'board-a', 'task-a', { title: 'No' }), /WORKSPACE_REF/);
  await assert.rejects(adapter.deleteTask('', 'board-a', 'task-a'), /WORKSPACE_REF/);
  assert.equal(paths.length, 1);
});

test('board transfer adapter uses explicit preview and confirmed move commands', async () => {
  const captures: Array<{ path: string; init?: RequestInit }> = [];
  const preview = {
    blocked: false, reasons: [], sourceWorkspaceId: 'ws-a', sourceWorkspaceTitle: 'A',
    targetWorkspaceId: 'ws-b', targetWorkspaceTitle: 'B', boardId: 'board-a', boardTitle: 'Board',
    transferLocked: false,
    counts: {
      targetActiveMembers: 1, preservedMembers: 1, removedMembers: 0, tasks: 2,
      dependencies: 1, tagsToMap: 1, documents: 0, records: 1,
      pendingInvitesToRevoke: 0, ragDocumentsToResync: 0,
    },
  };
  const adapter = createHttpCollaborationAdapter(new HttpApiClient(async (input, init) => {
    captures.push({ path: String(input), init });
    return json({ data: preview });
  }));
  assert.equal((await adapter.previewBoardTransfer('ws-a', 'board-a', 'ws-b')).counts.tasks, 2);
  assert.equal((await adapter.moveBoardToWorkspace('ws-a', 'board-a', 'ws-b', 'Board')).boardTitle, 'Board');
  assert.deepEqual(captures.map(item => [item.init?.method, item.path]), [
    ['POST', '/api/v1/workspaces/ws-a/boards/board-a/transfer:preview'],
    ['POST', '/api/v1/workspaces/ws-a/boards/board-a/transfer'],
  ]);
  assert.deepEqual(JSON.parse(String(captures[0]?.init?.body)), { targetWorkspaceId: 'ws-b' });
  assert.deepEqual(JSON.parse(String(captures[1]?.init?.body)), {
    targetWorkspaceId: 'ws-b', expectedBoardTitle: 'Board',
  });
});

test('clear intent survives store normalization and JSON', async () => {
  const sent: unknown[] = [];
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (_, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return json({data:{...task,isDurationLocked:false}});
  }));
  await adapter.updateTask('ws-a','board-a',task.id,{ startDate:'', endDate:'', isDurationLocked:false });
  await adapter.updateTask('ws-a','board-a',task.id,normalizeTaskAssignmentUpdates(
    {...task,assigneeIds:['a'],assigneeId:'a'}, {assigneeIds:[]}));
  assert.deepEqual(sent,[{startDate:null,endDate:null,isDurationLocked:false},{assigneeIds:[]}]);
});

test('confirm scope, identity, changed values and batch cardinality', async () => {
  for (const row of [{...task,id:'other'},{...task,boardId:'other'},{...task,workspaceId:'other'},
    {...task,endDate:'2026-12-10'},{...task,assigneeIds:['a']},{...task,assigneeId:'a'}]) {
    const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({data:row})));
    await assert.rejects(adapter.updateTask('ws-a','board-a',task.id,{endDate:'',assigneeIds:[]}),
      { code:'TASK_SAVE_MISMATCH',requestId:'synthetic-request' });
  }
  for (const rows of [[task],[task,task],[]]) {
    const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async () => json({data:rows})));
    await assert.rejects(adapter.batchUpdateTasks('ws-a','board-a',[{id:task.id,data:{order:1}},{id:'b',data:{order:1}}]),
      { code:'TASK_SAVE_MISMATCH' });
  }
});

test('create and batch preserve empty dates, primary order, unordered tags and JSON note content', async () => {
  const after = {...task, assigneeIds:['b','a'],assigneeId:'b',collaboratorIds:['d','c'],tagIds:['y','x'],
    detailNotes:[{id:'n',title:'T',content:'text'}]};
  const intent = {...after,startDate:'',endDate:'',tagIds:['x','y'],collaboratorIds:['c','d'],
    detailNotes:[{title:'T',content:'text',id:'n'}]};
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (path, init) => {
    const batch = String(path).endsWith('tasks:batch-update');
    const sent = JSON.parse(String(init?.body));
    assert.equal((batch ? sent.updates[0].data : sent).startDate,null);
    return json({data:batch ? [after] : after});
  }));
  await adapter.createTask('ws-a','board-a',intent);
  await adapter.batchUpdateTasks('ws-a','board-a',[{id:task.id,data:intent}]);
  await assert.rejects(adapter.updateTask('ws-a','board-a',task.id,{startDate:'',assigneeIds:['a','b']}),
    {code:'TASK_SAVE_MISMATCH'});
});

test('copy unassigned undated task and move it back to the root without mutating the source', async () => {
  const source = {...task, storageId:'old-storage',startDate:'',endDate:''};
  const clone = buildTaskTreeClonePlan({
    sourceRootIds:[task.id],sourceNodes:{[task.id]:source},dependencies:[],destinationParentId:'parent',
    rootOrders:{[task.id]:2},now:1,createTaskId:()=> 'copy',createNoteId:()=> 'note',createDependencyId:()=> 'dep',
  }).nodes[0]!;
  assert.equal(clone.storageId,undefined);
  const adapter = createHttpDomainWriteAdapter(new HttpApiClient(async (_,init) => {
    const body = JSON.parse(String(init?.body));
    if (init?.method === 'POST') {
      assert.equal(body.startDate,null);
      assert.equal(body.endDate,null);
      assert.deepEqual(body.assigneeIds,[]);
      assert.equal(body.parentId,'parent');
    } else assert.deepEqual(body,{parentId:null});
    return json({data:{...task,id:'copy',order:2,parentId:body.parentId}});
  }));
  const created = await adapter.createTask(task.workspaceId,task.boardId,clone);
  const moved = await adapter.updateTask(task.workspaceId,task.boardId,created.id,{parentId:null});
  assert.equal(moved.parentId,null);
  assert.equal(moved.startDate,undefined);
  assert.deepEqual(moved.assigneeIds,[]);
  assert.equal(source.storageId,'old-storage');
  assert.equal(source.parentId,null);
});

test('a cancelled passive session read cannot invalidate the current task editor', async () => {
  const controller = new AbortController();
  let failures = 0;
  const client = new HttpApiClient(async () => {
    controller.abort();
    return json({error:{code:'IDENTITY_INVALID'}},401);
  });
  client.bindExpectedActor({accountId:'qa',contextId:'session'});
  client.subscribeSessionFailure(() => failures++);
  await assert.rejects(client.request('/api/v1/session',{signal:controller.signal, expectedActor:client.getExpectedActor()!}));
  assert.equal(failures,0);
});

test('task edits survive known refusals and uncertain writes without replay', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const pending = new Map<string,string>();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable:true, value:{
    getItem: (key:string) => pending.get(key) ?? null,
    setItem: (key:string,value:string) => pending.set(key,value),
    removeItem: (key:string) => pending.delete(key),
  } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis,'sessionStorage',old);
    else Reflect.deleteProperty(globalThis,'sessionStorage');
  });
  for (const [result, code] of [
    [() => new Response('ProJED maintenance',{status:503}), 'SERVICE_MAINTENANCE'],
    [() => json({code:'SERVICE_MAINTENANCE'},503), 'SERVICE_MAINTENANCE'],
    [() => new Response('slow down',{status:429}), 'REQUEST_THROTTLED'],
    [() => json({error:{code:'IDENTITY_STATE_UNAVAILABLE',details:{notDispatched:true}}},503), 'IDENTITY_STATE_UNAVAILABLE'],
    [() => json({error:{code:'IDENTITY_STATE_UNAVAILABLE'}},503), 'SAVE_PENDING'],
    [() => new Response('other',{status:503}), 'SAVE_PENDING'],
    [() => new Response('<html>gateway</html>'), 'SAVE_PENDING'],
    [() => {throw new DOMException('timeout','TimeoutError');}, 'SAVE_PENDING'],
    [() => {throw new TypeError('offline');}, 'SAVE_PENDING'],
  ] as const) {
    pending.clear();
    const calls: string[] = [];
    const draft = {title:'unsaved task'};
    const client = new HttpApiClient(async (_,init) => {
      calls.push(init!.method!);
      if (init!.method === 'GET') return json({data:[task]});
      if (calls.length > 1) return json({data:{...task,...draft}});
      return result();
    });
    client.bindExpectedActor({accountId:'qa',contextId:'session'});
    const adapter = createHttpDomainWriteAdapter(client);
    const save = () => adapter.updateTask('ws-a','board-a',task.id,draft);
    await assert.rejects(save(), error => {
      assert.ok(error instanceof HttpApiError);
      assert.equal(error.code,code);
      assert.equal(taskDetailsWriteOutcomeUnknown(error),code === 'SAVE_PENDING');
      return true;
    });
    assert.deepEqual(draft,{title:'unsaved task'});
    assert.deepEqual(calls,code === 'SAVE_PENDING' ? ['PATCH','GET'] : ['PATCH']);
    if (code === 'SAVE_PENDING') {
      await assert.rejects(save(),{code});
      assert.deepEqual(calls,['PATCH','GET','GET']);
    } else {
      assert.equal(pending.size,0);
      await save();
      assert.deepEqual(calls,['PATCH','PATCH']);
      assert.equal(pending.size,0);
    }
  }
});

test('a canonical task read after a lost reply unlocks the next edit only for the matching account and content', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const pending = new Map<string,string>();
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:(key:string)=>pending.get(key) ?? null,
    setItem:(key:string,value:string)=>pending.set(key,value),
    removeItem:(key:string)=>pending.delete(key),
  }});
  t.after(()=>{if(old) Object.defineProperty(globalThis,'sessionStorage',old); else Reflect.deleteProperty(globalThis,'sessionStorage');});
  let writes = 0, reads = 0;
  const saved = {...task,title:'saved by first request'};
  const client = new HttpApiClient(async (_,init)=>{
    if (init!.method === 'GET') {
      if (++reads === 1) throw new TypeError('readback offline');
      return json({data:[reads === 3 ? task : saved]});
    }
    if (++writes === 1) throw new TypeError('reply lost');
    return json({data:{...saved,title:'second edit'}});
  });
  const first = {accountId:'A',contextId:'a'};
  client.bindExpectedActor(first);
  const adapter = createHttpDomainWriteAdapter(client);
  const reader = createHttpDomainReadAdapter(client);
  const edit = (title:string)=>adapter.updateTask('ws-a','board-a',task.id,{title});
  await assert.rejects(edit(saved.title),{code:'SAVE_PENDING'});
  assert.equal(pending.size,1);
  assert.ok(!JSON.stringify([...pending]).includes(saved.title));
  client.bindExpectedActor({accountId:'B',contextId:'b'});
  await reader.listTasks('ws-a','board-a');
  assert.equal(pending.size,1);
  client.bindExpectedActor(first);
  await reader.listTasks('ws-a','board-a');
  assert.equal(pending.size,1);
  await assert.rejects(edit('second edit'),{code:'SAVE_PENDING'});
  assert.equal(writes,1);
  assert.equal((await reader.listTasks('ws-a','board-a'))[0].title,saved.title);
  assert.equal(writes,1);
  assert.equal(pending.size,0);
  await edit('second edit');
  assert.equal(writes,2);
});
