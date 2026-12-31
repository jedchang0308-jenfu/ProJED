import type { TaskNode } from '../../../types';
import {
  getPlacementScopeKey,
  getTaskPlacementScope,
  getTaskOwnershipRef,
  taskOwnershipEquals,
  type PlacementScope,
} from '../../../features/taskWorkbench/taskPlacementCommand';
import type { TaskDropSurfaceKind } from './taskDragTypes';

export interface TaskDropDescriptor {
  nodeId: string;
  surfaceKind: TaskDropSurfaceKind;
  orderingPosition?: 'before' | 'after';
}

export interface TaskDropIntent {
  parentId: string | null;
  order: number;
  nodeType?: TaskNode['nodeType'];
  displayPosition: 'before' | 'after' | 'append';
}

/** Complete post-drop sibling ordering for the affected placement scopes. */
export interface TaskMoveOrderingPlan {
  sourceScopeKey: string;
  destinationScopeKey: string;
  sourceSiblingIds: readonly string[];
  destinationSiblingIds: readonly string[];
}

export interface PrimaryTaskMovePlan {
  sourceNodeId: string;
  targetNodeId: string;
  outcomeKind: TaskDropOutcome['kind'];
  intent: TaskDropIntent | null;
  ordering: TaskMoveOrderingPlan | null;
}

export type TaskDropOutcome =
  | { kind: 'move'; intent: TaskDropIntent }
  | { kind: 'origin'; intent: TaskDropIntent }
  | { kind: 'invalid'; intent: null };

export const buildTaskParentIndex = (nodesRecord: Record<string, TaskNode>) => {
  const parentIndex: Record<string, string[]> = {};
  Object.values(nodesRecord).forEach((node) => {
    if (node.isArchived) return;
    const key = getPlacementScopeKey(getTaskPlacementScope(node));
    if (!parentIndex[key]) parentIndex[key] = [];
    parentIndex[key].push(node.id);
  });
  Object.keys(parentIndex).forEach((parentId) => {
    parentIndex[parentId].sort((leftId, rightId) =>
      (nodesRecord[leftId]?.order ?? 0) - (nodesRecord[rightId]?.order ?? 0));
  });
  return parentIndex;
};

const taskIdsInScope = (nodes: Record<string, TaskNode>, key: string) =>
  Object.values(nodes)
    .filter(node => !node.isArchived && getPlacementScopeKey(getTaskPlacementScope(node)) === key)
    .map(node => node.id);

export const isTaskDropIntentOrigin = (
  draggedNodeId: string,
  intent: TaskDropIntent | null,
  nodesRecord: Record<string, TaskNode>,
) => {
  const draggedNode = nodesRecord[draggedNodeId];
  if (!draggedNode || !intent) return false;
  if ((draggedNode.parentId || null) !== intent.parentId) return false;
  if ((intent.nodeType ?? draggedNode.nodeType) !== draggedNode.nodeType) return false;

  const originalScopeKey = getPlacementScopeKey(getTaskPlacementScope(draggedNode));
  const siblings = taskIdsInScope(nodesRecord, originalScopeKey);
  const rank = (id: string) => nodesRecord[id]?.order ?? 0;
  const movedRank = (id: string) => id === draggedNodeId ? intent.order ?? 0 : rank(id);
  const originalOrder = siblings.slice().sort((a, b) => rank(a) - rank(b));
  const movedOrder = siblings.sort((a, b) => movedRank(a) - movedRank(b));
  return originalOrder.every((id, i) => id === movedOrder[i]);
};

export const getTaskAppendOrder = (
  parentId: string,
  excludeId: string | undefined,
  nodesRecord: Record<string, TaskNode>,
  parentIndex?: Record<string, string[]>,
) => {
  const parentNode = nodesRecord[parentId];
  if (!parentNode) return 0;
  const scope: PlacementScope = {
    ownership: getTaskOwnershipRef(parentNode),
    parentId,
  };
  const key = getPlacementScopeKey(scope);
  const childIds = parentIndex ? parentIndex[key] ?? [] : taskIdsInScope(nodesRecord, key);
  return childIds.reduce((max, id) => {
    if (id === excludeId) return max;
    const node = nodesRecord[id];
    return node ? Math.max(max, node.order ?? 0) : max;
  }, -1) + 1;
};

const isDescendantOf = (
  nodeId: string,
  possibleAncestorId: string,
  nodesRecord: Record<string, TaskNode>,
) => {
  let current = nodesRecord[nodeId]?.parentId;
  const visited = new Set<string>();
  while (current) {
    if (current === possibleAncestorId) return true;
    if (visited.has(current)) return false;
    visited.add(current);
    current = nodesRecord[current]?.parentId || null;
  }
  return false;
};

export const isValidTaskDropIntent = (
  draggedNodeId: string,
  intent: TaskDropIntent | null,
  nodesRecord: Record<string, TaskNode>,
) => {
  if (!intent || intent.parentId === draggedNodeId) return false;
  return !intent.parentId || !isDescendantOf(intent.parentId, draggedNodeId, nodesRecord);
};

