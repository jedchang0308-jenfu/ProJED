import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createHttpDomainWriteAdapter } from '../../../src/services/httpApi/domainWriteAdapter.js';
import { HttpApiClient, HttpApiError } from '../../../src/services/httpApi/httpApiClient.js';
import type { TaskNode } from '../../../src/types/index.js';

/** Two real boards in the fixture's isolated workspace. An outdated second
 * group must roll back completely, without invalidating the first receipt. */
export async function verifyDependencySchedulePostgres(
  owner: HttpApiClient, reader: HttpApiClient, workspaceId: string, firstBoard: string, secondBoard: string,
  countDateEvents: () => Promise<number>, setMemberEdit: (enabled: boolean) => Promise<void>,
) {
  const writer = createHttpDomainWriteAdapter(owner);
  const create = (boardId: string, id: string) => writer.createTask(workspaceId, boardId, {
    id, boardId, workspaceId, parentId: null, title: id, order: 0, status: 'todo',
    startDate: '2026-12-01', endDate: '2026-12-02', isArchived: false, isDurationLocked: false,
  });
  const [first, left, right] = await Promise.all([
    create(firstBoard, 'schedule-first'), create(secondBoard, 'schedule-left'), create(secondBoard, 'schedule-right'),
  ]);
  const row = (node: TaskNode) => ({
    id: node.id, expected: { startDate: node.startDate ?? null, endDate: node.endDate ?? null,
      status: node.status, isArchived: Boolean(node.isArchived), isDurationLocked: node.isDurationLocked ?? null },
    data: { startDate: '2026-12-04', endDate: '2026-12-05' },
  });
  const firstGroup = { operationId: randomUUID(), updates: [row(first)] };
  const secondGroup = { operationId: randomUUID(), updates: [row(left), row(right)] };
  const call = async (client: HttpApiClient, board: string, action: 'commit-schedule' | 'schedule-status', body: typeof firstGroup) => {
    return createHttpDomainWriteAdapter(client).commitDependencySchedule(workspaceId, board, body, action === 'schedule-status');
  };
  const fails = (request: Promise<unknown>, status: number) => assert.rejects(request, (error: unknown) =>
    error instanceof HttpApiError && error.status === status);
  const source = await create(firstBoard, 'schedule-source');
  const guarded = { operationId: randomUUID(), updates: [row(left)],
    guards: [{ workspaceId, boardId: firstBoard, id: source.id, expected: row(source).expected }] };
  await writer.updateTask(workspaceId, firstBoard, source.id, { endDate: '2026-12-11' });
  await fails(call(owner, secondBoard, 'commit-schedule', guarded), 409);
  const guardedStatus = await call(owner, secondBoard, 'schedule-status', guarded);
  assert.equal(guardedStatus.status, 'not-applied');
  assert.equal(guardedStatus.nodes.find(node => node.id === left.id)?.startDate, '2026-12-01');
  const initialEvents = await countDateEvents();
  assert.equal((await call(owner, firstBoard, 'schedule-status', firstGroup)).status, 'not-applied');
  const [applied, replay] = await Promise.all([
    call(owner, firstBoard, 'commit-schedule', firstGroup), call(owner, firstBoard, 'commit-schedule', firstGroup),
  ]);
  assert.equal(applied.status, 'applied');
  assert.equal(replay.status, 'applied');
  assert.equal(await countDateEvents(), initialEvents + 1);
  await writer.updateTask(workspaceId, firstBoard, first.id, { endDate: '2026-12-12' });
  for (const action of ['schedule-status', 'commit-schedule'] as const) {
    const receipt = await call(owner, firstBoard, action, firstGroup);
    assert.equal(receipt.status, 'applied');
    assert.equal(receipt.nodes.find(node => node.id === first.id)?.endDate, '2026-12-12');
  }
  await fails(call(owner, firstBoard, 'commit-schedule', {
    ...firstGroup, updates: [{ ...row(first), data: { startDate: '2026-12-21', endDate: '2026-12-22' } }],
  }), 409);

  // A concurrent edit advanced only one row. Neither row in this group commits.
  await writer.updateTask(workspaceId, secondBoard, right.id, { endDate: '2026-12-20' });
  await fails(call(owner, secondBoard, 'commit-schedule', secondGroup), 409);
  const missed = await call(owner, secondBoard, 'schedule-status', secondGroup);
  assert.equal(missed.status, 'not-applied');
  assert.equal(missed.nodes.find(node => node.id === left.id)?.startDate, '2026-12-01');
  assert.equal(missed.nodes.find(node => node.id === right.id)?.endDate, '2026-12-20');
  const revised = { operationId: randomUUID(), updates: [row(left)] };
  assert.equal((await call(owner, secondBoard, 'commit-schedule', revised)).status, 'applied');
  // This member may read/create on secondBoard but cannot edit or recover another actor's operation.
  for (const action of ['schedule-status', 'commit-schedule'] as const) {
    await fails(call(reader, secondBoard, action, revised), 403);
  }
  // edit_task is independent from write_activity. The board receipt still
  // records the operation; this actor cannot create a separate activity row.
  await setMemberEdit(true);
  const memberTask = await create(secondBoard, 'schedule-edit-only');
  const memberGroup = { operationId: revised.operationId, updates: [row(memberTask)] };
  assert.equal((await call(reader, secondBoard, 'schedule-status', memberGroup)).status, 'not-applied');
  const beforeMember = await countDateEvents();
  assert.equal((await call(reader, secondBoard, 'commit-schedule', memberGroup)).status, 'applied');
  assert.equal(await countDateEvents(), beforeMember);
  await setMemberEdit(false);
  await fails(call(reader, secondBoard, 'schedule-status', memberGroup), 403);
  console.log('PostgreSQL schedule groups: CAS rollback, selective retry, authoritative replay, receipt isolation and one activity per edit passed');
}
