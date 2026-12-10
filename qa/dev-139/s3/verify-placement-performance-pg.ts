import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import pg, { type QueryResultRow } from 'pg';
import { runActorTransaction, type ActorQueryPort, type ServerActorV1 } from '../../../server/actorTransaction.js';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { DomainReadRepository, resolveBoard } from '../../../server/domainRead.js';
import { CollaborationWriteRepository } from '../../../server/collaborationWrite.js';
import { KernelError } from '../../../server/errors.js';
import { TaskWorkbenchRepository, type MoveTaskSubtreeCommand } from '../../../server/taskWorkbench.js';

/** Large-board regression uses only this verifier's nonce PostgreSQL database. */
export async function verifyPlacementPerformancePostgres(
  database: RuntimeDatabase, config: RuntimeConfig, owner: ServerActorV1, outsider: ServerActorV1, workspaceId: string,
): Promise<void> {
  assert.equal(config.env, 'disposable');
  assert.match(config.binding.databaseName, /^dev139_s3_[a-f0-9]{32}$/u);
  const adminUrl = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
  assert.equal(adminUrl.hostname, '127.0.0.1');
  assert.equal(adminUrl.pathname, '/' + config.binding.databaseName);
  assert.equal(Number(adminUrl.port), config.binding.databasePort);
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const repo = new TaskWorkbenchRepository();
  const collaboration = new CollaborationWriteRepository(new DomainReadRepository());
  const board = await runActorTransaction(database, config, owner, port => collaboration.createBoard(port, workspaceId, { title: 'Placement scale fixture' }));
  const identity = await runActorTransaction(database, config, owner, port => resolveBoard(port, workspaceId, board.id), { readOnly: true });
  const prefix = 'placement-scale-' + randomUUID();
  const ids = [0, 1, 2, 3].map(index => prefix + '-' + index);
  const calls: Array<{ sql: string; changed: number }> = [];
  const durations: number[] = [];
  const command = (index: number): MoveTaskSubtreeCommand => ({ commandVersion: 2, operationId: ids[index]!,
    rootTaskId: ids[index]!, expectedSubtreeIds: [ids[index]!], source: { kind: 'account_unplaced' },
    destination: { ownership: { kind: 'board', workspaceId, boardId: board.id }, parentId: null,
      anchorTaskId: index === 3 ? prefix + '-noise-0' : null, position: index === 3 ? 'before' : 'append' }, clientPlatform: 'mobile' });
  const place = (index: number, actor = owner, failAfterRankBatches?: number) => runActorTransaction(database, config, actor, async port => {
    const started = performance.now();
    let rankBatches = 0;
    const measured: ActorQueryPort = { ...port, query: async <R extends QueryResultRow>(sql: string, values?: readonly unknown[]) => {
      if (sql.includes('UPDATE projed_core.wbs_items item') && failAfterRankBatches !== undefined
        && rankBatches++ === failAfterRankBatches) throw new Error('Injected rank write failure');
      const result = await port.query<R>(sql, values);
      calls.push({ sql, changed: result.rowCount ?? 0 });
      return result;
    } };
    const result = await repo.place(measured, command(index));
    durations.push(Math.round(performance.now() - started));
    return result;
  });
  const stored = async () => (await admin.query(`SELECT legacy_task_id,sort_order,updated_at::text FROM projed_core.wbs_items
    WHERE tenant_id=$1::uuid AND project_id=$2::uuid ORDER BY sort_order,legacy_task_id`, [identity.tenantId, identity.id])).rows;
  try {
    await admin.query(`INSERT INTO projed_core.wbs_items(id,tenant_id,project_id,legacy_task_id,title,status,sort_order,node_type,updated_at)
      SELECT md5($3 || sequence)::uuid,$1::uuid,$2::uuid,$3 || sequence,'Scale fixture','todo',sequence,'task',now()-interval '1 day'
      FROM generate_series(0,511) sequence`, [identity.tenantId, identity.id, prefix + '-noise-']);
    for (const id of ids) await runActorTransaction(database, config, owner, port => repo.upsert(port, id, {
      id, workspaceId, boardId: '__task_workbench_unplaced__', parentId: null, title: 'Scale moved task', detailNotes: [],
      status: 'todo', order: 0, assigneeIds: [], collaboratorIds: [], tagIds: [], createdAt: Date.now(), updatedAt: Date.now(), nodeType: 'task', isArchived: false,
    }));
    const before = await stored();
    await assert.rejects(place(0, outsider), error => error instanceof KernelError && [403, 404].includes(error.httpStatus));
    assert.deepEqual(await stored(), before, 'denial leaves the board untouched');
    const placed = await place(0);
    assert.equal(placed.status, 'committed');
    const after = await stored();
    assert.deepEqual(after.filter(row => row.legacy_task_id !== ids[0]), before, 'appending preserves all 512 existing timestamps and ranks');
    assert.equal(after.find(row => row.legacy_task_id === ids[0])?.sort_order, 512);
    assert.equal(calls.filter(call => /^\s*UPDATE projed_core.wbs_items/u.test(call.sql)).length, 1);
    assert.equal(calls.find(call => call.sql.includes('UPDATE projed_core.wbs_items item'))?.changed, 1);
    assert.ok(!calls.some(call => /SELECT id FROM projed_core.wbs_items[\s\S]*FOR UPDATE/u.test(call.sql)), 'no redundant whole-board UPDATE RLS scan');
    const replay = await place(0);
    assert.deepEqual(replay, placed);
    assert.deepEqual(await stored(), after, 'replay does not write again');
    await assert.rejects(place(1, owner, 0), error => error instanceof KernelError && error.code === 'DB_UNAVAILABLE');
    assert.deepEqual(await stored(), after, 'failure after source deletion rolls back insertion and sorting');
    assert.ok((await runActorTransaction(database, config, owner, port => repo.list(port), { readOnly: true })).some(task => task.id === ids[1]));
    const concurrentResults = await Promise.allSettled([place(1), place(2)]);
    let lockTimeoutRetries = 0;
    for (let index = 0; index < concurrentResults.length; index += 1) {
      const result = concurrentResults[index]!;
      if (result.status === 'fulfilled') continue;
      // Slow CI hosts can exceed the unchanged one-second lock wait. Only a
      // confirmed pre-commit lock timeout may be retried, after both settle.
      assert.ok(result.reason instanceof KernelError && result.reason.code === 'DB_UNAVAILABLE'
        && (result.reason.cause as { code?: string })?.code === '55P03');
      const pending = await admin.query('SELECT legacy_task_id FROM projed_core.unplaced_tasks WHERE owner_id=$1::uuid AND legacy_task_id=$2', [owner.localUserId, ids[index + 1]]);
      assert.equal(pending.rowCount, 1, 'timed-out transaction retains its source before retry');
      await place(index + 1);
      lockTimeoutRetries += 1;
    }
    const concurrent = await stored();
    assert.deepEqual(concurrent.map(row => row.sort_order), Array.from({ length: 515 }, (_, index) => index));
    assert.ok(ids.slice(0, 3).every(id => concurrent.filter(row => row.legacy_task_id === id).length === 1));
    const activity = await admin.query(`SELECT count(*)::int AS count FROM projed_core.activity_events
      WHERE tenant_id=$1::uuid AND project_id=$2::uuid AND event_type='task_moved'`, [identity.tenantId, identity.id]);
    assert.equal(activity.rows[0].count, 3, 'one activity per committed move, none for denial, replay, or rollback');
    const outbound: MoveTaskSubtreeCommand = { ...command(2), operationId: ids[2] + '-out', source: command(2).destination.ownership,
      destination: { ownership: { kind: 'account_unplaced' }, parentId: null, anchorTaskId: null, position: 'append' } };
    await runActorTransaction(database, config, owner, port => repo.place(port, outbound));
    assert.equal((await stored()).length, 514);
    assert.ok((await runActorTransaction(database, config, owner, port => repo.list(port), { readOnly: true })).some(task => task.id === ids[2]));
    const beforeFrontRows = await stored();
    await assert.rejects(place(3, owner, 1), error => error instanceof KernelError && error.code === 'DB_UNAVAILABLE');
    assert.deepEqual(await stored(), beforeFrontRows, 'a failure after an applied rank batch rolls back every earlier batch');
    assert.ok((await runActorTransaction(database, config, owner, port => repo.list(port), { readOnly: true })).some(task => task.id === ids[3]));
    const beforeFront = calls.length;
    await place(3);
    const front = await stored();
    assert.equal(front[0].legacy_task_id, ids[3]);
    assert.deepEqual(front.map(row => row.sort_order), Array.from({ length: 515 }, (_, index) => index));
    const frontBatches = calls.slice(beforeFront).filter(call => /^\s*UPDATE projed_core.wbs_items/u.test(call.sql));
    assert.ok(frontBatches.length > 0 && frontBatches.length <= 5, 'front insertion has a bounded query budget');
    assert.ok(frontBatches.every(call => call.changed <= 128), 'each rank statement bounds its row count');
    mkdirSync('output/qa/dev-139/placement-performance', { recursive: true });
    writeFileSync('output/qa/dev-139/placement-performance/result.json', JSON.stringify({ status: 'PASS', scope: 'ISOLATED_NONCE_POSTGRES', existingTasks: 512,
      appendChangedExistingRows: 0, appendRankUpdateStatements: 1, appendRankUpdatedRows: 1,
      denial: true, rollbackAfterSourceDelete: true, concurrentPlacement: true, idempotentReplay: true, bidirectionalPlacement: true,
      transactionTimeoutMillis: config.profile.runtime.timeouts.transactionMillis, statementTimeoutMillis: config.profile.runtime.timeouts.statementMillis,
      placementBodyDurationsMs: durations, lockTimeoutRetries, frontInsertion: true,
      frontRankBatches: frontBatches.length, rollbackAfterAppliedBatch: true }, null, 2));
    console.log('Placement scale: 512 untouched tasks; bounded rank writes, concurrency, replay, denial and rollback passed');
  } finally {
    await admin.query('DELETE FROM projed_core.unplaced_tasks WHERE owner_id=$1::uuid AND legacy_task_id=ANY($2::text[])', [owner.localUserId, ids]);
    await admin.query('DELETE FROM projed_core.wbs_items WHERE tenant_id=$1::uuid AND project_id=$2::uuid', [identity.tenantId, identity.id]);
    await admin.end();
  }
}
