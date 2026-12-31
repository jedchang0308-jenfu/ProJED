import type { TaskNode } from '../../types';
import type { TaskTrackingReference } from '../../features/taskTracking/types';
import { primaryPlacementId } from '../../features/taskTracking/model';

export type TaskPlacementTreeRow = {
  task: TaskNode;
  reference?: TaskTrackingReference;
  order: number;
  placementId: string;
};

export const buildTaskPlacementTreeRows = ({
  primaryTasks,
  trackingReferences,
  tasksById,
  parentPlacementId,
}: {
  primaryTasks: readonly TaskNode[];
  trackingReferences: readonly TaskTrackingReference[];
  tasksById: Readonly<Record<string, TaskNode>>;
  parentPlacementId: string | null;
}): TaskPlacementTreeRow[] => {
  const seen = new Set<string>();
  const rows: TaskPlacementTreeRow[] = [];
  for (const task of primaryTasks) {
    const placementId = primaryPlacementId(task.id);
    if (task.isArchived || seen.has(placementId)) continue;
    seen.add(placementId);
    rows.push({ task, order: task.order, placementId });
  }
  for (const reference of trackingReferences) {
    if (reference.removedAt || reference.parentPlacementId !== parentPlacementId || seen.has(reference.id)) continue;
    const task = tasksById[reference.taskId];
    if (!task || task.isArchived) continue;
    seen.add(reference.id);
    rows.push({ task, reference, order: reference.order, placementId: reference.id });
  }
  return rows.sort((left, right) => left.order - right.order || left.placementId.localeCompare(right.placementId));
};
