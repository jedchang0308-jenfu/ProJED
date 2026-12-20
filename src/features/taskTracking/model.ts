import type { TaskNode } from '../../types';
import { TaskTrackingError } from './errors';
import type {
  TaskProjectionNode,
  TaskTrackingReference,
} from './types';

export const PRIMARY_PLACEMENT_PREFIX = 'primary:';

export const primaryPlacementId = (taskId: string) => `${PRIMARY_PLACEMENT_PREFIX}${taskId}`;

export const isPrimaryPlacementId = (placementId: string) => placementId.startsWith(PRIMARY_PLACEMENT_PREFIX);

export const createTrackingReferenceId = () =>
  `tracking_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

export const toPrimaryPlacement = (task: TaskNode) => ({
  id: primaryPlacementId(task.id),
  taskId: task.id,
  workspaceId: task.workspaceId,
  boardId: task.boardId,
  parentPlacementId: task.parentId ? primaryPlacementId(task.parentId) : null,
  order: task.order,
  kanbanStageId: task.kanbanStageId,
  revision: 1,
});

export const activeTrackingReferences = (
  references: readonly TaskTrackingReference[],
  workspaceId?: string,
  boardId?: string,
) => references.filter(reference =>
  !reference.removedAt
  && (!workspaceId || reference.workspaceId === workspaceId)
  && (!boardId || reference.boardId === boardId)
);

/**
 * A projection is only valid while the canonical task and every canonical
 * ancestor remain active.  This mirrors the filter visibility rule and keeps
 * stale references from leaking a descendant of an archived source subtree.
 */
export function createTaskVisibilityCheck(taskById: Pick<ReadonlyMap<string, TaskNode>, 'get'>) {
  const known = new Map<TaskNode, boolean>();
  return (task: TaskNode | null | undefined): boolean => {
    if (!task || task.isArchived) return false;
    const cached = known.get(task);
    if (cached !== undefined) return cached;
    const canonical = taskById.get(task.id) === task;
    const path: TaskNode[] = [];
    const ids = new Set<string>();
    let current: TaskNode | undefined = task;
    let visible = false;
    while (current && !current.isArchived && !ids.has(current.id)) {
      const result = canonical ? known.get(current) : undefined;
      if (result !== undefined) { visible = result; break; }
      ids.add(current.id);
      path.push(current);
      if (!current.parentId) { visible = true; break; }
      current = taskById.get(current.parentId);
    }
    if (canonical) for (const item of path) known.set(item, visible);
    return visible;
  };
}

export const isCanonicalTaskEffectivelyVisible = (
  task: TaskNode | null | undefined,
  taskById: ReadonlyMap<string, TaskNode>,
) => createTaskVisibilityCheck(taskById)(task);

export function collectReferenceSubtree(
  eligible: readonly TaskTrackingReference[],
  rootPlacementId: string,
  order: 'placement' | 'stored',
) {
  const root = eligible.find(reference => reference.id === rootPlacementId);
  if (!root) return [];
  const byParent = new Map<string | null, TaskTrackingReference[]>();
  for (const reference of eligible) {
    const siblings = byParent.get(reference.parentPlacementId);
    if (siblings) siblings.push(reference);
    else byParent.set(reference.parentPlacementId, [reference]);
  }
  const result: TaskTrackingReference[] = [];
  const visited = new Set<string>();
  const pending = [root];
  while (pending.length) {
    const reference = pending.pop()!;
    if (visited.has(reference.id)) throw new TaskTrackingError('CYCLE_DETECTED', '追蹤副本子樹含有重複位置。');
    visited.add(reference.id);
    result.push(reference);
    const children = byParent.get(reference.id);
    if (!children) continue;
    if (order === 'placement') children.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  return result;
}

export const getReferenceSubtree = (
  references: readonly TaskTrackingReference[],
  rootPlacementId: string,
) => collectReferenceSubtree(activeTrackingReferences(references), rootPlacementId, 'placement');

export const assertTrackingReferenceInvariant = (
  references: readonly TaskTrackingReference[],
  sourceTask: TaskNode,
  input: { boardId: string; parentPlacementId: string | null },
) => {
  if (sourceTask.workspaceId !== references.find(reference => reference.taskId === sourceTask.id)?.workspaceId
      && references.some(reference => reference.taskId === sourceTask.id)) {
    throw new TaskTrackingError('CROSS_WORKSPACE_UNSUPPORTED', '追蹤副本必須位於同一工作區。');
  }
  if (input.boardId.trim() === '') throw new TaskTrackingError('NOT_FOUND', '目標看板不存在。');
  const duplicate = activeTrackingReferences(references).some(reference =>
    reference.taskId === sourceTask.id
    && reference.boardId === input.boardId
    && reference.parentPlacementId === input.parentPlacementId
  );
  if (duplicate) throw new TaskTrackingError('DUPLICATE_REFERENCE', '同一任務在相同位置已有追蹤副本。');
};

export const buildProjectionNodes = (
  tasks: readonly TaskNode[],
  references: readonly TaskTrackingReference[],
  boardId: string,
  access: { canEditCanonicalTask: boolean; canManageReferenceHere: boolean },
): TaskProjectionNode[] => {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const isVisible = createTaskVisibilityCheck(taskById);
  const primaries = tasks
    .filter(task => task.boardId === boardId && isVisible(task))
    .map(task => {
      const placement = toPrimaryPlacement(task);
      return {
        placementId: placement.id,
        taskId: task.id,
        placementKind: 'primary' as const,
        workspaceId: task.workspaceId,
        boardId: task.boardId,
        parentPlacementId: placement.parentPlacementId,
        order: placement.order,
        kanbanStageId: placement.kanbanStageId,
        task,
        access: { canRead: true as const, ...access },
      };
    });
  const projections = activeTrackingReferences(references, undefined, boardId)
    .map(reference => {
      const task = taskById.get(reference.taskId);
      if (!task || !isVisible(task)) return null;
      return {
        placementId: reference.id,
        taskId: reference.taskId,
        placementKind: 'tracking_reference' as const,
        workspaceId: reference.workspaceId,
        boardId: reference.boardId,
        parentPlacementId: reference.parentPlacementId,
        order: reference.order,
        kanbanStageId: reference.kanbanStageId,
        task: { ...task, boardId: reference.boardId },
        access: { canRead: true as const, ...access },
      };
    })
    .filter(Boolean) as TaskProjectionNode[];
  return [...primaries, ...projections].sort((a, b) => a.order - b.order || a.placementId.localeCompare(b.placementId));
};

/**
 * Timeline/workbench surfaces identify a task by canonical taskId, therefore
 * a task shown through several placements is deliberately collapsed to one
 * row.  A source task that is not in the active board is represented by a
 * read-only board-local clone whose id remains the canonical task id.
 */
export const buildCollapsedProjectionTasks = (
  tasks: readonly TaskNode[],
  references: readonly TaskTrackingReference[],
  boardId: string,
): TaskNode[] => {
  return collapsedTasksForBoards(tasks, references)(boardId);
};

function groupByBoard<T extends { boardId: string }>(rows: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.boardId);
    if (group) group.push(row);
    else groups.set(row.boardId, [row]);
  }
  return groups;
}

function collapsedTasksForBoards(
  tasks: readonly TaskNode[], references: readonly TaskTrackingReference[],
  compare = (a: TaskNode, b: TaskNode) => a.order - b.order || a.id.localeCompare(b.id),
) {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const isVisible = createTaskVisibilityCheck(taskById);
  const tasksByBoard = groupByBoard(tasks);
  const active = activeTrackingReferences(references);
  const referencesByBoard = groupByBoard(active);
  const referenceById = new Map(active.map(reference => [reference.id, reference]));
  return (boardId: string) => {
    const result = new Map<string, TaskNode>();
    for (const task of tasksByBoard.get(boardId) ?? []) {
      if (isVisible(task)) result.set(task.id, task);
    }
    const boardReferences = boardId ? referencesByBoard.get(boardId) ?? [] : active;
    boardReferences.forEach(reference => {
      const task = taskById.size === tasks.length
        ? taskById.get(reference.taskId)
        : tasks.find(item => item.id === reference.taskId);
      if (!task || !isVisible(task) || result.has(task.id)) return;
      const parentPlacement = reference.parentPlacementId;
      const parentId = parentPlacement
        ? parentPlacement.startsWith(PRIMARY_PLACEMENT_PREFIX)
          ? parentPlacement.slice(PRIMARY_PLACEMENT_PREFIX.length)
          : referenceById.get(parentPlacement)?.taskId ?? null
        : null;
      result.set(task.id, {
        ...task,
        boardId,
        parentId,
        order: reference.order,
        kanbanStageId: reference.kanbanStageId,
        isTrackingReference: true,
        trackingReferenceId: reference.id,
        trackingReferenceParentPlacementId: reference.parentPlacementId,
      });
    });
    return [...result.values()].sort(compare);
  };
}

/**
 * Workbench is a cross-board task surface: a canonical task with any number
 * of visible placements still renders once. Prefer the primary placement when
 * it is available; otherwise retain the first visible reference projection so
 * a derived-only reader can still see the task without source-board access.
 */
export function createWorkbenchProjectionReader(tasks: readonly TaskNode[], references: readonly TaskTrackingReference[]) {
  const compare = (a: TaskNode, b: TaskNode) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id);
  const forBoard = collapsedTasksForBoards(tasks, references, compare);
  const cachedBoards = new Map<string, TaskNode[]>();
  const read = (id: string) => {
    if (!cachedBoards.has(id)) cachedBoards.set(id, forBoard(id));
    return cachedBoards.get(id)!;
  };
  return (boardIds: readonly string[]): TaskNode[] => {
    if (boardIds.length === 1) return read(boardIds[0]).slice();
    const byTaskId = new Map<string, TaskNode>();
    boardIds.forEach(boardId => {
      read(boardId).forEach(task => {
        const existing = byTaskId.get(task.id);
        if (!existing || (existing.isTrackingReference && !task.isTrackingReference)) {
          byTaskId.set(task.id, task);
        }
      });
    });
    return [...byTaskId.values()].sort(compare);
  };
}

export const buildWorkbenchProjectionTasks = (
  tasks: readonly TaskNode[],
  references: readonly TaskTrackingReference[],
  boardIds: readonly string[],
): TaskNode[] => createWorkbenchProjectionReader(tasks, references)(boardIds);

/**
 * Mind Map (like Board/List) is a placement surface: a task may appear more
 * than once when it is tracked under different parents in the same board.
 * References therefore receive a stable placement-scoped `id` while the
 * canonical task identity remains available as `canonicalTaskId` for details
 * and mutation guards.  Timeline/workbench consumers must continue using
 * buildCollapsedProjectionTasks so one task still produces one time/workbench
 * row there.
 */
export const buildExpandedProjectionTasks = (
  tasks: readonly TaskNode[],
  references: readonly TaskTrackingReference[],
  boardId: string,
): TaskNode[] => {
  if (!boardId) return [];
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const isVisible = createTaskVisibilityCheck(taskById);
  const referenceById = new Map(activeTrackingReferences(references).map(reference => [reference.id, reference]));
  const primaryTasks = tasks
    .filter(task => task.boardId === boardId && isVisible(task))
    .map(task => ({ ...task }));
  const referenceTasks = activeTrackingReferences(references, undefined, boardId)
    .map(reference => {
      const task = taskById.get(reference.taskId);
      if (!task || !isVisible(task)) return null;
      const parentPlacementId = reference.parentPlacementId;
      const parentId = parentPlacementId
        ? parentPlacementId.startsWith(PRIMARY_PLACEMENT_PREFIX)
          ? parentPlacementId.slice(PRIMARY_PLACEMENT_PREFIX.length)
          : referenceById.get(parentPlacementId)?.id ?? null
        : null;
      return {
        ...task,
        id: reference.id,
        boardId: reference.boardId,
        parentId,
        order: reference.order,
        kanbanStageId: reference.kanbanStageId,
        isTrackingReference: true,
        trackingReferenceId: reference.id,
        trackingReferenceParentPlacementId: reference.parentPlacementId,
        // Ephemeral only; never persisted as part of the canonical task.
        canonicalTaskId: task.id,
      } as TaskNode & { canonicalTaskId: string };
    })
    .filter(Boolean) as TaskNode[];
  return [...primaryTasks, ...referenceTasks]
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
};

export const buildProjectionParentIndex = (tasks: readonly TaskNode[]) => tasks.reduce<Record<string, string[]>>((index, task) => {
  const key = task.parentId || 'root';
  (index[key] ??= []).push(task.id);
  return index;
}, Object.create(null));

/**
 * Filter consumers that still render the canonical WBS rows need a board-local
 * task shape for a cross-board reference.  The clone is only a filter input;
 * callers must continue to read and mutate the canonical task by taskId.
 */
export const buildTaskFilterNodesWithTrackingReferences = (
  tasks: Readonly<Record<string, TaskNode>>,
  references: readonly TaskTrackingReference[],
  boardId: string,
) => {
  const placements = activeTrackingReferences(references, undefined, boardId);
  if (!placements.length) return tasks;
  const nodes: Record<string, TaskNode> = Object.create(null);
  for (const id of Object.keys(tasks)) nodes[id] = tasks[id];
  const taskById = { get: (id: string) => Object.prototype.hasOwnProperty.call(tasks, id) ? tasks[id] : undefined };
  const isVisible = createTaskVisibilityCheck(taskById);
  const referenceById = new Map(activeTrackingReferences(references).map(reference => [reference.id, reference]));

  placements.forEach(reference => {
    const task = taskById.get(reference.taskId);
    if (!task || !isVisible(task) || task.boardId === boardId) return;
    const parentPlacementId = reference.parentPlacementId;
    const parentId = parentPlacementId
      ? parentPlacementId.startsWith(PRIMARY_PLACEMENT_PREFIX)
        ? taskById.get(parentPlacementId.slice(PRIMARY_PLACEMENT_PREFIX.length))?.boardId === boardId
          ? parentPlacementId.slice(PRIMARY_PLACEMENT_PREFIX.length)
          : null
        : referenceById.get(parentPlacementId)?.taskId ?? null
      : null;
    nodes[task.id] = {
      ...task,
      boardId,
      parentId,
      order: reference.order,
      kanbanStageId: reference.kanbanStageId,
    };
  });

  return nodes;
};
