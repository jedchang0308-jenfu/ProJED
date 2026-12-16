import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DomainWriteRepository } from '../../../server/domainWrite.js';
import { readFileSync } from 'node:fs';
import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';
import { CollaborationWriteRepository } from '../../../server/collaborationWrite.js';
import { sha256, type RuntimeConfig } from '../../../server/config.js';
import { RuntimeDatabase, type DatabaseLease } from '../../../server/db.js';
import { DomainReadRepository, resolveBoard, type DomainTask } from '../../../server/domainRead.js';
import { commands } from '../../../server/aiBusiness.js';
import { KernelError } from '../../../server/errors.js';
import { TaskWorkbenchRepository } from '../../../server/taskWorkbench.js';
import { createKernelHttpServer } from '../../../server/http.js';

// One loopback request at a time on our own pool. Count all issued SQL including
// transaction control. Only classify result sets, never retain SQL or parameters.
class TaskSaveDatabase extends RuntimeDatabase {
  counters = { sql: 0, taskQueries: 0, taskRows: 0, parentRows: 0, tagRows: 0 };

  override async checkout(): Promise<DatabaseLease> {
    const lease = await super.checkout();
    const client = new Proxy(lease.client, {
      get: (target, key) => {
        if (key !== 'query') return Reflect.get(target, key);
        return async (sql: string, values?: unknown[]) => {
          this.counters.sql++;
          const result = await target.query(sql, values);
          if (sql.includes('item.id::text AS storage_id, item.legacy_task_id')) {
            this.counters.taskQueries++;
            this.counters.taskRows += result.rows.length;
          } else if (sql.includes('SELECT id::text, legacy_task_id FROM projed_core.wbs_items')) {
            this.counters.parentRows += result.rows.length;
          } else if (sql.includes('FROM projed_core.wbs_item_tags assignment')) {
            this.counters.tagRows += result.rows.length;
          }
          return result;
        };
      },
    });
    return { client, release: lease.release };
  }
}

