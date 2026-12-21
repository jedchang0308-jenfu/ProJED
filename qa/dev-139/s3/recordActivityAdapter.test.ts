import assert from 'node:assert/strict';
import test from 'node:test';

import { createHttpRecordActivityAdapter } from '../../../src/services/httpApi/recordActivityAdapter';
import { HttpApiClient } from '../../../src/services/httpApi/httpApiClient';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8' },
});

test('record adapter scopes update identity to the path and strips server-owned fields', async () => {
  const captures: Array<{ path: string; init?: RequestInit }> = [];
  const adapter = createHttpRecordActivityAdapter(new HttpApiClient(async (input, init) => {
    captures.push({ path: String(input), init });
    return json({
      data: {
        id: 'record A', workspaceId: 'workspace A', boardId: 'board?#B', type: 'meeting',
        title: 'Review', content: '', status: 'draft', visibility: 'private', ragEnabled: false,
        createdAt: 1, updatedAt: 1, taskLinks: [],
      },
    });
  }));

  await adapter.upsertRecord('workspace A', 'board?#B', {
    id: 'record A', type: 'meeting', title: 'Review', content: '', status: 'draft',
    visibility: 'private', occurredAt: 1, taskLinks: [],
  });

  assert.equal(captures[0]?.path, '/api/v1/workspaces/workspace%20A/boards/board%3F%23B/records/record%20A');
  assert.equal(captures[0]?.init?.method, 'PUT');
  assert.deepEqual(JSON.parse(String(captures[0]?.init?.body)), {
    id: 'record A', type: 'meeting', title: 'Review', content: '', status: 'draft',
    visibility: 'private', occurredAt: 1, taskLinks: [],
  });
});

test('activity adapter rejects an unknown event type from the server', async () => {
  const adapter = createHttpRecordActivityAdapter(new HttpApiClient(async () => json({ data: [{
    id: 'event-a', workspaceId: 'ws-a', boardId: 'board-a', actorId: null,
    eventType: 'task_updated', entityTable: 'wbs_items', entityId: 'task-a', payload: {}, createdAt: 1,
  }] })));

  await assert.rejects(adapter.listActivity({
    workspaceId: 'ws-a', boardId: 'board-a', scope: 'board', startedAt: 0, endedAt: 1,
  }), /HTTP_API_INVALID_ACTIVITY_EVENT_TYPE/);
});

test('lost meeting response reads the same scoped resource without replay, preserving later input', async () => {
  const storage = new Map<string,string>();
  const original = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{ configurable:true, value:{
    getItem:storage.get.bind(storage),setItem:storage.set.bind(storage),removeItem:storage.delete.bind(storage),
  } });
  try {
    const input = {id:'record-a',type:'meeting' as const,title:'Title',content:'Text',status:'draft' as const,
      visibility:'private' as const,occurredAt:1,taskLinks:[]};
    const calls:string[] = [];
    const client = new HttpApiClient(async (_path,init) => {
      calls.push(init?.method ?? 'GET');
      if (init?.method === 'PUT') throw Error('response lost');
      return json({data: calls.length === 2 ? [] : [{...input,workspaceId:'workspace',boardId:'board',
        updatedBy:'owner',createdAt:1,updatedAt:2,ragEnabled:false}]});
    });
    client.bindExpectedActor({accountId:'owner',contextId:'context'});
    const adapter = createHttpRecordActivityAdapter(client);
    await assert.rejects(adapter.upsertRecord('workspace','board',input),/SAVE_PENDING/);
    await assert.rejects(adapter.upsertRecord('workspace','board',{...input,title:'Later'}),/SAVE_PENDING/);
    assert.equal((await adapter.upsertRecord('workspace','board',input)).id,input.id);
    assert.deepEqual(calls,['PUT','GET','GET']);
    assert.equal(storage.size,0);
  } finally {
    if(original) Object.defineProperty(globalThis,'sessionStorage',original);
    else Reflect.deleteProperty(globalThis,'sessionStorage');
  }
});