export const classifyTaskDropOutcome = ({
  draggedNodeId,
  intent,
  nodesRecord,
}: {
  draggedNodeId: string;
  intent: TaskDropIntent | null;
  nodesRecord: Record<string, TaskNode>;
}): TaskDropOutcome => {
  if (!isValidTaskDropIntent(draggedNodeId, intent, nodesRecord) || !intent) {
    return { kind: 'invalid', intent: null };
  }
  return isTaskDropIntentOrigin(draggedNodeId, intent, nodesRecord)
    ? { kind: 'origin', intent }
    : { kind: 'move', intent };
};

const getReorderIntent = (
  draggedNode: TaskNode,
  targetNode: TaskNode,
  orderingPosition?: 'before' | 'after',
) => {
  if (orderingPosition) {
    return {
      order: (targetNode.order ?? 0) + (orderingPosition === 'after' ? 0.5 : -0.5),
      displayPosition: orderingPosition,
    };
  }
  const sameParent = (draggedNode.parentId || null) === (targetNode.parentId || null);
  const movingDown = sameParent && (draggedNode.order ?? 0) < (targetNode.order ?? 0);
  return {
    order: (targetNode.order ?? 0) + (movingDown ? 0.5 : -0.5),
    displayPosition: movingDown ? 'after' as const : 'before' as const,
  };
};

export const resolveTaskDropIntent = ({
  source,
  target,
  nodesRecord,
}: {
  source: TaskDropDescriptor;
  target: TaskDropDescriptor;
  nodesRecord: Record<string, TaskNode>;
}): TaskDropIntent | null => {
  const draggedNode = nodesRecord[source.nodeId];
  const targetNode = nodesRecord[target.nodeId];
  if (!draggedNode || !targetNode || draggedNode.isArchived || targetNode.isArchived) return null;
  if (draggedNode.id === targetNode.id) return null;
  if (
    target.surfaceKind === 'task-title-child'
    && (draggedNode.workspaceId !== targetNode.workspaceId || draggedNode.boardId !== targetNode.boardId)
    && getTaskOwnershipRef(draggedNode).kind !== 'account_unplaced'
  ) return null;

  const sourceIsColumn = source.surfaceKind === 'column-header';
  const targetIsRoot = target.surfaceKind === 'column-header' || target.surfaceKind === 'root-drop';
  const shouldBecomeTask = sourceIsColumn && !targetIsRoot;
  const rootNodeType = sourceIsColumn ? draggedNode.nodeType : 'group';
  let intent: TaskDropIntent | null = null;

  if (target.surfaceKind === 'column-header') {
    const reorder = getReorderIntent(draggedNode, targetNode, target.orderingPosition);
    intent = {
      parentId: targetNode.parentId || null,
      order: reorder.order,
      nodeType: rootNodeType,
      displayPosition: reorder.displayPosition,
    };
  } else if (target.surfaceKind === 'root-drop') {
    intent = {
      parentId: null,
      order: (targetNode.order ?? 0) + 1,
      nodeType: rootNodeType,
      displayPosition: 'append',
    };
  } else if (target.surfaceKind === 'kanban-card') {
    const reorder = getReorderIntent(draggedNode, targetNode, target.orderingPosition);
    intent = {
      parentId: targetNode.parentId || null,
      order: reorder.order,
      nodeType: shouldBecomeTask ? 'task' : draggedNode.nodeType,
      displayPosition: reorder.displayPosition,
    };
  } else if (target.surfaceKind === 'checklist-row' && targetNode.parentId) {
    const reorder = getReorderIntent(draggedNode, targetNode, target.orderingPosition);
    intent = {
      parentId: targetNode.parentId,
      order: reorder.order,
      nodeType: shouldBecomeTask ? 'task' : draggedNode.nodeType,
      displayPosition: reorder.displayPosition,
    };
  } else if (
    target.surfaceKind === 'column-drop'
    || target.surfaceKind === 'checklist-drop'
    || target.surfaceKind === 'task-title-child'
  ) {
    intent = {
      parentId: targetNode.id,
      order: getTaskAppendOrder(targetNode.id, draggedNode.id, nodesRecord),
      nodeType: shouldBecomeTask ? 'task' : draggedNode.nodeType,
      displayPosition: 'append',
    };
  }

  return isValidTaskDropIntent(draggedNode.id, intent, nodesRecord) ? intent : null;
};

export const resolveTaskDropOutcome = ({
  source,
  target,
  nodesRecord,
}: {
  source: TaskDropDescriptor;
  target: TaskDropDescriptor;
  nodesRecord: Record<string, TaskNode>;
}): TaskDropOutcome => {
  const intent = resolveTaskDropIntent({ source, target, nodesRecord });
  if (!intent) return { kind: 'invalid', intent: null };
  const sourceNode = nodesRecord[source.nodeId];
  const targetNode = nodesRecord[target.nodeId];
  if (sourceNode && targetNode && !taskOwnershipEquals(
    getTaskOwnershipRef(sourceNode),
    getTaskOwnershipRef(targetNode),
  )) {
    return { kind: 'move', intent };
  }
  // resolveTaskDropIntent already rejected invalid and cyclic placements.
  return isTaskDropIntentOrigin(source.nodeId, intent, nodesRecord)
    ? { kind: 'origin', intent }
    : { kind: 'move', intent };
};

