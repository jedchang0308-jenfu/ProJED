import { isTaskDate } from '../shared/taskDate.js';
import { createHash, randomUUID } from 'node:crypto';

import type { ActorQueryPort } from './actorTransaction.js';
import {
  DomainReadRepository,
  type BoardIdentity,
  type DomainDependency,
  type DomainTask,
  type DomainTaskTag,
  type PermissionCapability,
  resolveBoard,
  resolveWorkspace,
  validTaskDetailNotes,
} from './domainRead.js';
import { KernelError } from './errors.js';
import { projectBoardTaskOrder, type BoardTaskOrderCommand, type BoardTaskOrderResult } from '../shared/boardTaskOrder.js';
import { parseScheduleCommand, sameScheduleSnapshot, scheduleSnapshot } from '../shared/dependencySchedule.js';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TASK_STATUSES = new Set(['todo', 'in_progress', 'delayed', 'completed', 'unsure', 'onhold']);
const NODE_TYPES = new Set(['group', 'milestone', 'task']);
const TAG_COLORS = new Set(['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'black', 'gray']);
const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

export interface DomainTaskCreate {
  id: string;
  parentId: string | null;
  title: string;
  detailNotes?: unknown[];
  description?: string | null;
  status: DomainTask['status'];
  assigneeIds?: string[];
  assigneeId?: string;
  collaboratorIds?: string[];
  tagIds?: string[];
  startDate?: string | null;
  endDate?: string | null;
  isDurationLocked?: boolean | null;
  nodeType?: DomainTask['nodeType'] | null;
  kanbanStageId?: string | null;
  order: number;
  isArchived?: boolean;
}

export type DomainTaskUpdate = Partial<Omit<DomainTaskCreate, 'id'>>;

export interface DomainTaskTagCreate {
  id: string;
  name: string;
  color: DomainTaskTag['color'];
  order: number;
}

export type DomainTaskTagUpdate = Partial<Omit<DomainTaskTagCreate, 'id'>>;
export type DomainDependencyCreate = Omit<DomainDependency, 'id'> & { id?: string };

type TaskValidationDetails =
  | { reason: 'DATE_FORMAT'; field: 'startDate' | 'endDate' }
  | { reason: 'DATE_ORDER'; field: 'endDate' }
  | { reason: 'DURATION_LOCKED'; field: 'startDate' }
  | { reason: 'NOT_BOARD_MEMBER'; field: 'assigneeIds' | 'collaboratorIds' };

export class TaskValidationError extends KernelError {
  constructor(readonly details: TaskValidationDetails) {
    super('DOMAIN_DATA_INVALID', 'Task field is invalid', 400);
  }
}

function validateDateOrder(start?: string | null, end?: string | null): void {
  if (start && end && start > end) throw new TaskValidationError({ reason: 'DATE_ORDER', field: 'endDate' });
}

function invalid(message: string): never {
  throw new KernelError('DOMAIN_DATA_INVALID', message, 400);
}

function notFound(): never {
  throw new KernelError('RESOURCE_NOT_FOUND', 'Resource is unavailable', 404);
}

function nonEmpty(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) invalid(`${name} is invalid`);
  return value;
}

function finite(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid(`${name} is invalid`);
  return value;
}

function optionalDate(value: unknown, name: 'startDate' | 'endDate'): string | null {
  if (value === null) return null;
  if (!isTaskDate(value)) {
    throw new TaskValidationError({ reason: 'DATE_FORMAT', field: name });
  }
  return value;
}

function referenceList(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) invalid(`${name} is invalid`);
  return [...new Set(value.map(item => reference(item, name)))];
}

function uniqueIds(value: unknown, name: 'assigneeIds' | 'collaboratorIds'): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !UUID_RE.test(item))) {
    throw new TaskValidationError({ reason: 'NOT_BOARD_MEMBER', field: name });
  }
  return [...new Set(value as string[])];
}

function reference(value: unknown, name: string): string {
  return nonEmpty(value, name, 255);
}

async function assertCapability(
  port: ActorQueryPort,
  board: BoardIdentity,
  capability: PermissionCapability,
): Promise<void> {
  const result = await port.query<{ allowed: boolean }>(`
    SELECT projed_core.actor_has_board_capability_v1($1::uuid, $2::uuid, $3::text) AS allowed
  `, [board.tenantId, board.id, capability]);
  if (result.rows[0]?.allowed !== true) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
}

async function assertCanWriteTags(port: ActorQueryPort, tenantId: string): Promise<void> {
  const result = await port.query<{ allowed: boolean }>(`
    SELECT projed_core.actor_can_write_tags_v1($1::uuid) AS allowed
  `, [tenantId]);
  if (result.rows[0]?.allowed !== true) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
}

async function bumpRevision(port: ActorQueryPort, tenantId: string, projectId: string | null, count = 1): Promise<void> {
  const result = await port.query(`
    UPDATE projed_core.resource_revisions
       SET revision = revision + $3::bigint, updated_at = now()
     WHERE tenant_id = $1::uuid AND project_id IS NOT DISTINCT FROM $2::uuid
       AND revision <= 9223372036854775807 - $3::bigint
  `, [tenantId, projectId, count]);
  if (result.rowCount !== 1) throw new KernelError('DB_BOUNDARY_INVALID', 'Resource revision is unavailable', 503);
}

async function resolveTaskId(port: ActorQueryPort, board: BoardIdentity, taskRef: string): Promise<string> {
  const refs = await resolveTaskRefs(port, board, [reference(taskRef, 'task reference')]);
  return refs.get(taskRef) ?? notFound();
}

