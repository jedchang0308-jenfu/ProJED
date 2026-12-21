import { verifyChange } from './pendingChange';
import { canonicalizeJsonValue } from '../../utils/taskNotePersistence';
import type { Dependency, TaskNode, TaskTag, TaskNoteCompareAndSetResult, TaskNotePersistenceSnapshot } from '../../types';
import type { BoardTaskOrderCommand, BoardTaskOrderResult } from '../../features/taskCreation/boardTaskOrder';
import { parseHttpDependency, parseHttpTag, parseHttpTask } from './domainReadAdapter';
import { HttpApiClient, HttpApiError } from './httpApiClient';
import type { ScheduleCommand } from '../../../shared/dependencySchedule';
import type { ScheduleGroupResult } from '../../features/dependencySchedule/recovery';

export interface ProJetDomainWriteAdapter {
  commitDependencySchedule(workspaceRef: string, boardRef: string, command: ScheduleCommand, readOnly?: boolean, signal?: AbortSignal): Promise<ScheduleGroupResult>;
  commitBoardOrder(command: BoardTaskOrderCommand, signal?: AbortSignal): Promise<BoardTaskOrderResult>;
  compareAndSetNotes(workspaceRef: string, boardRef: string, taskRef: string, expected: TaskNotePersistenceSnapshot, next: TaskNotePersistenceSnapshot, signal?: AbortSignal): Promise<TaskNoteCompareAndSetResult>;
  createTask(workspaceRef: string, boardRef: string, task: TaskNode, signal?: AbortSignal): Promise<TaskNode>;
  updateTask(workspaceRef: string, boardRef: string, taskRef: string, updates: Partial<TaskNode>, signal?: AbortSignal): Promise<TaskNode>;
  batchUpdateTasks(
    workspaceRef: string,
    boardRef: string,
    updates: Array<{ id: string; data: Partial<TaskNode> }>,
    signal?: AbortSignal,
  ): Promise<TaskNode[]>;
  deleteTask(workspaceRef: string, boardRef: string, taskRef: string, signal?: AbortSignal): Promise<void>;
  setTaskTags(workspaceRef: string, boardRef: string, taskRef: string, tagRefs: string[], signal?: AbortSignal): Promise<TaskNode>;
  createTag(workspaceRef: string, tag: TaskTag, signal?: AbortSignal): Promise<TaskTag>;
  updateTag(workspaceRef: string, tagRef: string, updates: Partial<TaskTag>, signal?: AbortSignal): Promise<TaskTag>;
  deleteTag(workspaceRef: string, tagRef: string, signal?: AbortSignal): Promise<void>;
  createDependency(
    workspaceRef: string,
    boardRef: string,
    dependency: Omit<Dependency, 'id'>,
    signal?: AbortSignal,
  ): Promise<Dependency>;
  setDependency(workspaceRef: string, boardRef: string, dependency: Dependency, signal?: AbortSignal): Promise<Dependency>;
  updateDependency(
    workspaceRef: string,
    boardRef: string,
    dependencyRef: string,
    updates: Partial<Dependency>,
    signal?: AbortSignal,
  ): Promise<Dependency>;
  deleteDependency(workspaceRef: string, boardRef: string, dependencyRef: string, signal?: AbortSignal): Promise<void>;
}

const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);

function ref(value: string, label: string): string {
  const hasControl = Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
  if (!value || value.trim() !== value || value === '.' || value === '..'
      || value.includes('/') || value.includes('\\') || hasControl) throw new Error(`HTTP_API_INVALID_${label}`);
  return encodeURIComponent(value);
}

function boardPath(workspaceRef: string, boardRef: string, suffix: string): string {
  return `/api/v1/workspaces/${ref(workspaceRef, 'WORKSPACE_REF')}/boards/${ref(boardRef, 'BOARD_REF')}/${suffix}`;
}

function data(value: unknown, label: string): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !hasOwn(value, 'data')) {
    throw new Error(`HTTP_API_INVALID_${label}_ENVELOPE`);
  }
  return (value as { data: unknown }).data;
}

