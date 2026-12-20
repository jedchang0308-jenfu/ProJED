/**
 * KanbanChecklist — Board adapter for the shared L3+ task checklist tree.
 * Board-only dependency and record-capture state stays at the host boundary;
 * row content, placement projection and interaction binding live in the shared tree.
 */
import React from 'react';
import useRecordStore from '../../store/useRecordStore';
import useBoardStore from '../../store/useBoardStore';
import { KanbanDependencyContext } from './dependencyContexts';
import type { TaskNode } from '../../types';
import type { TaskTrackingReference } from '../../features/taskTracking/types';
import type { TaskFilterResultProjection } from '../../features/taskFilters';
import { TaskChecklistTree } from './TaskChecklistTree';
import { getMeetingTaskReservations, MEETING_TASK_RESERVATIONS_KEY } from '../../utils/meetingTaskReservation';

interface KanbanChecklistProps {
  parentId: string;
  depth?: number;
  previewNodes?: Record<string, TaskNode> | null;
  previewParentIndex?: Record<string, string[]> | null;
  ancestorIds?: string[];
  ancestorPlacementIds?: string[];
  parentPlacementId?: string;
  trackingReference?: TaskTrackingReference;
  filterProjection?: TaskFilterResultProjection | null;
}

export const KanbanChecklist: React.FC<KanbanChecklistProps> = (props) => {
  const dependencyContext = React.useContext(KanbanDependencyContext);
  const dependencySelection = dependencyContext?.dependencySelection || null;
  const isRecordCaptureMode = useRecordStore(state => state.isTaskSelectionMode);
  const links = useRecordStore(state => state.isTaskSelectionMode ? state.draft?.taskLinks : undefined);
  const reservations = useRecordStore(({ isMeetingMode, draft: recordDraft }) =>
    isMeetingMode && recordDraft?.type === 'meeting' && recordDraft.status === 'draft'
      ? recordDraft.metadata?.[MEETING_TASK_RESERVATIONS_KEY] : undefined);
  const meetingReservationValues = React.useMemo(
    () => getMeetingTaskReservations({ [MEETING_TASK_RESERVATIONS_KEY]: reservations })?.values ?? null,
    [reservations],
  );
  const insertRecordTaskMention = useRecordStore(state => state.insertTaskMentionAtCursor);
  const showTags = useBoardStore(state => state.showTags);

  const hostAdapter = React.useMemo(() => ({
    surfaceId: 'board.checklist-row' as const,
    interactionMode: dependencySelection
      ? 'dependency-selection' as const
      : isRecordCaptureMode
        ? 'record-capture' as const
        : 'default' as const,
    dependencySelection,
    onDependencySelect: (taskId: string, side: 'start' | 'end', title: string) => {
      dependencyContext?.handleKanbanDependencySelect(taskId, side, title);
    },
    isRecordSelected: (taskId: string) => Boolean(links?.some(link => link.nodeId === taskId)),
    onRecordCapture: (taskId: string, title: string) => insertRecordTaskMention(taskId, title),
    showTags,
    meetingReservationValues,
  }), [dependencyContext, dependencySelection, insertRecordTaskMention, isRecordCaptureMode, meetingReservationValues, links, showTags]);

  return <TaskChecklistTree {...props} filterProjection={props.filterProjection} hostAdapter={hostAdapter} />;
};

export default KanbanChecklist;