// Keep comparisons on indexed columns in their native types. Include every
// canonical PostgreSQL UUID, even if the legacy reference also looks like one.
async function resolveTaskRefs(port: ActorQueryPort, board: BoardIdentity, refs: string[]): Promise<Map<string, string>> {
  const storageIds = refs.filter(ref => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ref));
  const result = await port.query<{ id: string; legacy_task_id: string }>(`
    SELECT id::text, legacy_task_id
      FROM projed_core.wbs_items
     WHERE tenant_id = $1::uuid AND project_id = $2::uuid
       AND (legacy_task_id = ANY($3::text[]) OR id = ANY($4::uuid[]))
  `, [board.tenantId, board.id, refs, storageIds]);
  const byRef = new Map<string, string>();
  const requested = new Set(refs);
  for (const row of result.rows) {
    for (const ref of new Set([row.id, row.legacy_task_id])) {
      if (!requested.has(ref)) continue;
      if (byRef.has(ref)) notFound();
      byRef.set(ref, row.id);
    }
  }
  return byRef;
}

async function resolveOptionalTaskId(
  port: ActorQueryPort,
  board: BoardIdentity,
  taskRef: string | null,
): Promise<string | null> {
  return taskRef === null ? null : resolveTaskId(port, board, taskRef);
}

async function resolveTagIds(port: ActorQueryPort, tenantId: string, refs: string[]): Promise<string[]> {
  const unique = [...new Set(refs.map(value => reference(value, 'tag reference')))];
  if (unique.length === 0) return [];
  const result = await port.query<{ id: string; legacy_tag_id: string }>(`
    SELECT id::text AS id, legacy_tag_id
      FROM projed_core.task_tags
     WHERE tenant_id = $1::uuid
       AND (id::text = ANY($2::text[]) OR legacy_tag_id = ANY($2::text[]))
  `, [tenantId, unique]);
  const byRef = new Map<string, string>();
  for (const row of result.rows) {
    byRef.set(row.id, row.id);
    byRef.set(row.legacy_tag_id, row.id);
  }
  if (unique.some(value => !byRef.has(value))) notFound();
  return unique.map(value => byRef.get(value)!);
}

async function assertProjectMembers(
  port: ActorQueryPort, board: BoardIdentity, assignments: ReturnType<typeof normalizeAssignments>,
): Promise<void> {
  const userIds = [...assignments.assigneeIds, ...assignments.collaboratorIds];
  if (userIds.length === 0) return;
  const result = await port.query<{ user_id: string }>(`
    SELECT member.user_id::text AS user_id
      FROM projed_core.project_members member
      JOIN projed_core.tenant_members tenant_member
        ON tenant_member.tenant_id = member.tenant_id AND tenant_member.user_id = member.user_id
     WHERE member.tenant_id = $1::uuid AND member.project_id = $2::uuid
       AND member.user_id = ANY($3::uuid[]) AND tenant_member.status = 'active'
  `, [board.tenantId, board.id, userIds]);
  const members = new Set(result.rows.map(row => row.user_id));
  for (const field of ['assigneeIds', 'collaboratorIds'] as const) {
    if (assignments[field].some(id => !members.has(id))) {
      throw new TaskValidationError({ reason: 'NOT_BOARD_MEMBER', field });
    }
  }
}

function normalizeAssignments(input: Pick<DomainTaskCreate, 'assigneeIds' | 'assigneeId' | 'collaboratorIds'>): {
  assigneeIds: string[];
  collaboratorIds: string[];
} {
  const primary = input.assigneeIds !== undefined
    ? uniqueIds(input.assigneeIds, 'assigneeIds')
    : input.assigneeId === undefined
      ? []
      : uniqueIds(input.assigneeId ? [input.assigneeId] : [], 'assigneeIds');
  const primarySet = new Set(primary);
  const collaborators = uniqueIds(input.collaboratorIds ?? [], 'collaboratorIds')
    .filter(id => !primarySet.has(id));
  return { assigneeIds: primary, collaboratorIds: collaborators };
}

async function setTaskTags(
  port: ActorQueryPort,
  board: BoardIdentity,
  taskId: string,
  tagRefs: string[],
): Promise<void> {
  const tagIds = await resolveTagIds(port, board.tenantId, tagRefs);
  await port.query(`
    DELETE FROM projed_core.wbs_item_tags
     WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND item_id = $3::uuid
  `, [board.tenantId, board.id, taskId]);
  if (tagIds.length > 0) {
    await port.query(`
      INSERT INTO projed_core.wbs_item_tags(tenant_id, project_id, item_id, tag_id)
      SELECT $1::uuid, $2::uuid, $3::uuid, tag_id
        FROM unnest($4::uuid[]) AS tag_id
    `, [board.tenantId, board.id, taskId, tagIds]);
  }
}