function taskCreateBody(task: TaskNode): Record<string, unknown> {
  return {
    id: task.id,
    parentId: task.parentId,
    title: task.title,
    detailNotes: task.detailNotes ?? [],
    description: task.description ?? null,
    status: task.status,
    assigneeIds: task.assigneeIds ?? (task.assigneeId ? [task.assigneeId] : []),
    collaboratorIds: task.collaboratorIds ?? [],
    tagIds: task.tagIds ?? [],
    startDate: task.startDate || null,
    endDate: task.endDate || null,
    isDurationLocked: task.isDurationLocked ?? null,
    nodeType: task.nodeType ?? null,
    kanbanStageId: task.kanbanStageId ?? null,
    order: task.order,
    isArchived: task.isArchived ?? false,
  };
}

function taskUpdateBody(updates: Partial<TaskNode>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const fields: Array<keyof TaskNode> = [
    'parentId', 'title', 'detailNotes', 'description', 'status', 'assigneeIds', 'assigneeId', 'collaboratorIds',
    'tagIds', 'startDate', 'endDate', 'isDurationLocked', 'nodeType', 'kanbanStageId', 'order', 'isArchived',
  ];
  for (const field of fields) {
    if (!hasOwn(updates, field)) continue;
    if ((field === 'startDate' || field === 'endDate') && updates[field] === '') {
      body[field] = null;
      continue;
    }
    body[field] = updates[field] ?? (
      ['description', 'startDate', 'endDate', 'isDurationLocked', 'nodeType', 'kanbanStageId', 'parentId'].includes(field)
        ? null
        : updates[field]
    );
  }
  // An explicit removal may use undefined in the optimistic store. JSON would drop it.
  if (hasOwn(updates, 'assigneeIds') || hasOwn(updates, 'assigneeId')) {
    body.assigneeIds = updates.assigneeIds ?? (updates.assigneeId ? [updates.assigneeId] : []);
    delete body.assigneeId;
  }
  for (const field of ['tagIds', 'collaboratorIds'] as const) {
    if (hasOwn(updates, field)) body[field] = updates[field] ?? [];
  }
  return body;
}

function confirmTask(row: unknown, workspace: string, board: string, id: string,
  intent: Record<string, unknown>, requestId: string | null): TaskNode {
  let task: TaskNode;
  try { task = parseHttpTask(row); }
  catch { throw new HttpApiError('INVALID_RESPONSE', 200, requestId, false); }
  const mismatch = (field?: string): never => {
    throw new HttpApiError('TASK_SAVE_MISMATCH', 200, requestId, false, undefined, { field });
  };
  if (task.workspaceId !== workspace || task.boardId !== board || (task.id !== id && task.storageId !== id)) mismatch();
  for (const [key, expected] of Object.entries(intent)) {
    if (expected === undefined || key === 'id') continue;
    const actual = task[key as keyof TaskNode] ?? null;
    if (key === 'assigneeIds' && Array.isArray(expected) && task.assigneeId !== expected[0]) mismatch(key);
    if (key === 'tagIds' || key === 'collaboratorIds') {
      if (!Array.isArray(expected) || !Array.isArray(actual) ||
          JSON.stringify([...actual].sort()) !== JSON.stringify([...new Set(expected)].sort())) mismatch(key);
    } else if (!sameValue(expected, actual)) mismatch(key);
  }
  return task;
}

function sameValue(a: unknown, b: unknown) {
  return Object.is(a,b) || JSON.stringify(canonicalizeJsonValue(a)) === JSON.stringify(canonicalizeJsonValue(b));
}