export async function verifyTaskSavePostgres(
  config: RuntimeConfig, owner: ServerActorV1, viewer: ServerActorV1, outsider: ServerActorV1,
): Promise<void> {
  assert.equal(config.env, 'disposable');
  assert.match(config.binding.databaseName, /^dev139_s3_[0-9a-f]{32}$/u);
  const database = new TaskSaveDatabase(config);
  const reads = new DomainReadRepository();
  const collaboration = new CollaborationWriteRepository(reads);
  const http = createKernelHttpServer({ ...config, host: '127.0.0.1', port: 0 }, database,
    config.profile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) })), {
      resolveActor: async request => request.headers['x-test-role'] === 'viewer' ? viewer : owner,
    });
  const address = await http.listen();
  const origin = `http://${address.host}:${address.port}`;
  let workspaceId: string | undefined;
  try {
    const workspace = await runActorTransaction(database, config, owner,
      port => collaboration.createWorkspace(port, { title: 'Task save' }));
    const ws = workspace.id;
    workspaceId = ws;
    const board = await runActorTransaction(database, config, owner,
      port => collaboration.createBoard(port, ws, { title: 'Save fixture' }));
    const url = `${origin}/api/v1/workspaces/${ws}/boards/${board.id}/tasks`;
    const send = async (id: string | null, data: unknown, actor = owner) => {
      const response = await fetch(id ? `${url}/${id}` : `${url}:batch-update`, {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(data),
        headers: {
          origin, 'content-type': 'application/json', 'x-test-role': actor === viewer ? 'viewer' : 'owner',
          'x-projed-expected-account-id': actor.localUserId, 'x-projed-expected-context-id': actor.contextId,
        },
      });
      return { status: response.status, requestId: response.headers.get('x-request-id'), body: await response.json() };
    };
    const scope = await runActorTransaction(database, config, owner, port => resolveBoard(port, ws, board.id));
    for (let first = 1; first <= 1000; first += 100) {
      await runActorTransaction(database, config, owner, port => port.query(`
        INSERT INTO projed_core.wbs_items(id, tenant_id, project_id, legacy_task_id, title, status, sort_order)
        SELECT gen_random_uuid(), $1, $2, 'task-'||n, 'Task '||n, 'todo', n
          FROM generate_series($3::int, $4::int) AS n`, [scope.tenantId, scope.id, first, first + 99]));
    }
    const list = () => runActorTransaction(database, config, owner, port => reads.listTasks(port, ws, board.id));
    const tasks = await list();
    assert.equal(tasks.length, 1000);
    const measure = process.env.PROJED_QA_TASK_SAVE_MEASURE === '1';
    const measurements = [];
    for (const size of [1, 10, 100]) {
      const target = tasks.slice(0, size).reverse();
      const samples = [];
      for (let round = measure ? -1 : 0; round < (measure ? 5 : 1); round++) {
        const updates = target.map(({ id, storageId }, index) => ({
          id: index % 2 === 0 ? storageId : id,
          data: { startDate: round % 2 === 0 ? '2026-10-01' : null },
        }));
        database.counters = { sql: 0, taskQueries: 0, taskRows: 0, parentRows: 0, tagRows: 0 };
        const start = performance.now();
        const response = size === 1 ? await send(updates[0]!.id, updates[0]!.data) : await send(null, { updates });
        const ms = Math.round((performance.now() - start) * 10) / 10;
        samples.push({ round, ms, status: response.status, code: response.body.error?.code, ...database.counters });
        if (response.status === 200) {
          const rows: DomainTask[] = size === 1 ? [response.body.data] : response.body.data;
          assert.deepEqual(rows.map(row => row.id), target.map(row => row.id));
          assert.ok(rows.every(row => (row.startDate ?? null) === updates[0]!.data.startDate));
        }
      }
      console.log('DEV147_TASK_SAVE=' + JSON.stringify({ size, samples }));
      measurements.push({ size, samples });
    }
    const inviteToken = randomUUID();
    await runActorTransaction(database, config, owner, port => collaboration.createInvite(port, ws, board.id, {
      email: 'a@example.invalid', tokenHash: createHash('sha256').update(inviteToken).digest('hex'),
      expiresAt: Date.now() + 60_000, defaultRole: 'viewer',
    }));
    await runActorTransaction(database, config, viewer, port => collaboration.acceptInvite(port, inviteToken));
    const writer = new DomainWriteRepository(reads);
    await runActorTransaction(database, config, owner, port => writer.createTag(port, ws,
      { id: 'save-tag', name: 'Save', color: 'green', order: 1 }));
    const [one, two, parent] = tasks;
    assert.ok(one && two && parent);
    const original = {
      startDate: '2026-01-01', endDate: '2026-01-03', parentId: parent.id,
      assigneeIds: [owner.localUserId], collaboratorIds: [viewer.localUserId], tagIds: ['save-tag'],
      detailNotes: [{ id: 'note', title: 'Keep', content: 'Keep' }],
    };
    const reload = () => runActorTransaction(database, config, owner,
      port => reads.listTasks(port, ws, board.id, [one.id, two.id]));
    const success = async (id: string | null, body: unknown) => {
      const response = await send(id, body);
      assert.equal(response.status, 200);
      return response.body.data;
    };
    const initial = await success(null, { updates: [
      { id: two.storageId, data: original }, { id: one.id, data: original },
    ] });
    assert.deepEqual(initial, (await reload()).reverse());
    assert.equal(initial[0].parentId, parent.id);
    assert.deepEqual(initial[1].tagIds, original.tagIds);

    const clear = { startDate: null, endDate: null, assigneeIds: [] };
    const before = await reload();
    const reject = async (id: string | null, data: unknown, status: number, code: string,
      details?: { reason: string; field: string }, actor = owner) => {
      const response = await send(id, data, actor);
      assert.equal(response.status, status);
      assert.ok(response.requestId);
      assert.deepEqual(response.body, { error: {
        code, requestId: response.requestId, retryable: false, ...(details && { details }),
      } });
      assert.deepEqual(await reload(), before);
    };
    await reject(null, { updates: [
      { id: one.id, data: clear }, { id: two.id, data: { startDate: '2026-01-04' } },
    ] }, 400, 'DOMAIN_DATA_INVALID', { field: 'endDate', reason: 'DATE_ORDER' });
    await reject(one.id, { startDate: '' }, 400, 'DOMAIN_DATA_INVALID', { field: 'startDate', reason: 'DATE_FORMAT' });
    await reject(two.id, { endDate: '2026-02-29' }, 400, 'DOMAIN_DATA_INVALID', { field: 'endDate', reason: 'DATE_FORMAT' });
    await reject(one.id, { unsupported: 'ignored?' }, 400, 'DOMAIN_DATA_INVALID');
    await reject(null, { updates: [{ id: one.id, data: clear }] }, 403, 'ACCESS_DENIED', undefined, viewer);
    for (const field of ['assigneeIds', 'collaboratorIds']) {
      await reject(one.id, { [field]: [outsider.localUserId] }, 400, 'DOMAIN_DATA_INVALID', { field, reason: 'NOT_BOARD_MEMBER' });
    }
    await reject(null, { updates: [
      { id: one.id, data: clear }, { id: 'private-task', data: clear },
    ] }, 404, 'RESOURCE_NOT_FOUND');

    const locked = await success(one.id, { isDurationLocked: true });
    assert.equal(locked.assigneeId, owner.localUserId);
    const blocked = await send(one.id, { startDate: null });
    assert.equal(blocked.status, 400);
    assert.deepEqual(blocked.body.error.details, { reason: 'DURATION_LOCKED', field: 'startDate' });
    assert.deepEqual((await reload())[0], locked);
    const updates = [
      { id: two.id, data: clear },
      { id: one.storageId, data: { ...clear, isDurationLocked: false, assigneeId: owner.localUserId } },
    ];
    const cleared = await success(null, { updates });
    assert.deepEqual(cleared, (await reload()).reverse());
    for (const task of cleared) {
      assert.equal(task.startDate, undefined);
      assert.equal(task.endDate, undefined);
      assert.equal(task.assigneeId, undefined);
      assert.deepEqual(task.assigneeIds, []);
      assert.deepEqual(task.collaboratorIds, original.collaboratorIds);
      assert.deepEqual(task.detailNotes, original.detailNotes);
      assert.equal(task.parentId, parent.id);
      assert.deepEqual(task.tagIds, original.tagIds);
    }
    assert.equal(cleared[1].isDurationLocked, false);
    const lockWithoutStart = await send(one.id, { isDurationLocked: true });
    assert.equal(lockWithoutStart.status, 400);
    assert.deepEqual(lockWithoutStart.body.error.details, { reason: 'DURATION_LOCKED', field: 'startDate' });
    await assert.rejects(runActorTransaction(database, config, owner, port => writer.createTask(port, ws, board.id, {
      id: 'no-start', title: 'No start', status: 'todo', parentId: null, order: 1001, isDurationLocked: true,
    })), (error: unknown) => error instanceof KernelError && error.code === 'DOMAIN_DATA_INVALID');
    assert.deepEqual(cleared, (await reload()).reverse());
    const duplicates: DomainTask[] = await success(null, { updates: [
      { id: one.id, data: { startDate: '2026-02-01', assigneeIds: [owner.localUserId, viewer.localUserId], collaboratorIds: [] } },
      { id: two.storageId, data: { parentId: null, tagIds: [] } },
      { id: one.storageId, data: { startDate: null, assigneeIds: [viewer.localUserId, owner.localUserId] } },
    ] });
    assert.deepEqual(duplicates.map(({ id, startDate, assigneeId }) => [id, startDate, assigneeId]), [
      [one.id, '2026-02-01', owner.localUserId], [two.id, undefined, undefined], [one.id, undefined, viewer.localUserId],
    ]);
    assert.deepEqual([duplicates[2], duplicates[1]], await reload());
    // The native AI command uses the actor's transaction, without a live integration.
    const aiPatch = (actor: ServerActorV1) => runActorTransaction(database, config, actor,
      port => commands['tasks.update']!(port, actor, { workspaceId: ws, boardId: board.id, id: one.id, value: clear }));
    const dated = await success(one.id, { startDate: original.startDate, endDate: original.endDate });
    await assert.rejects(aiPatch(viewer), (error: unknown) => error instanceof KernelError && error.code === 'ACCESS_DENIED');
    assert.deepEqual((await reload())[0], dated);
    const aiCleared = await aiPatch(owner) as DomainTask;
    assert.deepEqual((await reload())[0], aiCleared);
    assert.equal(aiCleared.startDate, undefined);
    assert.equal(aiCleared.endDate, undefined);
    assert.deepEqual(aiCleared.assigneeIds, []);
    assert.equal(aiCleared.assigneeId, undefined);

    const workbench = new TaskWorkbenchRepository();
    const id = randomUUID();
    const upsert = (value: unknown, expected?: unknown) => runActorTransaction(database, config, owner,
      port => workbench.upsert(port, id, value, expected));
    const unplaced = await upsert({
      id, workspaceId: ws, boardId: '__task_workbench_unplaced__', parentId: null, order: 1,
      title: 'Unplaced', status: 'todo', assigneeIds: original.assigneeIds,
      startDate: original.startDate, endDate: original.endDate, detailNotes: original.detailNotes,
    });
    try {
      const saved = await upsert({ ...unplaced, ...clear }, unplaced);
      assert.deepEqual(saved.assigneeIds, []);
      assert.equal(saved.assigneeId, undefined);
      assert.equal(saved.startDate, undefined);
      assert.equal(saved.endDate, undefined);
      assert.deepEqual(saved.detailNotes, unplaced.detailNotes);
      for (const patch of [{isDurationLocked:true}, {startDate:'0000-01-01'}]) {
        await assert.rejects(upsert({...saved,...patch},saved),
          (error: unknown) => error instanceof KernelError && error.code === 'DOMAIN_DATA_INVALID');
      }
      await assert.rejects(upsert({ ...unplaced, title: 'Stale' }, unplaced),
        (error: unknown) => error instanceof KernelError && error.code === 'REVISION_CONFLICT');
      const find = (actor: ServerActorV1) => runActorTransaction(database, config, actor,
        async port => (await workbench.list(port)).find(item => item.id === id));
      assert.deepEqual(await find(owner), saved);
      assert.equal(await find(viewer), undefined);
    } finally {
      await runActorTransaction(database, config, owner, port => workbench.remove(port, id));
    }
    for (const { size, samples } of measurements) {
      for (const sample of samples) {
        assert.equal(sample.status, 200, sample.code);
        assert.equal(sample.taskQueries, 1);
        assert.equal(sample.taskRows, size);
      }
    }
  } finally {
    try {
      if (workspaceId) await runActorTransaction(database, config, owner,
        port => collaboration.deleteWorkspace(port, workspaceId!));
    } finally { await http.shutdown(); }
  }
}