function validateCreate(input: DomainTaskCreate): void {
  if (!isRecord(input)) invalid('Task input is invalid');
  const known = new Set([
    'id', 'parentId', 'title', 'detailNotes', 'description', 'status', 'assigneeIds', 'assigneeId', 'collaboratorIds',
    'tagIds', 'startDate', 'endDate', 'isDurationLocked', 'nodeType', 'kanbanStageId', 'order', 'isArchived',
  ]);
  if (Object.keys(input).some(key => !known.has(key))) invalid('Task input contains an unsupported field');
  reference(input.id, 'task id');
  if (input.parentId !== null && typeof input.parentId !== 'string') invalid('parentId is invalid');
  nonEmpty(input.title, 'task title', 500);
  if (!TASK_STATUSES.has(input.status)) invalid('task status is invalid');
  finite(input.order, 'task order');
  if (input.detailNotes !== undefined && !validTaskDetailNotes(input.detailNotes)) invalid('task detail notes are invalid');
  if (input.description !== undefined && input.description !== null && typeof input.description !== 'string') invalid('task description is invalid');
  if (input.startDate !== undefined) optionalDate(input.startDate, 'startDate');
  if (input.endDate !== undefined) optionalDate(input.endDate, 'endDate');
  validateDateOrder(input.startDate, input.endDate);
  if (input.isDurationLocked === true && !input.startDate) {
    throw new TaskValidationError({ reason: 'DURATION_LOCKED', field: 'startDate' });
  }
  if (input.tagIds !== undefined) referenceList(input.tagIds, 'tagIds');
  if (input.isDurationLocked !== undefined && input.isDurationLocked !== null && typeof input.isDurationLocked !== 'boolean') {
    invalid('isDurationLocked is invalid');
  }
  if (input.isArchived !== undefined && typeof input.isArchived !== 'boolean') invalid('isArchived is invalid');
  if (input.nodeType !== undefined && input.nodeType !== null && !NODE_TYPES.has(input.nodeType)) invalid('nodeType is invalid');
  if (input.kanbanStageId !== undefined && input.kanbanStageId !== null) nonEmpty(input.kanbanStageId, 'kanbanStageId', 255);
}

export class DomainWriteRepository {
  constructor(private readonly readRepository = new DomainReadRepository()) {}

  async commitDependencySchedule(
    port: ActorQueryPort, workspaceRef: string, boardRef: string, input: unknown, readOnly = false,
  ): Promise<{ status: 'applied' | 'not-applied'; nodes: DomainTask[] }> {
    let command;
    try { command = parseScheduleCommand(input); } catch { return invalid('Schedule command is invalid'); }
    const board = await resolveBoard(port, workspaceRef, boardRef);
    // Recovery is a new authorized request, even when the old operation committed.
    await assertCapability(port, board, 'edit_task');
    const hash = createHash('sha256').update(JSON.stringify(command)).digest('hex');
    const readReceipt = () => port.query<{ request_hash: string }>(`
      SELECT request_hash FROM projed_core.dependency_schedule_operations
       WHERE actor_id = projed_core.current_actor_user_id_v1()
         AND tenant_id = $1::uuid AND project_id = $2::uuid AND operation_id = $3
    `, [board.tenantId, board.id, command.operationId]);
    let receipt = await readReceipt();
    if (receipt.rows[0] && receipt.rows[0].request_hash !== hash) {
      throw new KernelError('OPERATION_ID_CONFLICT', 'Schedule operation changed', 409);
    }
    const taskIds = new Set(command.updates.map(update => update.id));
    const canonical = async () => (await this.readRepository.listTasks(port, workspaceRef, boardRef, [...taskIds]))
      .filter(task => taskIds.has(task.id));
    if (readOnly || receipt.rows[0]) {
      return { status: receipt.rows[0] ? 'applied' : 'not-applied', nodes: await canonical() };
    }
    const verifyGuards = async () => {
      for (const guard of command.guards ?? []) {
        // The normal read repository rechecks read_board for this exact source.
        const source = (await this.readRepository.listTasks(port, guard.workspaceId, guard.boardId, [guard.id])).find(task => task.id === guard.id);
        if (!source) notFound();
        if (!sameScheduleSnapshot(scheduleSnapshot(source), guard.expected)) {
          throw new KernelError('TARGET_CHANGED', 'Schedule source changed; recompute from current dates', 409);
        }
      }
    };
    await verifyGuards();
    let before = await canonical();
    if (before.length !== command.updates.length) notFound();
    // Lock all targets before checking the entire group; no partial group can escape.
    await port.query(`SELECT id FROM projed_core.wbs_items
      WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND id = ANY($3::uuid[])
      ORDER BY id FOR UPDATE`, [board.tenantId, board.id, before.map(task => task.storageId)]);
    // Use the lock-protected snapshot, including when another legal writer won.
    receipt = await readReceipt();
    if (receipt.rows[0]) {
      if (receipt.rows[0].request_hash !== hash) throw new KernelError('OPERATION_ID_CONFLICT', 'Schedule operation changed', 409);
      return { status: 'applied', nodes: await canonical() };
    }
    before = await canonical();
    await verifyGuards();
    if (before.length !== command.updates.length) notFound();
    const byId = new Map(before.map(task => [task.id, task]));
    for (const update of command.updates) {
      const task = byId.get(update.id)!;
      if (task.isArchived || !sameScheduleSnapshot(scheduleSnapshot(task), update.expected)) {
        throw new KernelError('TARGET_CHANGED', 'Schedule target changed; review current dates', 409);
      }
      const after = { ...scheduleSnapshot(task), ...update.data };
      if (task.isDurationLocked && task.startDate && after.startDate === null) {
        throw new TaskValidationError({ reason: 'DURATION_LOCKED', field: 'startDate' });
      }
      validateDateOrder(after.startDate, after.endDate);
    }
    const activityAccess = await port.query<{ allowed: boolean }>(`
      SELECT projed_core.actor_has_board_capability_v1($1::uuid, $2::uuid, 'write_activity') AS allowed
    `, [board.tenantId, board.id]);
    // The receipt is immutable evidence even when independently configured
    // activity permission is absent. No new activity grant is introduced.
    await port.query(`INSERT INTO projed_core.dependency_schedule_operations
      (actor_id, tenant_id, project_id, operation_id, request_hash)
      VALUES (projed_core.current_actor_user_id_v1(), $1::uuid, $2::uuid, $3, $4)`,
    [board.tenantId, board.id, command.operationId, hash]);
    for (const update of command.updates) {
      const task = byId.get(update.id)!;
      const after = { ...scheduleSnapshot(task), ...update.data };
      const changed = !sameScheduleSnapshot(scheduleSnapshot(task), after);
      if (!changed) continue;
      const result = await port.query(`UPDATE projed_core.wbs_items
        SET start_date = $4::date, end_date = $5::date, status = $6, updated_at = now()
        WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid`,
      [board.tenantId, board.id, task.storageId, after.startDate, after.endDate, after.status]);
      if (result.rowCount !== 1) notFound();
      const log = async (eventType: string, from: Record<string, unknown>, to: Record<string, unknown>) => {
        if (activityAccess.rows[0]?.allowed !== true) return;
        const result = await port.query(`INSERT INTO projed_core.activity_events
          (id, tenant_id, project_id, actor_id, event_type, entity_table, entity_id, entity_ref, payload)
          VALUES ($1::uuid, $2::uuid, $3::uuid, projed_core.current_actor_user_id_v1(), $4,
            'wbs_items', $5::uuid, $6, $7::jsonb)`,
        [randomUUID(), board.tenantId, board.id, eventType, task.storageId, task.id,
          JSON.stringify({ source: 'dependency_schedule', operationId: command.operationId, taskId: task.id,
            taskTitle: task.title, before: from, after: to })]);
        if (result.rowCount !== 1) throw new KernelError('DB_BOUNDARY_INVALID', 'Schedule activity failed', 503);
      };
      if (task.startDate !== (after.startDate ?? undefined) || task.endDate !== (after.endDate ?? undefined)) {
        await log('task_dates_changed', { startDate: task.startDate ?? null, endDate: task.endDate ?? null },
          { startDate: after.startDate, endDate: after.endDate });
      }
      if (task.status !== after.status) await log('task_status_changed', { status: task.status }, { status: after.status });
    }
    await bumpRevision(port, board.tenantId, board.id);
    return { status: 'applied', nodes: await canonical() };
  }

