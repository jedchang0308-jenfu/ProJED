import type { TaskNode } from '../../types';
import { compileTaskFilter } from './predicates';
import type { TaskFilterQuery, TaskFilterableNode } from './types';

export type TaskFilterProjectionNode = Pick<
  TaskNode,
  'boardId' | 'id' | 'isArchived' | 'order' | 'parentId' | 'canonicalTaskId'
> & TaskFilterableNode;

export type TaskFilterResultProjection = {
  matchedTaskIds: Set<string>;
  visibleContainerIds: Set<string>;
  contextOnlyContainerIds: Set<string>;
  visibleTaskIds: Set<string>;
  boardTaskIds: Set<string>;
  matchedTasks: TaskFilterProjectionNode[];
  totalTaskCount: number;
};

type ProjectTaskFilterResultsOptions = {
  boardId?: string | null;
  today?: string;
};

const isSameBoard = (node: Pick<TaskNode, 'boardId'>, boardId?: string | null) =>
  !boardId || node.boardId === boardId;

type EffectiveVisibilityNode = Pick<TaskNode, 'boardId' | 'id' | 'isArchived' | 'parentId'>;

const isStructuralRootParent = (parentId: string | null | undefined, boardId?: string | null) =>
  !parentId || parentId === 'root' || Boolean(boardId && parentId === boardId);

// A parent chain is valid only for this projection's node snapshot and board.
const createVisibilityCheck = () => {
  const known = new Map<EffectiveVisibilityNode, boolean>();
  return <T extends EffectiveVisibilityNode>(
    node: T | null | undefined,
    nodesById: Record<string, T | null | undefined>,
    options: ProjectTaskFilterResultsOptions,
  ): node is T => {
    if (!node || node.isArchived || !isSameBoard(node, options.boardId)) return false;
    const boardId = options.boardId ?? node.boardId;
    const previous = known.get(node);
    if (previous !== undefined) return previous;
    if (isStructuralRootParent(node.parentId, boardId)) return true;
    const path: T[] = [];
    const visit = () => {
      let current = node;
      while (true) {
        const cached = known.get(current);
        if (cached !== undefined) return cached;
        // Re-entering an unfinished path means a cycle.
        known.set(current, false);
        path.push(current);
        const currentParentId = current.parentId;
        if (!currentParentId || isStructuralRootParent(currentParentId, boardId)) return true;
        const parent = nodesById[currentParentId];
        if (!parent) return false;
        if (parent.isArchived) return false;
        if (!isSameBoard(parent, boardId)) return false;
        current = parent;
      }
    };
    if (!visit()) return false;
    for (const item of path) known.set(item, true);
    return true;
  };
};

export const isTaskEffectivelyVisible = <T extends EffectiveVisibilityNode>(
  node: T | null | undefined,
  nodesById: Record<string, T | null | undefined>,
  options: ProjectTaskFilterResultsOptions = {},
): node is T => createVisibilityCheck()(node, nodesById, options);

export const projectTaskFilterResults = <T extends TaskFilterProjectionNode>(
  nodesById: Record<string, T | null | undefined>,
  filters: TaskFilterQuery,
  options: ProjectTaskFilterResultsOptions = {},
): TaskFilterResultProjection => {
  const boardTaskIds = new Set<string>();
  const matchedTaskIds = new Set<string>();
  const visibleContainerIds = new Set<string>();
  const visibleTaskIds = new Set<string>();
  const matchedTasks: TaskFilterProjectionNode[] = [];
  const matchedProjectionNodes: TaskFilterProjectionNode[] = [];
  const matchedPlacementIds = new Set<string>();
  const { boardId = null } = options;
  const compiled = compileTaskFilter(filters, options.today);

  const isTaskEffectivelyVisible = createVisibilityCheck();
  Object.values(nodesById).forEach(node => {
    if (!isTaskEffectivelyVisible(node, nodesById, { boardId })) return;
    const canonicalTaskId = node.canonicalTaskId || node.id;
    boardTaskIds.add(canonicalTaskId);
    if (compiled.matches(node)) {
      if (!matchedTaskIds.has(canonicalTaskId)) matchedTasks.push(node);
      matchedTaskIds.add(canonicalTaskId);
      matchedPlacementIds.add(node.id);
      matchedProjectionNodes.push(node);
    }
  });

  // A structural root can also exist as a row. Never reuse a path cut short by a cycle.
  const expanded = new Set<string>();
  matchedProjectionNodes.forEach(matchedNode => {
    visibleTaskIds.add(matchedNode.id);
    if (!matchedNode.parentId || expanded.has(matchedNode.id)) return;

    const visited = new Set<string>([matchedNode.id]);
    let currentParentId: string | null = matchedNode.parentId;
    while (currentParentId) {
      if (visited.has(currentParentId)) return;
      const parent: T | null | undefined = nodesById[currentParentId];
      if (!parent || parent.isArchived || !isSameBoard(parent, boardId)) break;
      visibleContainerIds.add(parent.id);
      visibleTaskIds.add(parent.id);
      if (expanded.has(parent.id)) break;
      visited.add(currentParentId);
      currentParentId = parent.parentId || null;
    }
    for (const id of visited) expanded.add(id);
  });

  const contextOnlyContainerIds = new Set<string>(
    Array.from(visibleContainerIds).filter(id => !matchedPlacementIds.has(id) && !matchedTaskIds.has(id)),
  );

  matchedTasks.sort((left, right) => (
    (left.order ?? 0) - (right.order ?? 0) || left.id.localeCompare(right.id)
  ));

  return {
    matchedTaskIds,
    visibleContainerIds,
    contextOnlyContainerIds,
    visibleTaskIds,
    boardTaskIds,
    matchedTasks,
    totalTaskCount: boardTaskIds.size,
  };
};

export const orderTaskFilterIdentitySet = <T extends Pick<TaskNode, 'id' | 'order'>>(
  ids: ReadonlySet<string>,
  nodesById: Record<string, T | null | undefined>,
): string[] => Array.from(ids).sort((leftId, rightId) => {
  const left = nodesById[leftId];
  const right = nodesById[rightId];
  return (left?.order ?? 0) - (right?.order ?? 0) || leftId.localeCompare(rightId);
});

export const snapshotTaskFilterProjectionIdentities = <T extends Pick<TaskNode, 'id' | 'order'>>(
  projection: TaskFilterResultProjection,
  nodesById: Record<string, T | null | undefined>,
) => ({
  boardTaskIds: orderTaskFilterIdentitySet(projection.boardTaskIds, nodesById),
  matchedTaskIds: orderTaskFilterIdentitySet(projection.matchedTaskIds, nodesById),
  visibleTaskIds: orderTaskFilterIdentitySet(projection.visibleTaskIds, nodesById),
  contextOnlyContainerIds: orderTaskFilterIdentitySet(projection.contextOnlyContainerIds, nodesById),
});

export const isTaskVisibleInFilterProjection = (
  projection: TaskFilterResultProjection | null | undefined,
  taskId: string | null | undefined,
) => Boolean(taskId && projection?.visibleTaskIds.has(taskId));

export const isTaskMatchedInFilterProjection = (
  projection: TaskFilterResultProjection | null | undefined,
  taskId: string | null | undefined,
) => Boolean(taskId && projection?.matchedTaskIds.has(taskId));
