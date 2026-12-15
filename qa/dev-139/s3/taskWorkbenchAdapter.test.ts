import assert from 'node:assert/strict';
import test from 'node:test';

import type { TaskNode } from '../../../src/types';
import type { MoveTaskSubtreeCommand } from '../../../src/features/taskWorkbench/taskPlacementCommand';
import { taskPlacementFailureMessage } from '../../../src/features/taskWorkbench/placementFailure';
import { HttpApiClient } from '../../../src/services/httpApi/httpApiClient';
import { createHttpTaskWorkbenchAdapter } from '../../../src/services/httpApi/taskWorkbenchAdapter';

const task: TaskNode = {
  id: 'unplaced-root', workspaceId: 'ws-a', boardId: '__task_workbench_unplaced__', parentId: null,
  title: 'Unplaced root', status: 'todo', nodeType: 'task', order: 0, createdAt: 1, updatedAt: 1,
};

const command: MoveTaskSubtreeCommand = {
  commandVersion: 2,
  operationId: 'placement_v2_unit',
  rootTaskId: task.id,
  expectedSubtreeIds: [task.id],
  source: { kind: 'account_unplaced' },
  destination: {
    ownership: { kind: 'board', workspaceId: 'ws-a', boardId: 'board-a' },
    parentId: null,
    anchorTaskId: null,
    position: 'append',
  },
  clientPlatform: 'desktop',
};

const expectedActor = {
  accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  contextId: '51111111-1111-4111-8111-111111111111',
};

test('read-only workbench hydration pins the owner and rejects replies after a context change', async () => {
  let complete!: (response: Response) => void;
  const client = new HttpApiClient(async (path, init) => {
    assert.equal(path, '/api/v1/task-workbench/unplaced');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-projed-expected-account-id'), expectedActor.accountId);
    assert.equal(headers.get('x-projed-expected-context-id'), expectedActor.contextId);
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  assert.throws(() => client.snapshotExpectedActor('other'), { code: 'ACTOR_REQUIRED' });
  client.bindExpectedActor(expectedActor);
  assert.throws(() => client.snapshotExpectedActor('other'), { code: 'ACTOR_CHANGED' });
  const pending = createHttpTaskWorkbenchAdapter(client).list(client.snapshotExpectedActor(expectedActor.accountId));
  client.bindExpectedActor({ ...expectedActor, contextId: 'changed' });
  complete(Response.json({ data: [task] }));
  await assert.rejects(pending, { code: 'ACTOR_CHANGED' });
});

test('task workbench adapter uses owner-free same-origin CRUD and placement commands', async () => {
  const requests: Array<{ path: string; init?: RequestInit }> = [];
  const adapter = createHttpTaskWorkbenchAdapter(new HttpApiClient(async (input, init) => {
    requests.push({ path: String(input), init });
    const path = String(input);
    if (path.endsWith('/placements')) {
      return new Response(JSON.stringify({ data: {
        operationId: command.operationId,
        status: 'committed',
        direction: 'to_board',
        movedTaskIds: [task.id],
        canonicalNodes: [{ ...task, workspaceId: 'ws-a', boardId: 'board-a', updatedAt: 2 }],
        affectedScopes: [
          { ownership: { kind: 'account_unplaced' }, parentId: null },
          { ownership: command.destination.ownership, parentId: null },
        ],
        activityLoggedRemotely: true,
      } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    if (init?.method === 'PUT') {
      return new Response(JSON.stringify({ data: task }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ data: [task] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));

  assert.deepEqual(await adapter.list(expectedActor), [task]);
  assert.equal((await adapter.upsert(task, expectedActor)).id, task.id);
  await adapter.remove(task.id, expectedActor);
  assert.equal((await adapter.place(command, expectedActor)).activityLoggedRemotely, true);
  assert.deepEqual(requests.map(request => [request.init?.method, request.path]), [
    ['GET', '/api/v1/task-workbench/unplaced'],
    ['PUT', '/api/v1/task-workbench/unplaced/unplaced-root'],
    ['DELETE', '/api/v1/task-workbench/unplaced/unplaced-root'],
    ['POST', '/api/v1/task-workbench/placements'],
  ]);
  for (const request of requests) {
    assert.equal(request.init?.credentials, 'same-origin');
    assert.equal(new Headers(request.init?.headers).get('authorization'), null);
  }
  for (const request of requests) {
    assert.equal(new Headers(request.init?.headers).get('x-projed-expected-account-id'), expectedActor.accountId);
    assert.equal(new Headers(request.init?.headers).get('x-projed-expected-context-id'), expectedActor.contextId);
  }
  assert.equal(JSON.stringify(JSON.parse(String(requests[1]?.init?.body))).includes('ownerId'), false);
  assert.equal(JSON.parse(String(requests[1]?.init?.body)).expectedTask, null);
  assert.deepEqual(JSON.parse(String(requests[3]?.init?.body)), command);
});

test('unplaced updates carry the read canonical baseline without inventing a new owner or retrying', async () => {
  let body: unknown;
  const adapter=createHttpTaskWorkbenchAdapter(new HttpApiClient(async (_input,init)=>{
    body=JSON.parse(String(init?.body));
    return new Response(JSON.stringify({data:{...task,title:'Edited'}}),{headers:{'content-type':'application/json'}});
  }));
  await adapter.upsert({...task,title:'Edited'},expectedActor,undefined,task);
  assert.deepEqual(body,{task:{...task,title:'Edited'},expectedTask:task});
});

test('task workbench adapter rejects malformed committed results', async () => {
  const adapter = createHttpTaskWorkbenchAdapter(new HttpApiClient(async () => new Response(
    JSON.stringify({ data: { status: 'committed', operationId: command.operationId } }),
    { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': 'committed-request' } },
  )));
  await assert.rejects(adapter.place(command, expectedActor), {
    code: 'TASK_PLACEMENT_RESULT_INVALID', requestId: 'committed-request',
  });
});

test('placement rejection preserves its reason and request id without claiming an unread location', async () => {
  const code = 'TASK_PLACEMENT_ASSIGNMENTS_INVALID';
  const requestId = 'rejected-request';
  const adapter = createHttpTaskWorkbenchAdapter(new HttpApiClient(async () => new Response(
    JSON.stringify({ error: { code, requestId } }),
    { status: 400, headers: { 'content-type': 'application/json' } },
  )));
  await assert.rejects(adapter.place(command, expectedActor), (error: unknown) => {
    const unconfirmed = taskPlacementFailureMessage(error, false);
    assert.match(unconfirmed, /負責人或協作者並非目的看板的有效成員/u);
    assert.ok(unconfirmed.includes(code) && unconfirmed.includes(requestId));
    assert.doesNotMatch(unconfirmed, /任務已保留在未歸位/u);
    assert.match(taskPlacementFailureMessage(error, true), /任務已保留在未歸位/u);
    return true;
  });
});