  async commitBoardOrder(port: ActorQueryPort, workspaceRef: string, boardRef: string, input: Record<string, unknown>): Promise<BoardTaskOrderResult> {
    const create = input.kind === 'create';
    if (!create && input.kind !== 'move') invalid('Task order kind is invalid');
    const keys = create ? ['kind','node','destination','protectedTaskIds','reopenParent'] : ['kind','taskId','sourceParentId','destination','protectedTaskIds'];
    if (Object.keys(input).some(key => !keys.includes(key)) || !isRecord(input.destination)) invalid('Task order input is invalid');
    const destination = input.destination;
    if (!['append','before','after','swap'].includes(String(destination.position))
        || Object.keys(destination).some(key => !['parentId','position','anchorId'].includes(key))
        || (destination.parentId !== null && typeof destination.parentId !== 'string')
        || (destination.position === 'append' ? hasOwn(destination, 'anchorId') : typeof destination.anchorId !== 'string')
        || !Array.isArray(input.protectedTaskIds) || input.protectedTaskIds.length > 10000
        || input.protectedTaskIds.some(id => typeof id !== 'string' || id.length < 1 || id.length > 255)
        || (hasOwn(input,'reopenParent') && typeof input.reopenParent !== 'boolean')) invalid('Task order destination is invalid');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, create ? 'create_task' : 'move_task');
    const tasks = await this.readRepository.listTasks(port, workspaceRef, boardRef);
    const canonical = (value: unknown, allowArchived = false): string | null => {
      if (value === null) return null;
      reference(value, 'task reference');
      const matches = tasks.filter(task => task.id === value || task.storageId === value);
      if (matches.length !== 1 || (!allowArchived && matches[0]!.isArchived)) notFound();
      return matches[0]!.id;
    };
    const parentId = canonical(destination.parentId);
    const normalizedDestination = destination.position === 'append' ? { parentId, position: 'append' as const }
      : { parentId, position: destination.position as 'before'|'after'|'swap', anchorId: canonical(destination.anchorId)! };
    let node: DomainTaskCreate | undefined;
    let command: BoardTaskOrderCommand;
    const base = { workspaceId: board.legacyWorkspaceId, boardId: board.legacyBoardId, destination: normalizedDestination,
      protectedTaskIds: (input.protectedTaskIds as string[]).map(id => tasks.find(task => task.storageId === id)?.id ?? id) };
    if (create) {
      node = input.node as unknown as DomainTaskCreate;
      validateCreate(node);
      if (tasks.some(task => task.id === node!.id || task.storageId === node!.id)) throw new KernelError('REVISION_CONFLICT','Task already exists',409);
      command = { ...base, kind: 'create', node: { ...node, workspaceId:base.workspaceId,boardId:base.boardId,parentId }, reopenParent: input.reopenParent === true };
    } else {
      command = { ...base, kind: 'move', taskId: canonical(input.taskId)!, sourceParentId: canonical(input.sourceParentId,true) };
    }
    const edit = await port.query<{allowed:boolean}>(
      'SELECT projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,\'edit_task\') AS allowed', [board.tenantId,board.id]);
    let result: BoardTaskOrderResult;
    try { result = projectBoardTaskOrder(command, tasks, edit.rows[0]?.allowed === true); }
    catch (cause) { throw new KernelError('REVISION_CONFLICT','Task order changed; reload before retrying',409,{cause}); }
    if (create) {
      const ranks = result.nodes.flatMap(patch => {
        const old = tasks.find(task => task.id === patch.id);
        return old && old.order !== patch.order ? [{ id:old.storageId!,order:patch.order }] : [];
      });
      if (ranks.length > 0) {
        await port.reindexTaskOrder(board.tenantId,board.id,ranks);
        await bumpRevision(port,board.tenantId,board.id);
      }
    }
    for (const patch of result.nodes) {
      if (create && patch.id === node!.id) {
        await this.createTask(port,workspaceRef,boardRef,{...node!,parentId:patch.parentId,order:patch.order});
      } else {
        const old = tasks.find(task => task.id === patch.id)!;
        const updates: DomainTaskUpdate = {};
        if (old.parentId !== patch.parentId) updates.parentId = patch.parentId;
        if (!create && old.order !== patch.order) updates.order = patch.order;
        if (old.status !== patch.status) updates.status = patch.status;
        if (Object.keys(updates).length > 0) await this.updateTask(port,workspaceRef,boardRef,patch.id,updates);
      }
    }
    const current = await this.readRepository.listTasks(port,workspaceRef,boardRef);
    return { nodes: result.nodes.map(patch => {
      const {id,storageId,parentId,order,status,createdAt,updatedAt} = current.find(task => task.id === patch.id)!;
      return {id,storageId,parentId,order,status,createdAt,updatedAt};
    }),
      reopenedParent: result.reopenedParent };
  }

  async compareAndSetTaskNotes(port: ActorQueryPort, workspaceRef: string, boardRef: string, taskRef: string, input: Record<string, unknown>) {
    const validSnapshot = (value: unknown): value is {detailNotes:unknown[];description:string|null;updatedAt?:number} => isRecord(value)
      && Object.keys(value).every(key => ['detailNotes','description','updatedAt'].includes(key))
      && validTaskDetailNotes(value.detailNotes) && (value.description === null || typeof value.description === 'string')
      && (!hasOwn(value,'updatedAt') || (typeof value.updatedAt === 'number' && Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0));
    if (Object.keys(input).some(key => !['expected','next'].includes(key)) || !validSnapshot(input.expected) || !validSnapshot(input.next)) invalid('Task note snapshots are invalid');
    const board = await resolveBoard(port,workspaceRef,boardRef);
    await assertCapability(port,board,'edit_task');
    const id = await resolveTaskId(port,board,taskRef);
    const updated = await port.query(`UPDATE projed_core.wbs_items SET detail_notes=$4::jsonb,description=$5,updated_at=now()
      WHERE tenant_id=$1::uuid AND project_id=$2::uuid AND id=$3::uuid AND NOT archived
        AND detail_notes=$6::jsonb AND description IS NOT DISTINCT FROM $7::text`,
    [board.tenantId,board.id,id,JSON.stringify(input.next.detailNotes),input.next.description,
      JSON.stringify(input.expected.detailNotes),input.expected.description]);
    const [current] = await this.readRepository.listTasksByStorageIds(port, board, [id]);
    if (!current || current.isArchived) notFound();
    if (updated.rowCount === 1) await bumpRevision(port,board.tenantId,board.id);
    return {status:updated.rowCount === 1 ? 'persisted' as const : 'conflict' as const,
      snapshot:{detailNotes:current.detailNotes,description:current.description ?? null,updatedAt:current.updatedAt}};
  }

  async createTask(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    input: DomainTaskCreate,
  ): Promise<DomainTask> {
    validateCreate(input);
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'create_task');
    const assignments = normalizeAssignments(input);
    if (assignments.assigneeIds.length > 0 || assignments.collaboratorIds.length > 0) {
      await assertCapability(port, board, 'assign_task');
      await assertProjectMembers(port, board, assignments);
    }
    const parentId = await resolveOptionalTaskId(port, board, input.parentId);
    const storageId = UUID_RE.test(input.id) ? input.id : randomUUID();
    await port.query(`
      INSERT INTO projed_core.wbs_items(
        id, tenant_id, project_id, legacy_task_id, parent_id, title, detail_notes, description,
        status, assignee_ids, collaborator_ids, tag_ids, start_date, end_date, duration_locked,
        node_type, kanban_stage_id, sort_order, archived
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7::jsonb, $8,
        $9, $10::uuid[], $11::uuid[], '{}'::uuid[], $12::date, $13::date, $14,
        $15, $16, $17, $18
      )
    `, [
      storageId, board.tenantId, board.id, input.id, parentId, input.title, JSON.stringify(input.detailNotes ?? []),
      input.description ?? null, input.status, assignments.assigneeIds, assignments.collaboratorIds,
      input.startDate ?? null, input.endDate ?? null, input.isDurationLocked ?? null,
      input.nodeType ?? null, input.kanbanStageId ?? null, input.order, input.isArchived ?? false,
    ]);
    await setTaskTags(port, board, storageId, input.tagIds ?? []);
    await bumpRevision(port, board.tenantId, board.id);
    const [created] = await this.readRepository.listTasksByStorageIds(port, board, [storageId]);
    if (!created) notFound();
    return created;
  }

  async updateTask(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    taskRef: string,
    updates: DomainTaskUpdate,
  ): Promise<DomainTask> {
    if (!isRecord(updates)) invalid('Task update is invalid');
    const [task] = await this.batchUpdateTasks(port, workspaceRef, boardRef, [{ id: taskRef, data: updates }]);
    return task!;
  }

  private async applyTaskPatch(
    port: ActorQueryPort, board: BoardIdentity, taskId: string, updates: DomainTaskUpdate,
    checked: Set<PermissionCapability>,
  ): Promise<void> {
    const keys = Object.keys(updates);
    const known = new Set([
      'parentId', 'title', 'detailNotes', 'description', 'status', 'assigneeIds', 'assigneeId', 'collaboratorIds',
      'tagIds', 'startDate', 'endDate', 'isDurationLocked', 'nodeType', 'kanbanStageId', 'order', 'isArchived',
    ]);
    if (keys.some(key => !known.has(key))) invalid('Task update contains an unsupported field');

    const requiresMove = keys.some(key => key === 'parentId' || key === 'order' || key === 'kanbanStageId');
    const requiresAssign = keys.some(key => key === 'assigneeIds' || key === 'assigneeId' || key === 'collaboratorIds');
    const requiresEdit = keys.some(key => ![
      'parentId', 'order', 'kanbanStageId', 'assigneeIds', 'assigneeId', 'collaboratorIds',
    ].includes(key));
    // A batch runs under one actor and one board transaction. Check each
    // required capability on first use; each write still passes through RLS.
    const requireCapability = async (capability: PermissionCapability) => {
      if (checked.has(capability)) return;
      await assertCapability(port, board, capability);
      checked.add(capability);
    };
    if (requiresMove) await requireCapability('move_task');
    if (requiresAssign) await requireCapability('assign_task');
    if (requiresEdit) await requireCapability('edit_task');

    const columns: string[] = [];
    const values: unknown[] = [board.tenantId, board.id, taskId];
    const add = (column: string, value: unknown, cast = ''): void => {
      values.push(value);
      columns.push(`${column} = $${values.length}${cast}`);
    };
    if (hasOwn(updates, 'parentId')) add('parent_id', await resolveOptionalTaskId(port, board, updates.parentId ?? null), '::uuid');
    if (hasOwn(updates, 'title')) add('title', nonEmpty(updates.title, 'task title', 500));
    if (hasOwn(updates, 'detailNotes')) {
      if (!validTaskDetailNotes(updates.detailNotes)) invalid('task detail notes are invalid');
      add('detail_notes', JSON.stringify(updates.detailNotes), '::jsonb');
    }
    if (hasOwn(updates, 'description')) {
      if (updates.description !== null && typeof updates.description !== 'string') invalid('task description is invalid');
      add('description', updates.description ?? null);
    }
    if (hasOwn(updates, 'status')) {
      if (!TASK_STATUSES.has(updates.status ?? '')) invalid('task status is invalid');
      add('status', updates.status);
    }
    // The actor transaction already holds the exclusive runtime writer lock.
    const dateChange = hasOwn(updates, 'startDate') || hasOwn(updates, 'endDate') || updates.isDurationLocked === true;
    const current = requiresAssign || dateChange
      ? await port.query<{
          assignee_ids: string[]; collaborator_ids: string[]; duration_locked: boolean | null;
          start_date: string | null; end_date: string | null;
        }>(`
        SELECT assignee_ids::text[], collaborator_ids::text[], duration_locked,
               to_char(start_date, 'YYYY-MM-DD') AS start_date,
               to_char(end_date, 'YYYY-MM-DD') AS end_date
          FROM projed_core.wbs_items WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
      `, [board.tenantId, board.id, taskId])
      : null;
    if (current && !current.rows.length) notFound();
    if (requiresAssign) {
      const assignments = normalizeAssignments({
        assigneeIds: hasOwn(updates, 'assigneeIds') ? updates.assigneeIds : hasOwn(updates, 'assigneeId') ? undefined : current!.rows[0]!.assignee_ids,
        assigneeId: hasOwn(updates, 'assigneeId') ? updates.assigneeId : undefined,
        collaboratorIds: hasOwn(updates, 'collaboratorIds') ? updates.collaboratorIds : current!.rows[0]!.collaborator_ids,
      });
      await assertProjectMembers(port, board, assignments);
      add('assignee_ids', assignments.assigneeIds, '::uuid[]');
      add('collaborator_ids', assignments.collaboratorIds, '::uuid[]');
    }
    if (dateChange) {
      const startDate = hasOwn(updates, 'startDate') ? optionalDate(updates.startDate ?? null, 'startDate') : current!.rows[0]!.start_date;
      const endDate = hasOwn(updates, 'endDate') ? optionalDate(updates.endDate ?? null, 'endDate') : current!.rows[0]!.end_date;
      const staysLocked = current!.rows[0]!.duration_locked && updates.isDurationLocked !== false;
      if (startDate === null && (updates.isDurationLocked === true || (staysLocked && hasOwn(updates, 'startDate')))) {
        throw new TaskValidationError({ reason: 'DURATION_LOCKED', field: 'startDate' });
      }
      validateDateOrder(startDate, endDate);
      if (hasOwn(updates, 'startDate')) add('start_date', startDate, '::date');
      if (hasOwn(updates, 'endDate')) add('end_date', endDate, '::date');
    }
    if (hasOwn(updates, 'isDurationLocked')) {
      if (updates.isDurationLocked !== null && typeof updates.isDurationLocked !== 'boolean') invalid('isDurationLocked is invalid');
      add('duration_locked', updates.isDurationLocked ?? null);
    }
    if (hasOwn(updates, 'nodeType')) {
      if (updates.nodeType !== null && !NODE_TYPES.has(updates.nodeType ?? '')) invalid('nodeType is invalid');
      add('node_type', updates.nodeType ?? null);
    }
    if (hasOwn(updates, 'kanbanStageId')) {
      if (updates.kanbanStageId !== null) nonEmpty(updates.kanbanStageId, 'kanbanStageId', 255);
      add('kanban_stage_id', updates.kanbanStageId ?? null);
    }
    if (hasOwn(updates, 'order')) add('sort_order', finite(updates.order, 'task order'));
    if (hasOwn(updates, 'isArchived')) {
      if (typeof updates.isArchived !== 'boolean') invalid('isArchived is invalid');
      add('archived', updates.isArchived);
    }
    if (columns.length > 0) {
      columns.push('updated_at = now()');
      const result = await port.query(`
        UPDATE projed_core.wbs_items SET ${columns.join(', ')}
         WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
      `, values);
      if (result.rowCount !== 1) notFound();
    }
    if (hasOwn(updates, 'tagIds')) {
      await setTaskTags(port, board, taskId, referenceList(updates.tagIds ?? [], 'tagIds'));
    }
  }

  async batchUpdateTasks(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    updates: Array<{ id: string; data: DomainTaskUpdate }>,
  ): Promise<DomainTask[]> {
    if (!Array.isArray(updates) || updates.length < 1 || updates.length > 200) invalid('Task batch size is invalid');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const results: DomainTask[] = [];
    const pending = new Set<string>();
    const checked = new Set<PermissionCapability>();
    let changes = 0;
    const readPending = async () => {
      const rows = await this.readRepository.listTasksByStorageIds(port, board, [...pending]);
      const byId = new Map(rows.map(task => [task.storageId, task]));
      for (const id of pending) results.push(byId.get(id) ?? notFound());
      pending.clear();
    };
    const refs = updates.map(update => {
      if (!isRecord(update) || typeof update.id !== 'string' || !isRecord(update.data)) invalid('Task batch item is invalid');
      return reference(update.id, 'task reference');
    });
    const byRef = await resolveTaskRefs(port, board, refs);
    for (const update of updates) {
      const id = byRef.get(update.id) ?? notFound();
      // Preserve each intermediate result even when two aliases point to the same task.
      if (pending.has(id)) await readPending();
      await this.applyTaskPatch(port, board, id, update.data, checked);
      if (Object.keys(update.data).length) changes++;
      pending.add(id);
    }
    if (changes) await bumpRevision(port, board.tenantId, board.id, changes);
    await readPending();
    return results;
  }

  async deleteTask(port: ActorQueryPort, workspaceRef: string, boardRef: string, taskRef: string): Promise<void> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'delete_task');
    const taskId = await resolveTaskId(port, board, taskRef);
    const result = await port.query(`
      DELETE FROM projed_core.wbs_items
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
    `, [board.tenantId, board.id, taskId]);
    if (result.rowCount !== 1) notFound();
    await bumpRevision(port, board.tenantId, board.id);
  }

  async createTag(port: ActorQueryPort, workspaceRef: string, input: DomainTaskTagCreate): Promise<DomainTaskTag> {
    if (!isRecord(input) || Object.keys(input).some(key => !['id', 'name', 'color', 'order'].includes(key))) {
      invalid('Tag input is invalid');
    }
    reference(input.id, 'tag id');
    nonEmpty(input.name, 'tag name', 120);
    if (!TAG_COLORS.has(input.color)) invalid('tag color is invalid');
    finite(input.order, 'tag order');
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertCanWriteTags(port, workspace.id);
    const storageId = UUID_RE.test(input.id) ? input.id : randomUUID();
    await port.query(`
      INSERT INTO projed_core.task_tags(id, tenant_id, legacy_tag_id, name, color, sort_order)
      VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)
    `, [storageId, workspace.id, input.id, input.name, input.color, input.order]);
    await bumpRevision(port, workspace.id, null);
    const created = (await this.readRepository.listTags(port, workspaceRef)).find(tag => tag.storageId === storageId);
    if (!created) notFound();
    return created;
  }

  async updateTag(
    port: ActorQueryPort,
    workspaceRef: string,
    tagRef: string,
    updates: DomainTaskTagUpdate,
  ): Promise<DomainTaskTag> {
    if (!isRecord(updates)) invalid('Tag update is invalid');
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertCanWriteTags(port, workspace.id);
    const keys = Object.keys(updates);
    if (keys.some(key => !['name', 'color', 'order'].includes(key))) invalid('Tag update contains an unsupported field');
    const values: unknown[] = [workspace.id, reference(tagRef, 'tag reference')];
    const columns: string[] = [];
    const add = (column: string, value: unknown): void => {
      values.push(value);
      columns.push(`${column} = $${values.length}`);
    };
    if (hasOwn(updates, 'name')) add('name', nonEmpty(updates.name, 'tag name', 120));
    if (hasOwn(updates, 'color')) {
      if (!TAG_COLORS.has(updates.color ?? '')) invalid('tag color is invalid');
      add('color', updates.color);
    }
    if (hasOwn(updates, 'order')) add('sort_order', finite(updates.order, 'tag order'));
    if (columns.length > 0) {
      columns.push('updated_at = now()');
      const result = await port.query(`
        UPDATE projed_core.task_tags SET ${columns.join(', ')}
         WHERE tenant_id = $1::uuid AND (id::text = $2 OR legacy_tag_id = $2)
      `, values);
      if (result.rowCount !== 1) notFound();
      await bumpRevision(port, workspace.id, null);
    }
    const updated = (await this.readRepository.listTags(port, workspaceRef)).find(tag => tag.id === tagRef || tag.storageId === tagRef);
    if (!updated) notFound();
    return updated;
  }

  async deleteTag(port: ActorQueryPort, workspaceRef: string, tagRef: string): Promise<void> {
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertCanWriteTags(port, workspace.id);
    const result = await port.query(`
      DELETE FROM projed_core.task_tags
       WHERE tenant_id = $1::uuid AND (id::text = $2 OR legacy_tag_id = $2)
    `, [workspace.id, reference(tagRef, 'tag reference')]);
    if (result.rowCount !== 1) notFound();
    await bumpRevision(port, workspace.id, null);
  }

  async setTaskTags(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    taskRef: string,
    tagRefs: string[],
  ): Promise<DomainTask> {
    const checkedTagRefs = referenceList(tagRefs, 'tagIds');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'edit_task');
    const taskId = await resolveTaskId(port, board, taskRef);
    await setTaskTags(port, board, taskId, checkedTagRefs);
    await bumpRevision(port, board.tenantId, board.id);
    const [updated] = await this.readRepository.listTasksByStorageIds(port, board, [taskId]);
    if (!updated) notFound();
    return updated;
  }

  async setDependency(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    input: DomainDependencyCreate,
  ): Promise<DomainDependency> {
    if (!isRecord(input) || Object.keys(input).some(key => !['id', 'fromId', 'fromSide', 'toId', 'toSide', 'offset'].includes(key))) {
      invalid('Dependency input is invalid');
    }
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'create_dependency');
    if (!['start', 'end'].includes(input.fromSide) || !['start', 'end'].includes(input.toSide)) invalid('Dependency side is invalid');
    if (input.offset !== undefined) finite(input.offset, 'dependency offset');
    const fromId = await resolveTaskId(port, board, input.fromId);
    const toId = await resolveTaskId(port, board, input.toId);
    if (fromId === toId && input.fromSide === input.toSide) invalid('Dependency cannot use the same endpoint twice');
    const externalId = input.id === undefined ? randomUUID() : reference(input.id, 'dependency id');
    const storageId = UUID_RE.test(externalId) ? externalId : randomUUID();
    await port.query(`
      INSERT INTO projed_core.wbs_dependencies(
        id, tenant_id, project_id, legacy_dependency_id, from_id, from_side, to_id, to_side, offset_value
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6, $7::uuid, $8, $9)
      ON CONFLICT (tenant_id, project_id, legacy_dependency_id) DO UPDATE SET
        from_id = EXCLUDED.from_id, from_side = EXCLUDED.from_side,
        to_id = EXCLUDED.to_id, to_side = EXCLUDED.to_side, offset_value = EXCLUDED.offset_value
    `, [storageId, board.tenantId, board.id, externalId, fromId, input.fromSide, toId, input.toSide, input.offset ?? 0]);
    await bumpRevision(port, board.tenantId, board.id);
    const dependency = (await this.readRepository.listDependencies(port, workspaceRef, boardRef)).find(item => item.id === externalId);
    if (!dependency) notFound();
    return dependency;
  }

  async updateDependency(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    dependencyRef: string,
    updates: Partial<Omit<DomainDependency, 'id'>>,
  ): Promise<DomainDependency> {
    if (!isRecord(updates)) invalid('Dependency update is invalid');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'create_dependency');
    const keys = Object.keys(updates);
    if (keys.some(key => !['fromId', 'fromSide', 'toId', 'toSide', 'offset'].includes(key))) invalid('Dependency update contains an unsupported field');
    const checkedRef = reference(dependencyRef, 'dependency reference');
    const existing = await port.query<{
      legacy_dependency_id: string; from_id: string; from_side: DomainDependency['fromSide'];
      to_id: string; to_side: DomainDependency['toSide'];
    }>(`
      SELECT legacy_dependency_id, from_id::text AS from_id, from_side, to_id::text AS to_id, to_side
        FROM projed_core.wbs_dependencies
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
         AND (id::text = $3 OR legacy_dependency_id = $3)
       LIMIT 2
    `, [board.tenantId, board.id, checkedRef]);
    if (existing.rows.length !== 1) notFound();
    const current = existing.rows[0]!;
    const nextFromId = hasOwn(updates, 'fromId') ? await resolveTaskId(port, board, updates.fromId!) : current.from_id;
    const nextToId = hasOwn(updates, 'toId') ? await resolveTaskId(port, board, updates.toId!) : current.to_id;
    const nextFromSide = hasOwn(updates, 'fromSide') ? updates.fromSide : current.from_side;
    const nextToSide = hasOwn(updates, 'toSide') ? updates.toSide : current.to_side;
    if (!['start', 'end'].includes(nextFromSide ?? '') || !['start', 'end'].includes(nextToSide ?? '')) {
      invalid('Dependency side is invalid');
    }
    if (nextFromId === nextToId && nextFromSide === nextToSide) invalid('Dependency cannot use the same endpoint twice');
    const values: unknown[] = [board.tenantId, board.id, checkedRef];
    const columns: string[] = [];
    const add = (column: string, value: unknown, cast = ''): void => {
      values.push(value);
      columns.push(`${column} = $${values.length}${cast}`);
    };
    if (hasOwn(updates, 'fromId')) add('from_id', nextFromId, '::uuid');
    if (hasOwn(updates, 'fromSide')) {
      if (!['start', 'end'].includes(updates.fromSide ?? '')) invalid('Dependency side is invalid');
      add('from_side', updates.fromSide);
    }
    if (hasOwn(updates, 'toId')) add('to_id', nextToId, '::uuid');
    if (hasOwn(updates, 'toSide')) {
      if (!['start', 'end'].includes(updates.toSide ?? '')) invalid('Dependency side is invalid');
      add('to_side', updates.toSide);
    }
    if (hasOwn(updates, 'offset')) add('offset_value', updates.offset === undefined ? null : finite(updates.offset, 'dependency offset'));
    if (columns.length > 0) {
      const result = await port.query(`
        UPDATE projed_core.wbs_dependencies SET ${columns.join(', ')}
         WHERE tenant_id = $1::uuid AND project_id = $2::uuid
           AND (id::text = $3 OR legacy_dependency_id = $3)
      `, values);
      if (result.rowCount !== 1) notFound();
      await bumpRevision(port, board.tenantId, board.id);
    }
    const updated = (await this.readRepository.listDependencies(port, workspaceRef, boardRef))
      .find(item => item.id === current.legacy_dependency_id);
    if (!updated) notFound();
    return updated;
  }

  async deleteDependency(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    dependencyRef: string,
  ): Promise<void> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await assertCapability(port, board, 'delete_dependency');
    const result = await port.query(`
      DELETE FROM projed_core.wbs_dependencies
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
         AND (id::text = $3 OR legacy_dependency_id = $3)
    `, [board.tenantId, board.id, reference(dependencyRef, 'dependency reference')]);
    if (result.rowCount !== 1) notFound();
    await bumpRevision(port, board.tenantId, board.id);
  }
}
