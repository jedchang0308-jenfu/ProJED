import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runActorTransaction, type ServerActorV1 } from '../../../server/actorTransaction.js';
import { runCalendarFeedTransaction } from '../../../server/calendarFeedTransaction.js';
import { CollaborationWriteRepository } from '../../../server/collaborationWrite.js';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { DomainReadRepository, resolveBoard } from '../../../server/domainRead.js';
import { RecordActivityRepository } from '../../../server/recordActivity.js';

/** Production-sized, synthetic data under the real restricted runtime role. */
export async function verifyReadBurstPostgres(database: RuntimeDatabase, config: RuntimeConfig,
  owner: ServerActorV1, other: ServerActorV1): Promise<void> {
  assert.equal(config.env, 'disposable');
  const url = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL ?? 'invalid:');
  const runtime = new URL(config.databaseUrl);
  assert.ok(url.protocol === 'postgresql:' && url.hostname === '127.0.0.1' && url.username === 'postgres'
    && url.port === runtime.port && url.pathname === runtime.pathname
    && /^\/dev139_s3_[0-9a-f]{32}$/u.test(url.pathname));
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  const reads = new DomainReadRepository();
  const records = new RecordActivityRepository();
  const collaboration = new CollaborationWriteRepository(reads);
  let workspaceId: string | undefined;
  try {
    const identity = await admin.query<{ valid: boolean }>(
      "SELECT session_user='postgres' AND current_database()=$1 AND inet_server_addr()='127.0.0.1'::inet AS valid",
      [config.binding.databaseName]);
    assert.equal(identity.rows[0]?.valid, true);
    const workspace = await runActorTransaction(database, config, owner,
      port => collaboration.createWorkspace(port, { title: 'Read burst fixture' }));
    workspaceId = workspace.id;
    const board = await runActorTransaction(database, config, owner,
      port => collaboration.createBoard(port, workspace.id, { title: '500 tasks and 24 records' }));
    const scope = await runActorTransaction(database, config, owner,
      port => resolveBoard(port, workspace.id, board.id));
    const taskIds = Array.from({ length: 500 }, () => randomUUID());
    const tagId = randomUUID();
    await admin.query(`INSERT INTO projed_core.wbs_items(id,tenant_id,project_id,legacy_task_id,title,status,sort_order)
      SELECT id,$1::uuid,$2::uuid,'burst-task-'||ordinality,'Burst task '||ordinality,'todo',ordinality
        FROM unnest($3::uuid[]) WITH ORDINALITY AS items(id,ordinality)`, [scope.tenantId, scope.id, taskIds]);
    await admin.query('UPDATE projed_core.wbs_items SET parent_id=$3::uuid WHERE tenant_id=$1::uuid AND project_id=$2::uuid AND id<>$3::uuid',
      [scope.tenantId, scope.id, taskIds[0]]);
    await admin.query(`INSERT INTO projed_core.task_tags(id,tenant_id,legacy_tag_id,name,color,sort_order)
      VALUES($1,$2,'burst-tag','Burst tag','green',1)`, [tagId, scope.tenantId]);
    await admin.query(`INSERT INTO projed_core.wbs_item_tags(tenant_id,project_id,item_id,tag_id)
      SELECT $1,$2,id,$3 FROM unnest($4::uuid[]) AS items(id)`, [scope.tenantId, scope.id, tagId, taskIds.slice(0, 80)]);
    const recordIds = Array.from({ length: 24 }, () => randomUUID());
    await admin.query(`INSERT INTO projed_core.knowledge_records(
      id,tenant_id,project_id,legacy_record_id,record_type,title,content,occurred_at,status,visibility,created_by,recorded_by)
      SELECT id,$1,$2,'burst-record-'||ordinality,'meeting','Burst record '||ordinality,'synthetic',now(),'published',
        CASE WHEN ordinality>20 THEN 'private' ELSE 'project' END,
        CASE WHEN ordinality>21 THEN $4::uuid ELSE $5::uuid END,
        CASE WHEN ordinality>21 THEN $4::uuid ELSE $5::uuid END
        FROM unnest($3::uuid[]) WITH ORDINALITY AS records(id,ordinality)`,
    [scope.tenantId, scope.id, recordIds, other.localUserId, owner.localUserId]);
    await admin.query(`INSERT INTO projed_core.record_task_links(id,tenant_id,project_id,record_id,item_id,role,created_at)
      SELECT gen_random_uuid(),$1,$2,record_id,item_id,'related',timestamptz '2026-01-01' + ordinality*interval '1 second'
        FROM unnest($3::uuid[]) AS records(record_id)
        CROSS JOIN unnest($4::uuid[]) WITH ORDINALITY AS tasks(item_id,ordinality)`,
    [scope.tenantId, scope.id, recordIds, taskIds.slice(0, 10)]);

    const timings: { kind: string; ms: number }[] = [];
    const check = async (kind: 'tasks' | 'records') => {
      const at = performance.now();
      await runActorTransaction(database, config, owner, async port => {
        if (kind === 'tasks') {
          const tasks = await reads.listTasks(port, workspace.id, board.id);
          assert.equal(tasks.length, 500);
          assert.equal(tasks[0]?.parentId, null);
          assert.equal(tasks[1]?.parentId, 'burst-task-1');
          assert.deepEqual(tasks[1]?.tagIds, ['burst-tag']);
          assert.deepEqual(tasks[100]?.tagIds, []);
        } else {
          const visible = await records.listRecords(port, workspace.id, board.id);
          assert.equal(visible.length, 21, 'private records owned by another actor stay hidden');
          for (const record of visible) {
            assert.equal(record.taskLinks.length, 10);
            assert.deepEqual(record.taskLinks.map(link => link.nodeId),
              Array.from({ length: 10 }, (_, index) => `burst-task-${index + 1}`));
          }
        }
      }, { readOnly: true });
      timings.push({ kind, ms: Math.round(performance.now() - at) });
    };
    for (let batch = 0; batch < 2; batch++) {
      const outcomes = await Promise.allSettled([check('tasks'), check('records'), check('tasks'), check('records')]);
      const errors = outcomes.flatMap(outcome => outcome.status === 'rejected' ? [outcome.reason] : []);
      if (errors.length) throw new AggregateError(errors, 'Production-sized read burst failed');
    }
    const subset = await runActorTransaction(database, config, owner,
      port => reads.listTasks(port, workspace.id, board.id, ['burst-task-2']), { readOnly: true });
    assert.equal(subset.length, 1);
    assert.equal(subset[0]?.parentId, 'burst-task-1', 'subset lookup retains parents outside the returned subset');
    console.log('DEV139_READ_BURST_TIMINGS=' + JSON.stringify(timings));
  } finally {
    // Exact own workspace in the disposable nonce DB. Never rewind shared actors.
    if (workspaceId) await admin.query('DELETE FROM projed_core.tenants WHERE id=$1::uuid', [workspaceId]);
    await admin.end();
  }
}


