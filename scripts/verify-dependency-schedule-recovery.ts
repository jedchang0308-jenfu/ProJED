import assert from 'node:assert/strict';
import { DependencyScheduleRecovery, type ScheduleGroup, type ScheduleGroupResult, type ScheduleRecoveryOperation, type ScheduleRecoveryPorts } from '../src/features/dependencySchedule/recovery';
import { parseScheduleCommand, sameScheduleSnapshot, scheduleSnapshot } from '../shared/dependencySchedule';
import type { TaskNode } from '../src/types';

class MemoryStorage {
  values = new Map<string, string>(); failWrites = false;
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { if (this.failWrites) throw new Error('disk full'); this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}
const task = (id: string, boardId: string): TaskNode => ({ id, boardId, workspaceId: 'workspace', title: id,
  parentId: null, order: 0, status: 'todo', startDate: '2026-12-01', endDate: '2026-12-02', createdAt: 1, updatedAt: 1 });
const tick = () => new Promise(resolve => setTimeout(resolve, 1));
async function settled(recovery: DependencyScheduleRecovery) {
  for (let index = 0; recovery.getSnapshot().inFlight && index < 500; index++) await tick();
  assert.equal(recovery.getSnapshot().inFlight, 0, 'bounded recovery settles');
}
function harness(count = 3) {
  const storage = new MemoryStorage(); let account: string | null = 'account';
  const nodes = Object.fromEntries(Array.from({ length: count }, (_, index) => [String(index), task(String(index), `board-${index}`)]));
  const before = structuredClone(nodes);
  const after = Object.fromEntries(Object.values(nodes).map(node => [node.id, { ...node, endDate: '2026-12-09', updatedAt: 2 }]));
  const patches = Object.fromEntries(Object.keys(nodes).map(id => [id, { endDate: '2026-12-09' }]));
  const receipts = new Map<string, string>(); const events: string[] = []; const confirmed: string[] = []; const calls: string[] = [];
  const denied = new Set<string>(); const fail = new Set<string>(); const lostResponse = new Set<string>(); let readbackDown = false;
  const send = async (_account: string, _workspace: string, group: ScheduleGroup, readOnly: boolean): Promise<ScheduleGroupResult> => {
    calls.push(`${readOnly ? 'read' : 'write'}:${group.boardId}:${group.command.operationId}`);
    if (denied.has(group.boardId)) throw Object.assign(new Error('denied'), { code: 'ACCESS_DENIED' });
    if (readOnly && readbackDown) throw new Error('readback unavailable');
    const fingerprint = JSON.stringify(group.command);
    if (receipts.has(group.command.operationId)) {
      assert.equal(receipts.get(group.command.operationId), fingerprint);
      return { status: 'applied', nodes: group.command.updates.map(update => nodes[update.id]) };
    }
    if (readOnly) return { status: 'not-applied', nodes: group.command.updates.map(update => nodes[update.id]) };
    for (const guard of group.command.guards ?? []) {
      const source = nodes[guard.id];
      if (!source || !sameScheduleSnapshot(scheduleSnapshot(source), guard.expected)) throw Object.assign(new Error('source changed'), { code: 'TARGET_CHANGED' });
    }
    if (fail.delete(group.boardId)) throw new Error('transient before commit');
    for (const update of group.command.updates) {
      if (!sameScheduleSnapshot(scheduleSnapshot(nodes[update.id]), update.expected)) throw Object.assign(new Error('changed'), { code: 'TARGET_CHANGED' });
    }
    for (const update of group.command.updates) {
      nodes[update.id] = { ...nodes[update.id], ...update.data } as TaskNode;
      events.push(`${group.command.operationId}:${update.id}`);
    }
    receipts.set(group.command.operationId, fingerprint);
    if (lostResponse.delete(group.boardId)) return new Promise<never>(() => {});
    return { status: 'applied', nodes: group.command.updates.map(update => nodes[update.id]) };
  };
  const onConfirmed = async (_op: ScheduleRecoveryOperation, group: ScheduleGroup, result: ScheduleGroupResult) => {
    if (result.status === 'applied') confirmed.push(group.command.operationId);
  };
  const create = (overrides: Partial<ScheduleRecoveryPorts> = {}) => new DependencyScheduleRecovery({ storage: () => storage, account: () => account,
    send, confirmed: onConfirmed, timeoutMs: 10, ...overrides });
  return { storage, nodes, before, after, patches, receipts, events, confirmed, calls, denied, fail, lostResponse, create, send,
    setAccount: (value: string | null) => { account = value; }, setReadbackDown: (value: boolean) => { readbackDown = value; } };
}

{
  const h = harness(1); h.fail.add('board-0');
  const held = new Set<string>();
  const exclusive: NonNullable<ScheduleRecoveryPorts['exclusive']> = async (account, operation, work) => {
    const key = `${account}:${operation}`;
    if (held.has(key)) return false;
    held.add(key); try { await work(); return true; } finally { held.delete(key); }
  };
  const initial = h.create({ exclusive }); initial.start('account', h.before, h.after, h.patches); await settled(initial);
  const id = initial.getSnapshot().operations[0].operationId;
  let release!: () => void; let effects = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = h.create({ exclusive, confirmed: async () => { effects++; await gate; } });
  const second = h.create({ exclusive, confirmed: async () => { effects++; } });
  second.refresh(); // deliberately retain a stale in-memory copy before the winner writes.
  const active = first.retry(id);
  for (let index = 0; effects === 0 && index < 100; index++) await tick();
  assert.equal(effects, 1);
  await second.retry(id); await second.dismissConflicts(id);
  assert.equal(effects, 1, 'cross-instance lock excludes duplicate meeting effects and dismissal');
  release(); await active; await second.retry(id); second.refresh();
  assert.equal(second.getSnapshot().operations.length, 0, 'stale instance cannot restore completed groups');
  assert.equal(h.events.length, 1);
}
{
  const h = harness(1); let meeting: 'pending' | 'closed' = 'pending';
  const r = h.create({ confirmed: async () => meeting === 'pending' ? 'meeting-pending' : 'meeting-closed' });
  r.start('account', h.before, h.after, h.patches, 'segment', undefined,
    { recordId: 'original-meeting', workspaceId: 'workspace', boardId: 'board-0' });
  await settled(r); const id = r.getSnapshot().operations[0].operationId;
  assert.equal(r.getSnapshot().operations[0].groups[0].phase, 'applied');
  assert.equal(r.getSnapshot().operations[0].groups[0].effectsDone, false);
  assert.equal(r.getSnapshot().operations[0].groups[0].meetingStatus, 'pending');
  meeting = 'closed'; await r.retry(id);
  assert.equal(r.getSnapshot().operations[0].groups[0].meetingStatus, 'closed');
  assert.equal(h.events.length, 1, 'meeting retries read receipts without replaying task writes');
  await r.acknowledgeUnrecordedMeeting(id);
  assert.equal(r.getSnapshot().operations.length, 0);
  assert.equal(h.nodes['0'].endDate, '2026-12-09', 'explicit meeting omission preserves committed task changes');
}
{
  const h = harness(1);
  const r = h.create({ send: async (...args) => {
    const result = await h.send(...args);
    if (!args[3]) h.storage.failWrites = true;
    return result;
  } });
  r.start('account', h.before, h.after, h.patches); await settled(r);
  assert.ok(r.getSnapshot().error, 'post-commit quota failure remains visible');
  r.refresh(); assert.ok(r.getSnapshot().error, 'refresh cannot erase unresolved storage failure');
  assert.equal(h.events.length, 1);
  h.storage.failWrites = false;
  const recovered = h.create(); recovered.refresh(); await recovered.retry(recovered.getSnapshot().operations[0].operationId);
  assert.equal(recovered.getSnapshot().operations.length, 0); assert.equal(h.events.length, 1);
}

{
  const h = harness(); h.fail.add('board-1'); const first = h.create();
  assert.equal(first.start('account', h.before, h.after, h.patches), true); await settled(first);
  const pending = first.getSnapshot().operations[0];
  assert.deepEqual(pending.groups.map(group => group.phase), ['applied', 'uncertain', 'applied']);
  assert.equal(h.events.length, 2, 'failed group has no activity');
  const failedId = pending.groups[1].command.operationId;
  const second = h.create(); second.refresh();
  assert.equal(second.getSnapshot().operations[0].operationId, pending.operationId, 'reload retains operation id');
  const start = h.calls.length; await second.retry(pending.operationId);
  assert.equal(second.getSnapshot().operations.length, 0);
  assert.equal(h.events.length, 3);
  assert.deepEqual(h.calls.slice(start).map(call => call.split(':')[1]), ['board-1', 'board-1'], 'retry only unfinished board');
  assert.ok(h.calls.slice(start).every(call => call.endsWith(failedId)), 'same immutable group id on retry');
}
{
  const h = harness(1); h.lostResponse.add('board-0'); const first = h.create();
  first.start('account', h.before, h.after, h.patches); await settled(first);
  const pending = first.getSnapshot().operations[0]; assert.equal(pending.groups[0].phase, 'uncertain');
  h.nodes['0'].endDate = '2026-12-20';
  const second = h.create(); const start = h.calls.length; await second.retry(pending.operationId);
  assert.equal(h.nodes['0'].endDate, '2026-12-20', 'lost-response retry preserves a later edit');
  assert.equal(h.events.length, 1, 'lost-response retry never duplicates activity');
  assert.equal(h.calls.length - start, 1, 'applied receipt requires no second write');
}
{
  const h = harness(1); h.fail.add('board-0'); const r = h.create(); r.start('account', h.before, h.after, h.patches); await settled(r);
  const id = r.getSnapshot().operations[0].operationId;
  h.setReadbackDown(true); const start = h.calls.length; await r.retry(id);
  assert.equal(h.calls.length - start, 1); assert.equal(h.events.length, 0, 'unknown readback never blind-resends');
  assert.equal(r.getSnapshot().operations.length, 1);
}
{
  const h = harness(1); h.nodes['0'].endDate = '2026-12-30'; const r = h.create();
  r.start('account', h.before, h.after, h.patches); await settled(r);
  const id = r.getSnapshot().operations[0].operationId;
  assert.equal(r.getSnapshot().operations[0].groups[0].phase, 'conflict'); assert.equal(h.events.length, 0);
  await r.dismissConflicts(id); assert.equal(r.getSnapshot().operations.length, 0);
  assert.equal(h.nodes['0'].endDate, '2026-12-30');
}
{
  const h = harness(1); h.fail.add('board-0'); const r = h.create(); r.start('account', h.before, h.after, h.patches); await settled(r);
  const id = r.getSnapshot().operations[0].operationId; h.denied.add('board-0');
  await r.retry(id); assert.equal(r.getSnapshot().operations[0].groups[0].phase, 'denied'); assert.equal(h.events.length, 0);
  h.setAccount('other'); r.refresh(); assert.equal(r.getSnapshot().operations.length, 0);
  const start = h.calls.length; await r.retry(id); assert.equal(h.calls.length, start, 'other account cannot replay');
  h.setAccount('account'); r.refresh(); assert.equal(r.getSnapshot().operations.length, 1, 'owner retains revocation recovery');
}
{
  const h = harness(1);
  const root = task('root', 'source-board'); h.nodes.root = { ...root, endDate: '2026-12-09' };
  h.fail.add('board-0'); const r = h.create();
  r.start('account', h.before, h.after, h.patches, undefined, h.nodes.root); await settled(r);
  const id = r.getSnapshot().operations[0].operationId;
  h.nodes.root.endDate = '2026-12-20'; await r.retry(id);
  assert.equal(r.getSnapshot().operations[0].groups[0].phase, 'conflict');
  assert.equal(h.nodes['0'].endDate, '2026-12-02', 'a later source edit blocks stale downstream retry');
  assert.equal(h.events.length, 0);
}
{
  const h = harness(1); h.storage.failWrites = true; const r = h.create();
  assert.equal(r.start('account', h.before, h.after, h.patches), false); assert.equal(h.calls.length, 0, 'no request before durable journal');
  assert.ok(r.getSnapshot().error);
}
{
  const h = harness(201);
  for (const node of Object.values(h.before)) node.boardId = 'one-board';
  for (const node of Object.values(h.after)) node.boardId = 'one-board';
  h.denied.add('one-board'); const r = h.create(); r.start('account', h.before, h.after, h.patches); await settled(r);
  assert.deepEqual(r.getSnapshot().operations[0].groups.map(group => group.command.updates.length), [100, 100, 1]);
  assert.throws(() => parseScheduleCommand({ operationId: 'huge', updates: Array.from({ length: 101 }, (_, index) =>
    ({ id: String(index), expected: scheduleSnapshot(task(String(index), 'x')), data: { endDate: '2026-12-09' } })) }));
}

// Exercise the actual local provider's atomic tasks/activity/receipt envelope.
{
  const storage = new MemoryStorage();
  Object.assign(globalThis, { localStorage: storage, window: { localStorage: storage, setTimeout, clearTimeout } });
  const { localTestNodeService, localTestStorage } = await import('../src/services/localTestService');
  const node = task('local', 'local-board'); storage.setItem('projed-local-test.nodes', JSON.stringify({ local: node }));
  const command = parseScheduleCommand({ operationId: 'local-operation', updates: [{ id: node.id, expected: scheduleSnapshot(node), data: { endDate: '2026-12-09' } }] });
  const first = await localTestNodeService.commitDependencySchedule('workspace', 'local-board', command, 'account');
  assert.equal(first.status, 'applied'); assert.equal(localTestStorage.readNodes().local.endDate, '2026-12-09');
  await localTestNodeService.update('workspace', 'local-board', 'local', { endDate: '2026-12-20' });
  await localTestNodeService.commitDependencySchedule('workspace', 'local-board', command, 'account');
  assert.equal(localTestStorage.readNodes().local.endDate, '2026-12-20');
  assert.equal(localTestStorage.readActivityEvents().length, 1, 'real local provider replays no activity');
  const changed = parseScheduleCommand({ ...command, updates: [{ ...command.updates[0], data: { endDate: '2026-12-10' } }] });
  await assert.rejects(localTestNodeService.commitDependencySchedule('workspace', 'local-board', changed, 'account'), /OPERATION_ID_CONFLICT/);
  const deniedLog = parseScheduleCommand({ operationId: 'local-edit-only', updates: [{ id: node.id, expected: scheduleSnapshot(localTestStorage.readNodes().local), data: { endDate: '2026-12-21' } }] });
  await localTestNodeService.commitDependencySchedule('workspace', 'local-board', deniedLog, 'account', false, false);
  assert.equal(localTestStorage.readActivityEvents().length, 1, 'edit capability does not expand write_activity');
  const source = task('source', 'source-board'); await localTestNodeService.create('workspace', 'source-board', source);
  await localTestNodeService.update('workspace', 'source-board', source.id, { endDate: '2026-12-22' });
  const sourceCommand = parseScheduleCommand({ operationId: 'source-confirmed',
    guards: [{ id: source.id, workspaceId: source.workspaceId, boardId: source.boardId, expected: scheduleSnapshot(localTestStorage.readNodes().source) }],
    updates: [{ id: node.id, expected: scheduleSnapshot(localTestStorage.readNodes().local), data: { endDate: '2026-12-22' } }] });
  await localTestNodeService.commitDependencySchedule('workspace', 'local-board', sourceCommand, 'account');
  assert.equal(localTestStorage.readNodes().local.endDate, '2026-12-22', 'normal confirmed root date persists downstream');
}
console.log('PASS dependency schedule recovery: partial failure/retry/reload/lost response/CAS/revocation/account scope/limits/local atomic activity');
