import type { TaskNode } from '../../types';
import type { HierarchicalTaskViewItem } from '../../utils/taskHierarchy';
import { buildTaskPlacementTreeRows } from '../../components/Wbs/taskPlacementRows';
import { createTaskVisibilityCheck } from '../taskTracking/model';
import type { TaskTrackingReference } from '../taskTracking/types';

export type GoalTaskRow = HierarchicalTaskViewItem & {
  rowId: string;
  rowParentId: string | null;
  reference?: TaskTrackingReference;
  hasChildren: boolean;
};

export function buildGoalTaskRows({
  nodes, parentNodesIndex, boardId, visibleTaskIds, references,
}: {
  nodes: Record<string, TaskNode>;
  parentNodesIndex: Record<string, string[]>;
  boardId: string;
  visibleTaskIds: ReadonlySet<string>;
  references: readonly TaskTrackingReference[];
}): GoalTaskRow[] {
  const rows: GoalTaskRow[] = [];
  const visited = new Set<string>();
  const referencesByParent = new Map<string | null, TaskTrackingReference[]>();
  if (references.length) {
    let isVisible: ReturnType<typeof createTaskVisibilityCheck> | undefined;
    for (const reference of references) {
      if (reference.boardId !== boardId || reference.removedAt || !visibleTaskIds.has(reference.taskId)) continue;
      const task = nodes[reference.taskId];
      if (!task) continue;
      isVisible ??= createTaskVisibilityCheck(new Map(Object.values(nodes).map(node => [node.id, node])));
      if (!isVisible(task)) continue;
      const group = referencesByParent.get(reference.parentPlacementId) ?? [];
      group.push(reference);
      referencesByParent.set(reference.parentPlacementId, group);
    }
  }
  const childrenOf = (primaryIds: readonly string[], parentPlacementId: string | null) => {
    const primaryTasks: TaskNode[] = [];
    for (const id of primaryIds) {
      const task = nodes[id];
      if (task?.boardId === boardId && visibleTaskIds.has(id)) primaryTasks.push(task);
    }
    return buildTaskPlacementTreeRows({
      primaryTasks, trackingReferences: referencesByParent.get(parentPlacementId) ?? [], tasksById: nodes, parentPlacementId,
    });
  };
  const roots = [...(parentNodesIndex[boardId] ?? []), ...(parentNodesIndex.root ?? [])];
  const pending = childrenOf(roots, null).reverse().map(placement => ({
    placement, rowParentId: null as string | null, level: 0,
  }));
  while (pending.length) {
    const { placement: { task, reference, placementId }, rowParentId, level } = pending.pop()!;
    if (visited.has(placementId)) continue;
    visited.add(placementId);
    const rowId = reference?.id ?? task.id;
    const childIds = reference ? [] : parentNodesIndex[task.id] ?? [];
    const type = level === 0 ? 'list' : level === 1 ? 'card' : 'checklist';
    const hasChildren = childIds.length > 0 || referencesByParent.has(placementId);
    rows.push({
      ...task, rowId, rowParentId, reference, type, row: rows.length, level,
      hasChildren,
    });
    if (hasChildren) {
      const children = childrenOf(childIds, placementId);
      for (let i = children.length - 1; i >= 0; i--) {
        pending.push({ placement: children[i], rowParentId: rowId, level: level + 1 });
      }
    }
  }
  return rows;
}

// Preorder keeps every collapsed subtree contiguous, including tracking placements.
export function visibleGoalRows(rows: GoalTaskRow[], collapsedIds: ReadonlySet<string>) {
  if (!collapsedIds.size) return rows;
  const visible: GoalTaskRow[] = [];
  let hiddenBelow = Infinity;
  for (const item of rows) {
    if (item.level > hiddenBelow) continue;
    visible.push(item.row === visible.length ? item : { ...item, row: visible.length });
    hiddenBelow = collapsedIds.has(item.rowId) ? item.level : Infinity;
  }
  return visible;
}
