import assert from 'node:assert/strict';
import test from 'node:test';

import { createHttpCollaborationAdapter } from '../../../src/services/httpApi/collaborationAdapter';
import { createHttpDomainReadAdapter } from '../../../src/services/httpApi/domainReadAdapter';
import { createHttpDomainWriteAdapter } from '../../../src/services/httpApi/domainWriteAdapter';
import { HttpApiClient } from '../../../src/services/httpApi/httpApiClient';
import { createHttpRagAdapter } from '../../../src/services/httpApi/ragAdapter';
import { createHttpRecordActivityAdapter } from '../../../src/services/httpApi/recordActivityAdapter';
import { createHttpTaskTrackingAdapter } from '../../../src/services/httpApi/taskTrackingAdapter';
import { createHttpTaskWorkbenchAdapter } from '../../../src/services/httpApi/taskWorkbenchAdapter';

test('workspace and board routes encode each reference once and keep the board root unsuffixed', async () => {
  const paths: string[] = [];
  const client = new HttpApiClient(async input => {
    paths.push(String(input));
    return Response.json({ data: [] });
  });
  const workspace = 'team #1';
  const board = '板%2F?';
  await createHttpDomainReadAdapter(client).listBoardMembers(workspace, board);
  await createHttpRecordActivityAdapter(client).listRecordsByTask(workspace, board, 'a+b');
  await createHttpDomainWriteAdapter(client).deleteTag(workspace, 'tag?');
  await createHttpCollaborationAdapter(client).deleteBoard(workspace, board);
  const base = '/api/v1/workspaces/team%20%231/boards/%E6%9D%BF%252F%3F';
  assert.deepEqual(paths, [
    `${base}/members`, `${base}/tasks/a%2Bb/records`, '/api/v1/workspaces/team%20%231/tags/tag%3F', base,
  ]);
});

test('invalid references retain their endpoint errors and never reach transport', async () => {
  let requests = 0;
  const client = new HttpApiClient(async () => { requests++; return Response.json({ data: [] }); });
  for (const ref of ['', ' a', 'a ', '.', '..', 'a/b', 'a\\b', 'a\u0000b', 'a\u007fb']) {
    await assert.rejects(createHttpDomainReadAdapter(client).listTags(ref), { message: 'HTTP_API_INVALID_WORKSPACE_REF' });
    await assert.rejects(createHttpCollaborationAdapter(client).deleteBoard('w', ref), { message: 'HTTP_API_INVALID_BOARD_REF' });
    await assert.rejects(createHttpDomainWriteAdapter(client).deleteTask('w', 'b', ref), { message: 'HTTP_API_INVALID_TASK_REF' });
    await assert.rejects(createHttpRecordActivityAdapter(client).archiveRecord('w', 'b', ref), { message: 'HTTP_API_INVALID_RECORD_REF' });
    await assert.rejects(createHttpTaskTrackingAdapter(client).listByWorkspace(ref), { message: 'HTTP_API_INVALID_TRACKING_REF' });
    await assert.rejects(createHttpRagAdapter(client).query({ tenantId: 'w', projectId: ref, query: 'q' }),
      { message: 'HTTP_API_INVALID_RAG_PROJECT_REF' });
  }
  assert.equal(requests, 0);
});

test('adapters distinguish malformed envelopes, missing data and empty lists', async () => {
  let body: unknown = [];
  const client = new HttpApiClient(async () => Response.json(body));
  const invites = createHttpCollaborationAdapter(client);
  const records = createHttpRecordActivityAdapter(client);
  await assert.rejects(invites.listPendingInvites('w', 'b'), { message: 'HTTP_API_INVALID_INVITES_ENVELOPE' });
  await assert.rejects(records.listRecords('w', 'b'), { message: 'HTTP_API_INVALID_RECORDS_ENVELOPE' });
  body = {};
  await assert.rejects(invites.listPendingInvites('w', 'b'), { message: 'HTTP_API_INVALID_INVITES_DATA' });
  await assert.rejects(records.listRecords('w', 'b'), { message: 'HTTP_API_INVALID_RECORDS_DATA' });
  await assert.rejects(createHttpTaskWorkbenchAdapter(client).list({ accountId: 'a', contextId: 'c' }),
    { message: 'HTTP_API_INVALID_UNPLACED_LIST_ENVELOPE' });
  await assert.rejects(createHttpDomainWriteAdapter(client).updateTag('w', 't', { name: 'Tag' }),
    { message: 'HTTP_API_INVALID_TAG_UPDATE_ENVELOPE' });
  body = { data: {} };
  await assert.rejects(invites.listPendingInvites('w', 'b'), { message: 'HTTP_API_INVALID_INVITES_DATA' });
  await assert.rejects(records.listRecords('w', 'b'), { message: 'HTTP_API_INVALID_RECORDS_DATA' });
  body = { data: [] };
  assert.deepEqual(await invites.listPendingInvites('w', 'b'), []);
  assert.deepEqual(await records.listRecords('w', 'b'), []);
});