export async function verifyCalendarFeedConcurrency(database: RuntimeDatabase, config: RuntimeConfig,
  actor: ServerActorV1, tokenHash: string): Promise<void> {
  assert.equal(config.env, 'disposable');
  let enter!: () => void; const entered = new Promise<void>(done => { enter = done; });
  let release!: () => void; const resume = new Promise<void>(done => { release = done; });
  const first = runCalendarFeedTransaction(database, config, tokenHash, async () => { enter(); await resume; });
  void first.catch(() => undefined);
  let second: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([entered, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('CALENDAR_FIRST_FEED_LOCK_TIMEOUT')), 1000);
    })]);
    if (timer) clearTimeout(timer);
    await runActorTransaction(database, config, actor, port => port.query('SELECT 1'), { readOnly: true });
    second = runCalendarFeedTransaction(database, config, tokenHash, async () => undefined);
    void second.catch(() => undefined);
    const monitor = await database.checkout();
    try {
      const until = performance.now() + 500; let waiting = false;
      do {
        const result = await monitor.client.query<{ waiting: boolean }>(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity
          WHERE datname=current_database() AND usename=current_user AND pid<>pg_backend_pid()
            AND wait_event_type='Lock' AND query LIKE '%calendar_subscriptions%FOR UPDATE%') AS waiting`);
        waiting = result.rows[0]?.waiting === true;
        if (!waiting) await new Promise(done => setTimeout(done, 10));
      } while (!waiting && performance.now() < until);
      assert.equal(waiting, true, 'same-subscription feeds must serialize on the row before the access timestamp write');
    } finally { monitor.release(); }
  } finally {
    if (timer) clearTimeout(timer);
    release(); await Promise.allSettled([first, ...(second ? [second] : [])]);
  }
  await first; if (second) await second;
}
