import React from 'react';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { TaskPlacementTreeRow } from './taskPlacementRows';
export type { TaskPlacementTreeRow } from './taskPlacementRows';

export const TaskPlacementTree: React.FC<{
  rows: readonly TaskPlacementTreeRow[];
  className?: string;
  children: (row: TaskPlacementTreeRow) => React.ReactNode;
}> = ({ rows, className, children }) => {
  if (rows.length === 0) return null;
  return (
    <div className={className} data-task-placement-tree="true">
      <SortableContext items={rows.map(row => row.placementId)} strategy={verticalListSortingStrategy}>
        {rows.map(row => (
          <React.Fragment key={row.placementId}>{children(row)}</React.Fragment>
        ))}
      </SortableContext>
    </div>
  );
};
