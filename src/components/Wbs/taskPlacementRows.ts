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
  const rows = [
    ...primaryTasks.map(task => ({
      task,
      order: task.order,
      placementId: primaryPlacementId(task.id),
    })),
    ...trackingReferences
      .filter(reference => !reference.removedAt && reference.parentPlacementId === parentPlacementId)
      .map(reference => ({
        task: tasksById[reference.taskId],
        reference,
        order: reference.order,
        placementId: reference.id,
      }))
      .filter((row): row is TaskPlacementTreeRow & { reference: TaskTrackingReference } => Boolean(row.task)),
  ]
    .filter(row => !row.task.isArchived)
    .filter(row => {
      if (seen.has(row.placementId)) return false;
      seen.add(row.placementId);
      return true;
    })
    .sort((left, right) => left.order - right.order || left.placementId.localeCompare(right.placementId));
  return rows;
};