export const getTaskMoveOrderingPlan = (
  sourceNode: TaskNode,
  targetNode: TaskNode,
  intent: TaskDropIntent,
  nodesRecord: Record<string, TaskNode>,
) => {
  const sourceScopeKey = getPlacementScopeKey(getTaskPlacementScope(sourceNode));
  const destinationScopeKey = getPlacementScopeKey(getTaskPlacementScope({ ...sourceNode, parentId: intent.parentId }));
  const parentIndex = buildTaskParentIndex(nodesRecord);
  const sourceIds = parentIndex[sourceScopeKey] || [];
  if (!sourceIds.includes(sourceNode.id)) return null;

  const sourceWithoutDragged = sourceIds.filter(id => id !== sourceNode.id);
  const destinationAfter = sourceScopeKey === destinationScopeKey
    ? sourceWithoutDragged.slice()
    : (parentIndex[destinationScopeKey] || []).slice();
  const targetIndex = destinationAfter.indexOf(targetNode.id);
  if (intent.displayPosition !== 'append' && targetIndex < 0) return null;

  const insertionIndex = intent.displayPosition === 'append'
    ? destinationAfter.length
    : targetIndex + (intent.displayPosition === 'after' ? 1 : 0);
  destinationAfter.splice(insertionIndex, 0, sourceNode.id);
  const sameScope = sourceScopeKey === destinationScopeKey;
  const ordering: TaskMoveOrderingPlan = {
    sourceScopeKey,
    destinationScopeKey,
    sourceSiblingIds: sameScope ? destinationAfter : sourceWithoutDragged,
    destinationSiblingIds: destinationAfter,
  };
  return { ordering, isOriginOrder: sameScope && sourceIds.every((id, index) => id === destinationAfter[index]) };
};

/**
 * Resolve a primary Board/Goal drop into one deterministic plan. Geometry is
 * responsible only for selecting the target and before/after/append edge;
 * this function performs the exact sibling splice against the latest store
 * snapshot so dense and sparse orders cannot drift apart.
 */
export const resolvePrimaryTaskMovePlan = ({
  source,
  target,
  nodesRecord,
}: {
  source: TaskDropDescriptor;
  target: TaskDropDescriptor;
  nodesRecord: Record<string, TaskNode>;
}): PrimaryTaskMovePlan => {
  const invalid = (intent: TaskDropIntent | null = null): PrimaryTaskMovePlan => ({
    sourceNodeId: source.nodeId,
    targetNodeId: target.nodeId,
    outcomeKind: 'invalid',
    intent,
    ordering: null,
  });
  const sourceNode = nodesRecord[source.nodeId];
  const targetNode = nodesRecord[target.nodeId];
  if (!sourceNode || !targetNode || sourceNode.isArchived || targetNode.isArchived
    || sourceNode.id === targetNode.id) return invalid();

  const intent = resolveTaskDropIntent({ source, target, nodesRecord });
  if (!intent) return invalid();
  const move = getTaskMoveOrderingPlan(sourceNode, targetNode, intent, nodesRecord);
  if (!move) return invalid(intent);
  const origin = move.isOriginOrder
    && (intent.nodeType ?? sourceNode.nodeType) === sourceNode.nodeType
    && (sourceNode.parentId || null) === (intent.parentId || null);
  const ownershipChanged = !taskOwnershipEquals(
    getTaskOwnershipRef(sourceNode),
    getTaskOwnershipRef(targetNode),
  );
  return {
    sourceNodeId: sourceNode.id,
    targetNodeId: targetNode.id,
    outcomeKind: ownershipChanged ? 'move' : origin ? 'origin' : 'move',
    intent,
    ordering: move.ordering,
  };
};

export const taskDragSourceKindToSurfaceKind = (
  sourceKind: string,
): TaskDropSurfaceKind | null => {
  if (sourceKind === 'column-header' || sourceKind === 'wbs-column') return 'column-header';
  if (sourceKind === 'kanban-card' || sourceKind === 'wbs-card' || sourceKind === 'wbs-list-row') return 'kanban-card';
  if (sourceKind === 'checklist-row' || sourceKind === 'wbs-checklist') return 'checklist-row';
  if (sourceKind === 'workbench-unplaced-row') return 'workbench-unplaced-row';
  return null;
};

export const desktopTargetTypeToSurfaceKind = (
  targetType: string | undefined,
): TaskDropSurfaceKind | null => {
  if (targetType === 'wbs-column') return 'column-header';
  if (targetType === 'wbs-column-drop') return 'column-drop';
  if (targetType === 'wbs-root-drop') return 'root-drop';
  if (targetType === 'wbs-card') return 'kanban-card';
  if (targetType === 'wbs-checklist') return 'checklist-row';
  if (targetType === 'wbs-card-drop') return 'checklist-drop';
  if (targetType === 'wbs-checklist-drop') return 'checklist-drop';
  if (targetType === 'wbs-task-title-child') return 'task-title-child';
  return null;
};