export function createHttpDomainWriteAdapter(client: HttpApiClient): ProJetDomainWriteAdapter {
  const saveTask = (workspace: string, board: string, id: string, body: Record<string, unknown>,
    method: 'POST' | 'PATCH', signal?: AbortSignal) => {
    const tasks = boardPath(workspace, board, 'tasks');
    const target = tasks + '/' + ref(id, 'TASK_REF');
    return verifyChange(client, target, [method, body], () =>
      client.request(method === 'POST' ? tasks : target, { method, body, signal }, (payload, requestId) =>
        confirmTask((payload as { data?: unknown } | null)?.data, workspace, board, id, body, requestId)),
    async () => {
      const rows = data(await client.request(tasks, {signal: AbortSignal.timeout(15000)}), 'TASKS');
      if (!Array.isArray(rows)) throw Error('invalid tasks');
      const row = rows.find(task => task?.id === id || task?.storageId === id);
      return confirmTask(row, workspace, board, id, body, null);
    });
  };
  return {
    async commitDependencySchedule(workspaceRef, boardRef, command, readOnly = false, signal) {
      const result = data(await client.request<unknown>(boardPath(workspaceRef, boardRef,
        readOnly ? 'tasks:schedule-status' : 'tasks:commit-schedule'), { method: 'POST', body: command, signal }), 'TASK_SCHEDULE') as ScheduleGroupResult;
      if (!result || !['applied', 'not-applied'].includes(result.status) || !Array.isArray(result.nodes)) throw new Error('HTTP_API_INVALID_TASK_SCHEDULE');
      return { status: result.status, nodes: result.nodes.map(parseHttpTask) };
    },
    async commitBoardOrder(command, signal) {
      const body = command.kind === 'create'
        ? {kind:command.kind,node:taskCreateBody(command.node),destination:command.destination,protectedTaskIds:command.protectedTaskIds,...(command.reopenParent === undefined ? {} : {reopenParent:command.reopenParent})}
        : {kind:command.kind,taskId:command.taskId,sourceParentId:command.sourceParentId,destination:command.destination,protectedTaskIds:command.protectedTaskIds};
      const result = data(await client.request<unknown>(boardPath(command.workspaceId,command.boardId,'tasks:commit-order'), {method:'POST',body,signal}), 'TASK_ORDER') as BoardTaskOrderResult;
      const statuses = new Set(['todo','in_progress','delayed','completed','unsure','onhold']);
      if (!result || typeof result !== 'object' || typeof result.reopenedParent !== 'boolean' || !Array.isArray(result.nodes) || result.nodes.length === 0
          || result.nodes.some(node => !node || typeof node.id !== 'string' || !node.id || !(node.parentId === null || typeof node.parentId === 'string')
            || !Number.isFinite(node.order) || !statuses.has(node.status) || !Number.isSafeInteger(node.createdAt) || !Number.isSafeInteger(node.updatedAt)
            || typeof node.storageId !== 'string' || !node.storageId)
          || new Set(result.nodes.map(node => node.id)).size !== result.nodes.length) throw new Error('HTTP_API_INVALID_TASK_ORDER');
      return result;
    },
    async compareAndSetNotes(workspaceRef,boardRef,taskRef,expected,next,signal) {
      return client.request(boardPath(workspaceRef,boardRef,`tasks/${ref(taskRef,'TASK_REF')}/notes:compare-and-set`), {
        method:'POST',body:{expected,next},signal,
      }, (payload, requestId): TaskNoteCompareAndSetResult => {
        try {
          const value = data(payload, 'TASK_NOTES') as TaskNoteCompareAndSetResult;
          if (!value || !['persisted','conflict'].includes(value.status) || !value.snapshot || !Array.isArray(value.snapshot.detailNotes)
              || !(value.snapshot.description === null || typeof value.snapshot.description === 'string') || !Number.isSafeInteger(value.snapshot.updatedAt)) {
            throw new Error('HTTP_API_INVALID_TASK_NOTES');
          }
          // Reuse the task DTO's rich-note validation before exposing remote content.
          parseHttpTask({id:taskRef,workspaceId:workspaceRef,boardId:boardRef,parentId:null,title:'notes',status:'todo',order:0,detailNotes:value.snapshot.detailNotes});
          return value.status === 'conflict' && requestId ? { ...value, requestId } : value;
        } catch {
          throw new HttpApiError('INVALID_RESPONSE', 200, requestId, false);
        }
      });
    },
    async createTask(workspaceRef, boardRef, task, signal) {
      const body = taskCreateBody(task);
      return saveTask(workspaceRef, boardRef, task.id, body, 'POST', signal);
    },
    async updateTask(workspaceRef, boardRef, taskRef, updates, signal) {
      const body = taskUpdateBody(updates);
      return saveTask(workspaceRef, boardRef, taskRef, body, 'PATCH', signal);
    },
    async batchUpdateTasks(workspaceRef, boardRef, updates, signal) {
      const intents = updates.map(update => ({ id: update.id, data: taskUpdateBody(update.data) }));
      return client.request(boardPath(workspaceRef, boardRef, 'tasks:batch-update'), {
        method: 'POST', body: { updates: intents }, signal,
      }, (payload, requestId) => {
        const rows = (payload as { data?: unknown } | null)?.data;
        if (!Array.isArray(rows) || rows.length !== intents.length) {
          throw new HttpApiError('TASK_SAVE_MISMATCH', 200, requestId, false);
        }
        return intents.map(({ id, data }, index) =>
          confirmTask(rows[index], workspaceRef, boardRef, id, data, requestId));
      });
    },
    async deleteTask(workspaceRef, boardRef, taskRef, signal) {
      await client.request<unknown>(boardPath(workspaceRef, boardRef, `tasks/${ref(taskRef, 'TASK_REF')}`), {
        method: 'DELETE', signal,
      });
    },
    async setTaskTags(workspaceRef, boardRef, taskRef, tagRefs, signal) {
      const response = await client.request<unknown>(boardPath(
        workspaceRef, boardRef, `tasks/${ref(taskRef, 'TASK_REF')}/tags`,
      ), { method: 'PUT', body: { tagIds: tagRefs }, signal });
      return parseHttpTask(data(response, 'TASK_TAGS'));
    },
    async createTag(workspaceRef, tag, signal) {
      const response = await client.request<unknown>(
        `/api/v1/workspaces/${ref(workspaceRef, 'WORKSPACE_REF')}/tags`,
        { method: 'POST', body: { id: tag.id, name: tag.name, color: tag.color, order: tag.order }, signal },
      );
      return parseHttpTag(data(response, 'TAG_CREATE'));
    },
    async updateTag(workspaceRef, tagRef, updates, signal) {
      const body: Record<string, unknown> = {};
      for (const field of ['name', 'color', 'order'] as const) if (hasOwn(updates, field)) body[field] = updates[field];
      const response = await client.request<unknown>(
        `/api/v1/workspaces/${ref(workspaceRef, 'WORKSPACE_REF')}/tags/${ref(tagRef, 'TAG_REF')}`,
        { method: 'PATCH', body, signal },
      );
      return parseHttpTag(data(response, 'TAG_UPDATE'));
    },
    async deleteTag(workspaceRef, tagRef, signal) {
      await client.request<unknown>(
        `/api/v1/workspaces/${ref(workspaceRef, 'WORKSPACE_REF')}/tags/${ref(tagRef, 'TAG_REF')}`,
        { method: 'DELETE', signal },
      );
    },
    async createDependency(workspaceRef, boardRef, dependency, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'dependencies'), {
        method: 'POST', body: dependency, signal,
      });
      return parseHttpDependency(data(response, 'DEPENDENCY_CREATE'));
    },
    async setDependency(workspaceRef, boardRef, dependency, signal) {
      const response = await client.request<unknown>(boardPath(
        workspaceRef, boardRef, `dependencies/${ref(dependency.id, 'DEPENDENCY_REF')}`,
      ), { method: 'PUT', body: dependency, signal });
      return parseHttpDependency(data(response, 'DEPENDENCY_SET'));
    },
    async updateDependency(workspaceRef, boardRef, dependencyRef, updates, signal) {
      const body = { ...updates };
      delete body.id;
      const response = await client.request<unknown>(boardPath(
        workspaceRef, boardRef, `dependencies/${ref(dependencyRef, 'DEPENDENCY_REF')}`,
      ), { method: 'PATCH', body, signal });
      return parseHttpDependency(data(response, 'DEPENDENCY_UPDATE'));
    },
    async deleteDependency(workspaceRef, boardRef, dependencyRef, signal) {
      await client.request<unknown>(boardPath(
        workspaceRef, boardRef, `dependencies/${ref(dependencyRef, 'DEPENDENCY_REF')}`,
      ), { method: 'DELETE', signal });
    },
  };
}
