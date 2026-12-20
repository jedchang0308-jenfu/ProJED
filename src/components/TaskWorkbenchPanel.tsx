import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import {
  ChevronLeft,
  SlidersHorizontal,
} from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import useAuthStore from '../store/useAuthStore';
import { useWbsStore } from '../store/useWbsStore';
import { useMemberStore } from '../store/useMemberStore';
import { useTagStore } from '../store/useTagStore';
import useQuickCaptureStore from '../store/useQuickCaptureStore';
import useUndoStore from '../store/useUndoStore';
import {
  createBoardAssigneeFilterOptions,
  createTaskTagFilterOptions,
  createDefaultTaskFilters,
  countActiveTaskFilters,
  normalizeTaskFilters,
  projectTaskFilterResults,
  resolveScopedTaskFilterOptionStatus,
  type TaskFilterQuery,
} from '../features/taskFilters';
import {
  readTaskWorkbenchPanelPrefs,
  writeTaskWorkbenchPanelPrefs,
  clampTaskWorkbenchPanelWidth,
  clampTaskWorkbenchUnplacedRatio,
  MAX_TASK_WORKBENCH_WIDTH,
  MAX_TASK_WORKBENCH_UNPLACED_RATIO,
  MIN_TASK_WORKBENCH_WIDTH,
  MIN_TASK_WORKBENCH_UNPLACED_RATIO,
  type TaskWorkbenchPanelPrefs,
} from '../features/taskWorkbench/preferences';
import { initializeWorkbenchFilters, readWorkbenchFilters, saveWorkbenchSelection, saveWorkbenchBoardFilters, WORKBENCH_BOARD_FILTER_KEY } from '../features/taskWorkbench/filterPreferences';
import { getAccountScopedStorageKey } from '../utils/accountScopedStorage';
import { TaskPlacementPendingIndicator } from './Wbs/taskDrag/TaskPlacementPendingIndicator';
import { selectOwnedLegacyInboxItems } from '../features/taskWorkbench/legacyInboxMigration';
import {
  claimUnboundTaskWorkbenchUnplacedTasks,
  createNewUnplacedTaskNode,
  createUnplacedTaskNodeFromInboxItem,
  isTaskWorkbenchUnplacedTask,
  loadTaskWorkbenchUnplacedTasks,
  readUnboundTaskWorkbenchUnplacedTasks,
  TASK_WORKBENCH_UNPLACED_BOARD_ID,
} from '../features/taskWorkbench/placement';
import { isTaskWorkbenchSortableTask, listWorkbenchTasks } from '../features/taskWorkbench/source';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import type { BoardMember, TaskNode, TaskTag, WorkspaceMember } from '../types';
import { isTaskPrimaryActionTarget, prepareNewTaskNaming } from '../utils/taskInteractions';
import { useTaskInteractionBinding } from '../interactions/task/useTaskInteractionBinding';
import { formatTaskLocation } from '../utils/taskHierarchy';
import { isPrimaryPointerActivation } from '../interactions/pointerActivation';
import { markLeftPanelClosed, markLeftPanelOpened } from '../utils/leftPanelEscapeStack';
import {
  hydrateAccountLayoutPreferences,
  persistAccountLayoutPreferences,
} from '../services/accountPreferencesService';
import { usePanelPreview } from './panelPreviewContext';
import { CLOSE_PANEL_EVENT, OPEN_PANEL_EVENT, TOGGLE_PANEL_EVENT } from './taskWorkbenchPanelCommands';
import { TaskDateBadge } from './Wbs/TaskDateBadge';
import { TaskDescriptionIndicator } from './TaskDescriptionIndicator';
import { KanbanInsertionMarker } from './Wbs/KanbanInsertionMarker';
import { useTaskGestureSurface } from './Wbs/taskDrag/useTaskGestureSurface';
import TaskConditionFilterControls from './ui/TaskConditionFilterControls';
import { getTaskFilterTriggerClass, taskFilterFieldClass } from './ui/taskConditionFilterStyles';
import { getSharedInlinePanelWidthStyle } from '../features/layout/preferences';
import { createWorkbenchProjectionReader } from '../features/taskTracking/model';
import { isHttpBackend, memberService, tagService } from '../services/dataBackend';
import { filterReadIdentity, loadBoardFilterOptions } from '../features/taskFilters/optionSource';

type PanelPrefs = TaskWorkbenchPanelPrefs;

const persistTaskWorkbenchWidth = (width: number, accountId: string | null) => {
  const clampedWidth = clampTaskWorkbenchPanelWidth(width);
  const currentPrefs = readTaskWorkbenchPanelPrefs(accountId);
  writeTaskWorkbenchPanelPrefs({ ...currentPrefs, width: clampedWidth }, accountId);
  persistAccountLayoutPreferences(accountId, { taskWorkbenchWidth: clampedWidth });
};

const persistTaskWorkbenchUnplacedRatio = (ratio: number, accountId: string | null) => {
  const clampedRatio = clampTaskWorkbenchUnplacedRatio(ratio);
  const currentPrefs = readTaskWorkbenchPanelPrefs(accountId);
  writeTaskWorkbenchPanelPrefs({ ...currentPrefs, unplacedRatio: clampedRatio }, accountId);
  persistAccountLayoutPreferences(accountId, { taskWorkbenchUnplacedRatio: clampedRatio });
};

type BoardOption = {
  workspaceId: string;
  boardId: string;
  path: string;
};

const NO_WORKSPACE_MEMBER_REFRESH: readonly WorkspaceMember[] = [];
const NO_BOARD_MEMBER_REFRESH: readonly BoardMember[] = [];
const NO_TAG_REFRESH: readonly TaskTag[] = [];

const compareText = (left: string, right: string) => left.localeCompare(right, 'zh-Hant');

const sortTasks = (tasks: TaskNode[]) => [...tasks].sort((left, right) => {
  const orderCompare = (left.order ?? 0) - (right.order ?? 0);
  if (orderCompare !== 0) return orderCompare;
  return compareText(left.title || '', right.title || '');
});

const getTaskDueTime = (task: TaskNode) => {
  if (!task.endDate) return null;
  const timestamp = Date.parse(`${task.endDate}T00:00:00`);
  return Number.isFinite(timestamp) ? timestamp : null;
};

const sortTasksByDueDate = (tasks: TaskNode[]) => [...tasks].sort((left, right) => {
  const leftDue = getTaskDueTime(left);
  const rightDue = getTaskDueTime(right);
  if (leftDue !== null && rightDue !== null && leftDue !== rightDue) return leftDue - rightDue;
  if (leftDue !== null && rightDue === null) return -1;
  if (leftDue === null && rightDue !== null) return 1;
  const titleCompare = compareText(left.title || '', right.title || '');
  if (titleCompare !== 0) return titleCompare;
  return (left.order ?? 0) - (right.order ?? 0);
});

const getTaskHierarchyDepth = (task: TaskNode, nodesById: Record<string, TaskNode>) => {
  const rootParentIds = new Set(['root', task.boardId, TASK_WORKBENCH_UNPLACED_BOARD_ID]);
  const visited = new Set<string>([task.id]);
  let currentParentId = task.parentId || null;
  let depth = 0;

  while (currentParentId && !rootParentIds.has(currentParentId)) {
    if (visited.has(currentParentId)) break;
    visited.add(currentParentId);

    const parent = nodesById[currentParentId];
    if (!parent || parent.isArchived) break;

    depth += 1;
    currentParentId = parent.parentId || null;
  }

  return Math.min(depth, 6);
};

const WorkbenchUnclassifiedSection: React.FC<{
  tasks: TaskNode[];
  canCreateTask: boolean;
  canMoveTask: boolean;
  canManageTaskReference: boolean;
  onCreateTask: () => void;
  loadStatus: 'loading' | 'ready' | 'unavailable';
  onRetry: () => void;
  style?: React.CSSProperties;
}> = ({ tasks, canCreateTask, canMoveTask, canManageTaskReference, onCreateTask, loadStatus, onRetry, style }) => {
  const { setNodeRef, isOver } = useDroppable({
    id: 'task-workbench-unplaced-lane',
    disabled: !canMoveTask && !canManageTaskReference,
    data: {
      type: 'task-workbench-unplaced-lane',
      placement: 'unplaced',
    },
  });

  return (
    <section
      ref={setNodeRef}
      className={`min-h-0 shrink-0 overflow-y-auto overscroll-contain touch-pan-y touch-pinch-zoom bg-slate-100 px-3 pb-3 transition-colors ${isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''}`}
      style={style}
      data-task-workbench-unclassified-section="true"
      data-task-workbench-unplaced-lane="true"
      data-task-workbench-lane-drop-target="unplaced"
    >
      <div
        className="sticky top-0 z-20 mt-2 mb-px box-border flex h-8 w-full min-w-0 shrink-0 items-center gap-2 bg-slate-100"
        data-task-workbench-section-header="unplaced"
      >
        <div
          className="box-border mb-px flex h-8 min-w-0 w-[104px] shrink items-center gap-2 rounded-md border border-slate-600 bg-slate-700 px-3 text-white"
          data-task-workbench-section-label="unplaced"
        >
          <span className="min-w-0 truncate text-[13px] font-black leading-5 text-white">未歸位</span>
        </div>
        <button
          type="button"
          onClick={onCreateTask}
          disabled={!canCreateTask}
          className="inline-flex h-8 min-w-[80px] shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-yellow-400 bg-yellow-300 px-2.5 text-xs font-semibold text-black shadow-sm transition-colors hover:bg-yellow-400 disabled:cursor-not-allowed disabled:opacity-40"
          title="新增未歸位任務並開啟任務彈窗"
          aria-label="新增未歸位任務"
          data-task-workbench-unclassified-modal-add="true"
          data-mobile-pan-pass-through="true"
        >
          <span>+新增任務</span>
        </button>
        <span className="sr-only" data-task-workbench-unclassified-count="true">
          {tasks.length}
        </span>
      </div>

      <div className="space-y-px" data-task-workbench-unclassified-list="true">
        <WorkbenchUnplacedHierarchy
          tasks={tasks}
          canMoveTask={canMoveTask}
          canManageTaskReference={canManageTaskReference}
        />
        {isOver ? (
          <div
            className="pointer-events-none relative z-30 h-0"
            data-task-workbench-unplaced-insertion-preview="true"
            data-task-workbench-insertion-preview-layer="overlay"
          >
            <div className={`absolute inset-x-0 top-0 ${tasks.length > 0 ? '-translate-y-1/2' : ''}`}>
              <KanbanInsertionMarker compact className="py-0" />
            </div>
          </div>
        ) : null}
        {loadStatus === 'unavailable' ? (
          <div className="flex flex-wrap items-center gap-2 px-1 py-1 text-sm text-slate-600" role="status">
            <span>未歸位任務暫時無法同步。</span>
            <button type="button" onClick={onRetry} className="font-semibold text-primary underline">重新載入未歸位</button>
          </div>
        ) : tasks.length === 0 && loadStatus === 'loading' ? (
          <div className="px-1 py-1 text-sm text-slate-500" role="status"><span className="projet-wait">載入未歸位任務中…</span></div>
        ) : tasks.length === 0 ? (
          <div
            className={`px-1 py-1 text-sm font-semibold text-slate-500 ${isOver ? 'invisible' : ''}`}
            data-task-workbench-unplaced-empty-state="true"
          >
            目前沒有未歸位任務。
          </div>
        ) : null}
      </div>
    </section>
  );
};

type WorkbenchDragCardProps = {
  task: TaskNode;
  canMoveTask: boolean;
  canManageTaskReference: boolean;
  placement: 'unplaced' | 'placed';
  surface?: 'unplaced-lane' | 'all-tasks';
  hierarchyDepth?: number;
};

interface WorkbenchTaskRowProps extends WorkbenchDragCardProps {
  isDragging: boolean;
  canUseDragSurface: boolean;
  setNodeRef?: (element: HTMLElement | null) => void;
  dropRef?: (element: HTMLElement | null) => void;
  dropTargetActive?: boolean;
  draggableBindings?: Record<string, unknown>;
  gestureHandlers: ReturnType<typeof useTaskGestureSurface>['handlers'];
  touchGestureEnabled: boolean;
  isPlacementPending?: boolean;
}

const WorkbenchTaskRow: React.FC<WorkbenchTaskRowProps> = ({
  task,
  placement,
  surface = placement === 'unplaced' ? 'unplaced-lane' : 'all-tasks',
  hierarchyDepth = 0,
  isDragging,
  canUseDragSurface,
  setNodeRef,
  dropRef,
  dropTargetActive = false,
  draggableBindings = {},
  gestureHandlers,
  touchGestureEnabled,
  isPlacementPending = false,
}) => {
  const canonicalTaskId = task.canonicalTaskId || task.id;
  const isUnplacedLaneRow = placement === 'unplaced' && surface === 'unplaced-lane';
  const isAllTasksCard = surface === 'all-tasks';
  const depth = Math.max(0, Math.min(hierarchyDepth, 6));
  const interactionBinding = useTaskInteractionBinding({
    taskId: canonicalTaskId,
    title: task.title,
    trackingReferenceId: task.trackingReferenceId,
    surfaceId: placement === 'unplaced' ? 'task-workbench.unplaced-row' : 'task-workbench.placed-row',
    origin: 'task-workbench',
    nodeRole: placement === 'unplaced' ? 'unplaced' : (task.nodeType || 'task'),
  });
  const hierarchyTextClass = depth === 0
    ? 'font-semibold text-slate-800'
    : depth === 1
      ? 'font-medium text-slate-700'
      : 'font-medium text-slate-600';
  const dependencies = useWbsStore(s => s.dependencies);
  const nodes = useWbsStore(s => s.nodes);
  const getNodeLockStatus = useWbsStore(s => s.getNodeLockStatus);
  const lockStatus = getNodeLockStatus(canonicalTaskId, dependencies);
  const taskLocation = isUnplacedLaneRow
    ? (task.isTrackingReference ? '未歸位（追蹤副本）' : '未歸位')
    : formatTaskLocation(task, nodes);
  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void interactionBinding.openMenu({ x: event.clientX, y: event.clientY });
  };
  const renderWorkbenchTaskRow = ({
    className,
    style,
    children,
    unplacedLane,
  }: {
    className: string;
    style?: React.CSSProperties;
    children: React.ReactNode;
    unplacedLane: boolean;
  }) => (
    <div
      ref={(element) => {
        if (canUseDragSurface) setNodeRef?.(element);
        dropRef?.(element);
      }}
      {...draggableBindings}
      {...gestureHandlers}
      onClick={(event) => {
        if (isDragging || isTaskPrimaryActionTarget(event.target)) return;
        // Compatibility contract: selectAndOpenTaskDetails(task.id) is dispatched by the interaction kernel.
        void interactionBinding.dispatch('pointer.primary');
      }}
      onContextMenu={handleContextMenu}
      className={`${className} ${task.isTrackingReference ? 'border-l-2 border-dashed border-violet-300 bg-violet-50/20' : ''} ${dropTargetActive ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''}`}
      aria-label={task.isTrackingReference ? `追蹤副本：${task.title || '未命名任務'}` : task.title || '未命名任務'}
      style={style}
      data-task-workbench-task-card="true"
      data-task-canonical-id={canonicalTaskId}
      data-task-placement-id={task.trackingReferenceId || undefined}
      data-task-placement-hover-surface="true"
      data-task-workbench-tracking-reference={task.isTrackingReference ? 'true' : undefined}
      data-task-workbench-drag-surface={canUseDragSurface ? 'task-row-root' : undefined}
      data-task-drag-surface={canUseDragSurface ? 'true' : undefined}
      data-task-drag-surface-kind={canUseDragSurface ? 'workbench-unplaced-row' : undefined}
      data-task-workbench-unplaced-task-card={unplacedLane ? 'true' : undefined}
      data-task-workbench-all-task-card={isAllTasksCard ? 'true' : undefined}
      data-task-workbench-placed-task-card={placement === 'placed' ? 'true' : undefined}
      data-task-workbench-readonly-task-card={placement === 'placed' ? 'true' : undefined}
      data-task-workbench-unclassified-item={unplacedLane ? 'true' : undefined}
      data-task-workbench-task-placement={placement}
      data-task-workbench-unplaced-compact-row={unplacedLane ? 'true' : undefined}
      data-task-workbench-hierarchy-row="true"
      data-task-workbench-hierarchy-depth={depth}
      data-task-surface-source={unplacedLane ? 'true' : undefined}
      data-task-description-hover-trigger="true"
      data-desktop-task-hover-preview={!isDragging ? 'true' : undefined}
      data-touch-tap-guard="true"
      data-task-touch-gesture-surface={touchGestureEnabled ? 'true' : undefined}
      data-task-id={canonicalTaskId}
      data-mobile-drop-target={canonicalTaskId}
      data-task-drop-surface-kind={canUseDragSurface ? 'workbench-unplaced-row' : undefined}
      data-task-placement-pending={isPlacementPending ? 'true' : undefined}
    >
      {task.isTrackingReference ? <span className="sr-only">追蹤副本</span> : null}
      {children}
    </div>
  );
  const renderWorkbenchTaskContent = ({
    titleClassName,
  }: {
    titleClassName: string;
  }) => (
    <div className={`flex min-w-0 flex-1 items-center ${isUnplacedLaneRow ? 'gap-1' : 'gap-3'}`} data-task-workbench-task-content="true">
      <div
        className={titleClassName}
        data-task-workbench-task-title="true"
        data-task-workbench-task-location={taskLocation}
      >
        {task.title || '未命名任務'}
      </div>
      <TaskDescriptionIndicator description={task.description} />
      <TaskDateBadge
        startDate={task.startDate}
        endDate={task.endDate}
        status={task.status}
        showStartDate={false}
        startLocked={lockStatus.startLocked}
        endLocked={lockStatus.endLocked}
        durationLocked={Boolean(task.isDurationLocked)}
        surface="workbench"
      />
      {isPlacementPending ? (
        <TaskPlacementPendingIndicator />
      ) : null}
    </div>
  );

  if (isUnplacedLaneRow) {
    return renderWorkbenchTaskRow({
      unplacedLane: true,
      className: `kanban-checklist-item task-workbench-unplaced-hierarchy-row group flex min-h-5 cursor-pointer items-center pr-1 py-0 transition-colors ${
          isDragging ? 'bg-primary/5 opacity-40' : 'hover:bg-white'
        }`,
      style: { '--kanban-checklist-depth': depth } as React.CSSProperties,
      children: renderWorkbenchTaskContent({
        titleClassName: `min-w-0 flex-1 truncate text-xs leading-tight ${hierarchyTextClass}`,
      }),
    });
  }

  return renderWorkbenchTaskRow({
    unplacedLane: false,
    className: `group flex min-h-[23px] cursor-pointer items-center px-1.5 py-0 transition-colors ${
        isDragging ? 'bg-primary/5 opacity-40' : 'hover:bg-white'
    }`,
    children: renderWorkbenchTaskContent({
      titleClassName: `min-w-0 flex-1 truncate text-sm leading-5 ${hierarchyTextClass}`,
    }),
  });
};

const WorkbenchUnplacedDragCard: React.FC<WorkbenchDragCardProps> = ({
  task,
  canMoveTask,
  canManageTaskReference,
  surface = 'unplaced-lane',
  hierarchyDepth = 0,
}) => {
  const canonicalTaskId = task.canonicalTaskId || task.id;
  const canDragTask = task.isTrackingReference ? canManageTaskReference : canMoveTask;
  const taskGesture = useTaskGestureSurface({
    task: {
      ...task,
      id: canonicalTaskId,
      placementId: task.trackingReferenceId,
      placementKind: task.isTrackingReference ? 'tracking_reference' : 'primary',
    },
    sourceKind: 'workbench-unplaced-row',
    mobileActionEnabled: true,
    onOpenMenu: point => { void interactionBinding.openMenu(point); },
  });
  const interactionBinding = useTaskInteractionBinding({
    taskId: canonicalTaskId,
    title: task.title,
    trackingReferenceId: task.trackingReferenceId,
    surfaceId: 'task-workbench.unplaced-row',
    origin: 'task-workbench',
    nodeRole: 'unplaced',
  });
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `task-workbench-${surface}-${task.trackingReferenceId || task.id}`,
    disabled: !canDragTask || taskGesture.mobileActionMode || taskGesture.isPlacementPending,
    data: {
      type: 'wbs-card',
      source: 'task-workbench',
      placement: 'unplaced',
      nodeId: canonicalTaskId,
      placementId: task.trackingReferenceId,
      trackingReference: task.trackingReferenceId ? { id: task.trackingReferenceId, staged: true } : undefined,
      sourceWorkspaceId: task.workspaceId,
      sourceBoardId: task.boardId,
      title: task.title,
    },
  });
  const canUseDragSurface = canDragTask && !taskGesture.mobileActionMode && !taskGesture.isPlacementPending;

  return (
    <WorkbenchTaskRow
      task={task}
      canMoveTask={canMoveTask}
      canManageTaskReference={canManageTaskReference}
      placement="unplaced"
      surface={surface}
      hierarchyDepth={hierarchyDepth}
      isDragging={isDragging}
      canUseDragSurface={canUseDragSurface}
      setNodeRef={setNodeRef}
      draggableBindings={canUseDragSurface ? { ...attributes, ...listeners } : {}}
      gestureHandlers={taskGesture.handlers}
      touchGestureEnabled={taskGesture.touchGestureEnabled}
      isPlacementPending={taskGesture.isPlacementPending}
    />
  );
};

const WorkbenchPlacedReadOnlyCard: React.FC<WorkbenchDragCardProps> = ({
  task,
  canMoveTask,
  canManageTaskReference,
  surface = 'all-tasks',
  hierarchyDepth = 0,
}) => {
  const binding = useTaskInteractionBinding({
    taskId: task.canonicalTaskId || task.id,
    title: task.title,
    trackingReferenceId: task.trackingReferenceId,
    surfaceId: 'task-workbench.placed-row',
    origin: 'task-workbench',
    nodeRole: task.nodeType || 'task',
  });
  const taskGesture = useTaskGestureSurface({
    task,
    onOpenMenu: point => { void binding.openMenu(point); },
    sourceKind: null,
    mobileActionEnabled: false,
  });
  const { setNodeRef: setDropNodeRef, isOver: isDropTargetActive } = useDroppable({
    id: `task-workbench-placed-task-${task.id}`,
    data: {
      type: 'task-workbench-placed-task',
      nodeId: task.id,
      boardId: task.boardId,
      workspaceId: task.workspaceId,
      parentId: task.parentId || null,
    },
  });

  return (
    <WorkbenchTaskRow
      task={task}
      canMoveTask={canMoveTask}
      canManageTaskReference={canManageTaskReference}
      placement="placed"
      surface={surface}
      hierarchyDepth={hierarchyDepth}
      isDragging={false}
      canUseDragSurface={false}
      dropRef={setDropNodeRef}
      dropTargetActive={isDropTargetActive}
      gestureHandlers={taskGesture.handlers}
      touchGestureEnabled={taskGesture.touchGestureEnabled}
    />
  );
};

const WorkbenchDragCard: React.FC<WorkbenchDragCardProps> = (props) => (
  props.placement === 'placed'
    ? <WorkbenchPlacedReadOnlyCard {...props} />
    : <WorkbenchUnplacedDragCard {...props} />
);

type WorkbenchUnplacedHierarchyProps = {
  tasks: TaskNode[];
  canMoveTask: boolean;
  canManageTaskReference: boolean;
};

type WorkbenchUnplacedHierarchyProjection = {
  roots: TaskNode[];
  childrenByParentId: Map<string, TaskNode[]>;
};

const projectWorkbenchUnplacedHierarchy = (tasks: TaskNode[]): WorkbenchUnplacedHierarchyProjection => {
  const orderedTasks = sortTasks(tasks);
  const taskById = new Map(orderedTasks.map(task => [task.id, task]));
  const childrenByParentId = new Map<string, TaskNode[]>();
  const roots: TaskNode[] = [];

  orderedTasks.forEach((task) => {
    const parentId = task.parentId || null;
    if (!parentId || parentId === task.id || !taskById.has(parentId)) {
      roots.push(task);
      return;
    }
    childrenByParentId.set(parentId, [
      ...(childrenByParentId.get(parentId) || []),
      task,
    ]);
  });

  const reached = new Set<string>();
  const markReached = (taskId: string, path: Set<string>) => {
    if (path.has(taskId)) return;
    reached.add(taskId);
    const nextPath = new Set(path).add(taskId);
    (childrenByParentId.get(taskId) || []).forEach(child => markReached(child.id, nextPath));
  };
  roots.forEach(root => markReached(root.id, new Set()));
  orderedTasks.forEach((task) => {
    if (reached.has(task.id)) return;
    roots.push(task);
    markReached(task.id, new Set());
  });

  return { roots, childrenByParentId };
};

const WorkbenchUnplacedHierarchyBranch: React.FC<{
  task: TaskNode;
  canMoveTask: boolean;
  canManageTaskReference: boolean;
  childrenByParentId: Map<string, TaskNode[]>;
  depth: number;
  ancestorIds: Set<string>;
}> = ({ task, canMoveTask, canManageTaskReference, childrenByParentId, depth, ancestorIds }) => {
  if (ancestorIds.has(task.id)) return null;
  const children = childrenByParentId.get(task.id) || [];
  const hasDescendants = children.length > 0;
  const nextAncestorIds = new Set(ancestorIds).add(task.id);

  return (
    <div
      className="relative"
      data-task-surface-scope="true"
      data-desktop-task-hover-scope="true"
      data-task-hover-scope-kind="workbench-unplaced"
      data-task-hover-scope-source-id={task.id}
      data-task-hover-has-descendants={hasDescendants ? 'true' : undefined}
      data-task-workbench-unplaced-hierarchy-branch="true"
    >
      <WorkbenchDragCard
        task={task}
        canMoveTask={canMoveTask}
        canManageTaskReference={canManageTaskReference}
        placement="unplaced"
        hierarchyDepth={depth}
      />
      {hasDescendants ? (
        <div
          className={depth === 0 ? 'task-workbench-unplaced-subtree-rail' : undefined}
          data-task-surface-subtree="true"
          data-task-workbench-unplaced-subtree="true"
        >
          {children.map(child => (
            <WorkbenchUnplacedHierarchyBranch
              key={child.id}
              task={child}
              canMoveTask={canMoveTask}
              canManageTaskReference={canManageTaskReference}
              childrenByParentId={childrenByParentId}
              depth={Math.min(depth + 1, 6)}
              ancestorIds={nextAncestorIds}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
};

const WorkbenchUnplacedHierarchy: React.FC<WorkbenchUnplacedHierarchyProps> = ({
  tasks,
  canMoveTask,
  canManageTaskReference,
}) => {
  const projection = React.useMemo(() => projectWorkbenchUnplacedHierarchy(tasks), [tasks]);

  return (
    <div data-task-workbench-unplaced-hierarchy="true">
      {projection.roots.map(root => (
        <WorkbenchUnplacedHierarchyBranch
          key={root.id}
          task={root}
          canMoveTask={canMoveTask}
          canManageTaskReference={canManageTaskReference}
          childrenByParentId={projection.childrenByParentId}
          depth={0}
          ancestorIds={new Set()}
        />
      ))}
    </div>
  );
};

const WorkbenchFilterControls: React.FC<{
  assigneeOptions: Array<{ id: string; label: string }>;
  boardOptions: BoardOption[];
  filters: TaskFilterQuery;
  selectedBoardId: string | null;
  showContainersInAllTasks: boolean;
  tags: Array<{ id: string; name: string }>;
  onSelectedBoardChange: (boardId: string | null) => void;
  onShowContainersInAllTasksChange: (show: boolean) => void;
  updateFilters: (filters: TaskFilterQuery) => void;
  onRetry: () => void;
  disabled?: boolean;
  warning?: string | null;
  peopleOptionsStatus?: 'ready' | 'loading' | 'error';
  tagOptionsStatus?: 'ready' | 'loading' | 'error';
}> = ({
  assigneeOptions,
  boardOptions,
  filters,
  selectedBoardId,
  showContainersInAllTasks,
  tags,
  onSelectedBoardChange,
  onShowContainersInAllTasksChange,
  updateFilters,
  onRetry,
  disabled = false,
  warning = null,
  peopleOptionsStatus = 'ready',
  tagOptionsStatus = 'ready',
}) => {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 shadow-xl" data-task-workbench-filter-panel="true">
      <section className="space-y-1.5">
        <label className="block text-[11px] font-bold text-slate-400">看板</label>
        <select
          disabled={disabled}
          value={selectedBoardId || ''}
          onChange={event => onSelectedBoardChange(event.target.value || null)}
          className={`${taskFilterFieldClass} w-full`}
          data-task-workbench-board-select="true"
        >
          {selectedBoardId && !boardOptions.some(option => option.boardId === selectedBoardId) ? (
            <option value={selectedBoardId}>等待看板清單</option>
          ) : null}
          {boardOptions.map(option => (
            <option key={option.boardId} value={option.boardId}>{option.path}</option>
          ))}
        </select>
      </section>

      <section className="space-y-2">
        <label className="text-[11px] font-bold uppercase tracking-wide text-slate-400">顯示</label>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
          <span>列表 / 群組</span>
          <input
            type="checkbox"
            checked={showContainersInAllTasks}
            onChange={event => onShowContainersInAllTasksChange(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
            data-task-workbench-show-containers-toggle="true"
          />
        </label>
      </section>

      <TaskConditionFilterControls
        variant="matrix-v6"
        assigneeOptions={assigneeOptions}
        value={filters}
        tags={tags}
        onChange={updateFilters}
        disabled={disabled}
        peopleOptionsStatus={peopleOptionsStatus}
        tagOptionsStatus={tagOptionsStatus}
      />
      {warning ? <p className="text-xs text-amber-700" role="alert">{warning} <button type="button" onClick={onRetry} className="underline">重試</button></p> : null}
    </div>
  );
};

const TaskWorkbenchPanel: React.FC<{
  canMoveTask?: boolean;
  canManageTaskReference?: boolean;
  onClosed?: () => void;
}> = ({ canMoveTask = false, canManageTaskReference = false, onClosed }) => {
  const filterIdentity = useAuthStore(state => filterReadIdentity(state.user));
  const accountId = useAuthStore(state => state.user?.uid ?? null);
  const { canCreateTask } = useBoardPermissions();
  const { previewedPanel } = usePanelPreview();
  const [panelPrefs, setPanelPrefs] = React.useState<PanelPrefs>(() => readTaskWorkbenchPanelPrefs(accountId));
  const wasPanelOpenRef = React.useRef(panelPrefs.open);
  const [maxPanelWidth, setMaxPanelWidth] = React.useState(() => clampTaskWorkbenchPanelWidth(MAX_TASK_WORKBENCH_WIDTH));
  const [previewWidth, setPreviewWidth] = React.useState<number | null>(null);
  const panelWidth = Math.min(previewWidth ?? panelPrefs.width, maxPanelWidth);
  const [unplacedRatio, setUnplacedRatio] = React.useState(() => readTaskWorkbenchPanelPrefs(accountId).unplacedRatio);
  const [isResizingLanes, setIsResizingLanes] = React.useState(false);
  const unplacedRatioRef = React.useRef(unplacedRatio);
  const resizeCleanupRef = React.useRef<(() => void) | null>(null);
  const laneResizeCleanupRef = React.useRef<(() => void) | null>(null);
  const laneStackRef = React.useRef<HTMLDivElement>(null);
  const [selectedBoardId, setSelectedBoardId] = React.useState<string | null>(null);
  const [rememberedBoardId, setRememberedBoardId] = React.useState<string | null>(null);
  const [filtersByBoardId, setFiltersByBoardId] = React.useState<Record<string, TaskFilterQuery>>({});
  const selectedBoardIdRef = React.useRef(selectedBoardId);
  const filtersByBoardIdRef = React.useRef(filtersByBoardId);
  const [filtersLocked, setFiltersLocked] = React.useState(true);
  const [filterWarning, setFilterWarning] = React.useState<string | null>(null);
  const pendingFilters = React.useRef(new Map<string, TaskFilterQuery>());
  const pendingSelection = React.useRef<string | null | undefined>(undefined);
  const workspaceLoadAccountId = useBoardStore(state => state.workspaceLoadAccountId);
  const workspaceLoadStatus = useBoardStore(state => state.workspaceLoadStatus);
  const [preferencesAccountId, setPreferencesAccountId] = React.useState<string | null>(null);
  const boardsReady = preferencesAccountId === accountId && workspaceLoadAccountId === accountId && workspaceLoadStatus === 'ready';
  const accountIsCurrent = React.useCallback(() => Boolean(accountId && useAuthStore.getState().user?.uid === accountId), [accountId]);
  const loadFilterPreferences = React.useCallback(async () => {
    if (!accountId) return;
    const prefs = await initializeWorkbenchFilters(accountId);
    if (useAuthStore.getState().user?.uid !== accountId) return;
    setPreferencesAccountId(accountId);
    setRememberedBoardId(prefs.selectedBoardId);
    setSelectedBoardId(prefs.selectedBoardId);
    selectedBoardIdRef.current = prefs.selectedBoardId;
    filtersByBoardIdRef.current = prefs.filtersByBoardId;
    setFiltersByBoardId(prefs.filtersByBoardId);
    setFiltersLocked(Boolean(prefs.locked));
    setFilterWarning(prefs.warning ?? null);
  }, [accountId]);
  const [workbenchSourceStatus, setWorkbenchSourceStatus] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [unplacedLoad, setUnplacedLoad] = React.useState<{
    identity: string | null;
    status: 'loading' | 'ready' | 'unavailable';
  }>({ identity: filterIdentity, status: 'loading' });
  const [unplacedRetry, retryUnplaced] = React.useReducer((value: number) => value + 1, 0);
  const [unboundTaskCount, setUnboundTaskCount] = React.useState(() => readUnboundTaskWorkbenchUnplacedTasks().length);
  const [unboundClaimStatus, setUnboundClaimStatus] = React.useState<'idle' | 'claiming' | 'error'>('idle');
  const [workbenchLoadedBoardIds, setWorkbenchLoadedBoardIds] = React.useState<string[]>([]);
  const [filterOptionSource, setFilterOptionSource] = React.useState<{
    identity?: string | null;
    status: 'loading' | 'ready' | 'error';
    workspaceId: string | null;
    boardId: string | null;
    workspaceMembers: WorkspaceMember[];
    boardMembers: BoardMember[];
    tags: TaskTag[];
  }>({ status: 'loading', workspaceId: null, boardId: null, workspaceMembers: [], boardMembers: [], tags: [] });
  const filterToggleRef = React.useRef<HTMLButtonElement>(null);
  const filterPopoverRef = React.useRef<HTMLDivElement>(null);
  const workspaces = useBoardStore(state => state.workspaces);
  const activeBoardId = useBoardStore(state => state.activeBoardId);
  const activeWorkspaceId = useBoardStore(state => state.activeWorkspaceId);
  const nodes = useWbsStore(state => state.nodes);
  const trackingReferences = useWbsStore(state => state.trackingReferences);
  const stagedTrackingReferences = useWbsStore(state => state.stagedTrackingReferences);
  const setNodes = useWbsStore(state => state.setNodes);
  const hydrateUnplacedTasks = useWbsStore(state => state.hydrateUnplacedTasks);
  const addNode = useWbsStore(state => state.addNode);
  const activeWorkspaceMembers = useMemberStore(state => state.workspaceMembers);
  const activeBoardMembers = useMemberStore(state => state.boardMembers);
  const activeMembersLoadedWorkspaceId = useMemberStore(state => state.loadedWorkspaceId);
  const activeMembersLoadedBoardId = useMemberStore(state => state.loadedBoardId);
  const memberError = useMemberStore(state => state.error);
  const tagError = useTagStore(state => state.error);
  const activeTags = useTagStore(state => state.tags);
  const activeTagsLoadedWorkspaceId = useTagStore(state => state.loadedWorkspaceId);
  const inboxItems = useQuickCaptureStore(state => state.items);
  const markInboxPromoted = useQuickCaptureStore(state => state.markPromoted);

  const patchPanelPrefs = React.useCallback((updates: Partial<PanelPrefs>) => {
    setPanelPrefs(current => {
      const next = { ...current, ...updates };
      writeTaskWorkbenchPanelPrefs(next, accountId);
      return next;
    });
  }, [accountId]);

  const closePanel = React.useCallback(() => {
    patchPanelPrefs({ open: false, filtersOpen: false });
  }, [patchPanelPrefs]);

  React.useEffect(() => {
    const nextPanelPrefs = readTaskWorkbenchPanelPrefs(accountId);
    setPanelPrefs(nextPanelPrefs);
    unplacedRatioRef.current = nextPanelPrefs.unplacedRatio;
    setUnplacedRatio(nextPanelPrefs.unplacedRatio);
    setFiltersLocked(true);
    setFiltersByBoardId({});
    setRememberedBoardId(null);
    pendingFilters.current.clear();
    pendingSelection.current = undefined;
    void loadFilterPreferences();
    setUnboundTaskCount(readUnboundTaskWorkbenchUnplacedTasks().length);
    setUnboundClaimStatus('idle');

    let cancelled = false;
    void hydrateAccountLayoutPreferences(accountId).then(preferences => {
      if (cancelled) return;
      const hasHydratedWidth = typeof preferences.taskWorkbenchWidth === 'number';
      const hasHydratedRatio = typeof preferences.taskWorkbenchUnplacedRatio === 'number';
      if (!hasHydratedWidth && !hasHydratedRatio) return;
      const currentPrefs = readTaskWorkbenchPanelPrefs(accountId);
      const hydratedWidth = hasHydratedWidth
        ? clampTaskWorkbenchPanelWidth(preferences.taskWorkbenchWidth!)
        : currentPrefs.width;
      const hydratedRatio = hasHydratedRatio
        ? clampTaskWorkbenchUnplacedRatio(preferences.taskWorkbenchUnplacedRatio!)
        : currentPrefs.unplacedRatio;
      const hydratedPrefs = {
        ...currentPrefs,
        width: hydratedWidth,
        unplacedRatio: hydratedRatio,
      };
      unplacedRatioRef.current = hydratedRatio;
      setUnplacedRatio(hydratedRatio);
      setPanelPrefs(current => ({
        ...current,
        width: hydratedWidth,
        unplacedRatio: hydratedRatio,
      }));
      writeTaskWorkbenchPanelPrefs(hydratedPrefs, accountId);
    });

    return () => {
      cancelled = true;
    };
  }, [accountId, loadFilterPreferences]);

  React.useEffect(() => {
    selectedBoardIdRef.current = selectedBoardId;
  }, [selectedBoardId]);

  React.useEffect(() => {
    filtersByBoardIdRef.current = filtersByBoardId;
  }, [filtersByBoardId]);

  React.useEffect(() => {
    if (wasPanelOpenRef.current && !panelPrefs.open) onClosed?.();
    wasPanelOpenRef.current = panelPrefs.open;
  }, [onClosed, panelPrefs.open]);

  React.useEffect(() => {
    unplacedRatioRef.current = unplacedRatio;
  }, [unplacedRatio]);

  React.useEffect(() => {
    // Rotation changes the available space, not the user's saved width.
    const handleViewportResize = () => setMaxPanelWidth(clampTaskWorkbenchPanelWidth(MAX_TASK_WORKBENCH_WIDTH));
    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, []);

  React.useEffect(() => () => resizeCleanupRef.current?.(), [accountId, panelPrefs.open]);

  React.useEffect(() => () => {
    laneResizeCleanupRef.current?.();
  }, []);

  React.useLayoutEffect(() => {
    const syncPanelCommand = () => {
      setPanelPrefs(readTaskWorkbenchPanelPrefs(accountId));
    };

    window.addEventListener(OPEN_PANEL_EVENT, syncPanelCommand);
    window.addEventListener(TOGGLE_PANEL_EVENT, syncPanelCommand);
    window.addEventListener(CLOSE_PANEL_EVENT, syncPanelCommand);
    return () => {
      window.removeEventListener(OPEN_PANEL_EVENT, syncPanelCommand);
      window.removeEventListener(TOGGLE_PANEL_EVENT, syncPanelCommand);
      window.removeEventListener(CLOSE_PANEL_EVENT, syncPanelCommand);
    };
  }, [accountId]);

  React.useEffect(() => {
    if (!panelPrefs.filtersOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (filterPopoverRef.current?.contains(target) || filterToggleRef.current?.contains(target)) return;
      patchPanelPrefs({ filtersOpen: false });
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      patchPanelPrefs({ filtersOpen: false });
      window.requestAnimationFrame(() => filterToggleRef.current?.focus());
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [panelPrefs.filtersOpen, patchPanelPrefs]);

  const boardOptions = React.useMemo<BoardOption[]>(() => workspaces.flatMap(workspace =>
    workspace.boards.map(board => ({
      workspaceId: workspace.id,
      boardId: board.id,
      path: `${workspace.title} / ${board.title}`,
    })),
  ), [workspaces]);
  const boardScopeIds = React.useMemo(() => boardOptions.map(option => option.boardId), [boardOptions]);

  React.useEffect(() => {
    if (boardOptions.length === 0) return;

    let cancelled = false;
    setWorkbenchSourceStatus('loading');
    setWorkbenchLoadedBoardIds([]);
    void listWorkbenchTasks(boardOptions).then(workbenchSource => {
      if (cancelled || filterReadIdentity(useAuthStore.getState().user) !== filterIdentity) return;
      setNodes(workbenchSource.tasks, {
        scopeBoardIds: workbenchSource.loadedBoardIds,
        preserveOutOfScope: workbenchSource.failedBoardIds.length > 0,
      });
      setWorkbenchLoadedBoardIds(workbenchSource.loadedBoardIds);
      setWorkbenchSourceStatus(workbenchSource.failedBoardIds.length > 0 ? 'error' : 'ready');
    });

    return () => {
      cancelled = true;
    };
  }, [boardOptions, boardScopeIds, filterIdentity, setNodes]);

  React.useEffect(() => {
    if (filtersLocked || !boardsReady) return;
    const nextBoardId = boardOptions.some(option => option.boardId === rememberedBoardId)
      ? rememberedBoardId
      : boardOptions.find(option => option.boardId === activeBoardId)?.boardId ?? boardOptions[0]?.boardId ?? null;
    selectedBoardIdRef.current = nextBoardId;
    setSelectedBoardId(nextBoardId);
  }, [activeBoardId, boardOptions, boardsReady, filtersLocked, rememberedBoardId]);

  React.useEffect(() => {
    if (!accountId) return;
    const prefix = `${getAccountScopedStorageKey(WORKBENCH_BOARD_FILTER_KEY, accountId)}:board:`;
    const refresh = (event: StorageEvent) => {
      if (!event.key?.startsWith(prefix) || !accountIsCurrent()) return;
      const prefs = readWorkbenchFilters(accountId);
      if (prefs.locked) { setFiltersLocked(true); setFilterWarning(prefs.warning ?? null); return; }
      const next = { ...prefs.filtersByBoardId, ...Object.fromEntries(pendingFilters.current) };
      filtersByBoardIdRef.current = next;
      setFiltersByBoardId(next);
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [accountId, accountIsCurrent]);

  const retrySave = () => {
    if (!accountId || !accountIsCurrent()) return;
    for (const [boardId, filters] of pendingFilters.current) {
      if (saveWorkbenchBoardFilters(accountId, boardId, filters)) pendingFilters.current.delete(boardId);
    }
    if (pendingSelection.current !== undefined && saveWorkbenchSelection(accountId, pendingSelection.current)) pendingSelection.current = undefined;
    setFilterWarning(pendingFilters.current.size || pendingSelection.current !== undefined ? '此變更尚未儲存' : null);
  };

  const selectedFilters = React.useMemo(
    () => selectedBoardId ? (filtersByBoardId[selectedBoardId] || createDefaultTaskFilters()) : createDefaultTaskFilters(),
    [filtersByBoardId, selectedBoardId],
  );

  const handleSelectedBoardChange = React.useCallback((boardId: string | null) => {
    if (filtersLocked || !boardsReady || !accountId || useAuthStore.getState().user?.uid !== accountId) return;
    setRememberedBoardId(boardId);
    selectedBoardIdRef.current = boardId;
    setSelectedBoardId(boardId);
    pendingSelection.current = saveWorkbenchSelection(accountId, boardId) ? undefined : boardId;
    setFilterWarning(pendingSelection.current !== undefined || pendingFilters.current.size ? '此變更尚未儲存' : null);
  }, [accountId, boardsReady, filtersLocked]);

  const applyFilterSnapshot = React.useCallback((boardId: string, snapshot: TaskFilterQuery) => {
    if (!accountId || useAuthStore.getState().user?.uid !== accountId) return;
    const restored = { ...filtersByBoardIdRef.current, [boardId]: snapshot };
    filtersByBoardIdRef.current = restored;
    setFiltersByBoardId(restored);
    if (saveWorkbenchBoardFilters(accountId, boardId, snapshot)) pendingFilters.current.delete(boardId);
    else pendingFilters.current.set(boardId, snapshot);
    setFilterWarning(pendingFilters.current.size || pendingSelection.current !== undefined ? '此變更尚未儲存' : null);
  }, [accountId]);

  const updateSelectedFilters = React.useCallback((nextFilters: TaskFilterQuery) => {
    if (!selectedBoardId || filtersLocked || !boardsReady) return;
    if (rememberedBoardId !== selectedBoardId) handleSelectedBoardChange(selectedBoardId);
    const currentFilters = filtersByBoardIdRef.current[selectedBoardId] || createDefaultTaskFilters();
    const normalizedNext = normalizeTaskFilters(nextFilters);
    if (JSON.stringify(currentFilters) === JSON.stringify(normalizedNext)) return;
    applyFilterSnapshot(selectedBoardId, normalizedNext);
    useUndoStore.getState().pushUndo({
      label: '修改所有任務篩選',
      scope: 'filter',
      entityIds: [selectedBoardId],
      undo: () => applyFilterSnapshot(selectedBoardId, currentFilters),
      redo: () => applyFilterSnapshot(selectedBoardId, normalizedNext),
    });
  }, [applyFilterSnapshot, boardsReady, filtersLocked, handleSelectedBoardChange, rememberedBoardId, selectedBoardId]);

  const selectedBoardActiveFilterCount = React.useMemo(() => countActiveTaskFilters(selectedFilters), [selectedFilters]);
  const selectedBoardOption = React.useMemo(
    () => boardOptions.find(option => option.boardId === selectedBoardId) || null,
    [boardOptions, selectedBoardId],
  );
  const scopedWorkspaceMemberRefresh = selectedBoardOption
    && activeMembersLoadedWorkspaceId === selectedBoardOption.workspaceId
    && activeMembersLoadedBoardId === selectedBoardOption.boardId
    ? activeWorkspaceMembers
    : NO_WORKSPACE_MEMBER_REFRESH;
  const scopedBoardMemberRefresh = selectedBoardOption
    && activeMembersLoadedWorkspaceId === selectedBoardOption.workspaceId
    && activeMembersLoadedBoardId === selectedBoardOption.boardId
    ? activeBoardMembers
    : NO_BOARD_MEMBER_REFRESH;
  const scopedTagRefresh = selectedBoardOption
    && activeTagsLoadedWorkspaceId === selectedBoardOption.workspaceId
    ? activeTags
    : NO_TAG_REFRESH;
  React.useEffect(() => {
    if (!selectedBoardOption) {
      setFilterOptionSource({ status: 'loading', workspaceId: null, boardId: null, workspaceMembers: [], boardMembers: [], tags: [] });
      return;
    }
    const { workspaceId, boardId } = selectedBoardOption;
    let cancelled = false;
    setFilterOptionSource({ status: 'loading', identity: filterIdentity, workspaceId, boardId, workspaceMembers: [], boardMembers: [], tags: [] });
    // The active HTTP board already loads these exact lists. Keep workspace
    // members out of board filters, even for an administrator.
    if (isHttpBackend && workspaceId === activeWorkspaceId && boardId === activeBoardId) {
      if (memberError || tagError) {
        setFilterOptionSource({ status: 'error', identity: filterIdentity, workspaceId, boardId, workspaceMembers: [], boardMembers: [], tags: [] });
      } else if (scopedBoardMemberRefresh !== NO_BOARD_MEMBER_REFRESH && scopedTagRefresh !== NO_TAG_REFRESH) {
        setFilterOptionSource({ status: 'ready', identity: filterIdentity, workspaceId, boardId,
          workspaceMembers: [], boardMembers: [...scopedBoardMemberRefresh], tags: [...scopedTagRefresh] });
      }
      return;
    }
    void loadBoardFilterOptions(workspaceId, boardId, {
      listBoardMembers: memberService.listBoardMembers,
      listTags: tagService.listByWorkspace,
      ...(!isHttpBackend && { listWorkspaceMembers: memberService.listWorkspaceMembers }),
    }).then(options => {
      if (cancelled || filterReadIdentity(useAuthStore.getState().user) !== filterIdentity) return;
      setFilterOptionSource({ status: 'ready', identity: filterIdentity, workspaceId, boardId, ...options });
    }).catch(error => {
      console.error('[TaskWorkbenchPanel] filter option source load failed:', error);
      if (cancelled || filterReadIdentity(useAuthStore.getState().user) !== filterIdentity) return;
      setFilterOptionSource({ status: 'error', identity: filterIdentity, workspaceId, boardId, workspaceMembers: [], boardMembers: [], tags: [] });
    });
    return () => {
      cancelled = true;
    };
  }, [filterIdentity, scopedBoardMemberRefresh, scopedTagRefresh, scopedWorkspaceMemberRefresh, selectedBoardOption,
    activeWorkspaceId, activeBoardId, memberError, tagError]);
  const fallbackWorkspaceId = selectedBoardOption?.workspaceId || activeWorkspaceId || boardOptions[0]?.workspaceId || '';
  const scopedFilterOptions = filterOptionSource.identity === filterIdentity
    && filterOptionSource.workspaceId === selectedBoardOption?.workspaceId
    && filterOptionSource.boardId === selectedBoardId
    ? filterOptionSource : { status: 'loading' as const, workspaceId: null, boardId: null, workspaceMembers: [], boardMembers: [], tags: [] };

  const assigneeOptions = React.useMemo(
    () => createBoardAssigneeFilterOptions(selectedBoardId, scopedFilterOptions.boardMembers, nodes, scopedFilterOptions.workspaceMembers, selectedFilters.people.ids),
    [scopedFilterOptions.boardMembers, scopedFilterOptions.workspaceMembers, nodes, selectedBoardId, selectedFilters.people.ids],
  );
  const selectedTagOptions = React.useMemo(
    () => createTaskTagFilterOptions(selectedBoardId, scopedFilterOptions.tags, nodes, selectedFilters.tags.ids),
    [scopedFilterOptions.tags, nodes, selectedBoardId, selectedFilters.tags.ids],
  );
  const selectedOptionStatus = resolveScopedTaskFilterOptionStatus({
    selectedWorkspaceId: selectedBoardOption?.workspaceId ?? null,
    selectedBoardId,
    taskSourceStatus: workbenchSourceStatus,
    loadedTaskBoardIds: workbenchLoadedBoardIds,
    optionSourceStatus: scopedFilterOptions.status,
    optionSourceWorkspaceId: scopedFilterOptions.workspaceId,
    optionSourceBoardId: scopedFilterOptions.boardId,
  });
  const readWorkbenchTasks = React.useMemo(
    () => createWorkbenchProjectionReader(Object.values(nodes), trackingReferences),
    [nodes, trackingReferences],
  );
  const workbenchProjectionTasks = React.useMemo(
    () => readWorkbenchTasks(boardScopeIds),
    [boardScopeIds, readWorkbenchTasks],
  );
  const workbenchProjectionByBoardId = React.useMemo(() => {
    const lookup = new Map<string, TaskNode[]>();
    boardOptions.forEach(option => {
      lookup.set(option.boardId, readWorkbenchTasks([option.boardId]));
    });
    return lookup;
  }, [boardOptions, readWorkbenchTasks]);
  const filterProjectionByBoardId = React.useMemo(() => {
    const lookup = new Map<string, ReturnType<typeof projectTaskFilterResults>>();
    boardOptions.forEach(option => {
      const projectedTasks = workbenchProjectionByBoardId.get(option.boardId) || [];
      lookup.set(
        option.boardId,
        projectTaskFilterResults(
          Object.fromEntries(projectedTasks.map(task => [task.id, task])),
          filtersByBoardId[option.boardId] || createDefaultTaskFilters(),
          { boardId: option.boardId },
        ),
      );
    });
    return lookup;
  }, [boardOptions, filtersByBoardId, workbenchProjectionByBoardId]);

  const loadedPlacedTasks = React.useMemo(() => workbenchProjectionTasks
    .filter((task): task is TaskNode => {
      if (!task || !task.boardId || isTaskWorkbenchUnplacedTask(task)) return false;
      if (!panelPrefs.showContainersInAllTasks && !isTaskWorkbenchSortableTask(task)) return false;
      return true;
    }), [panelPrefs.showContainersInAllTasks, workbenchProjectionTasks]);

  const visiblePlacedTasks = React.useMemo(() => {
    const matchedTaskIds = new Set<string>();
    filterProjectionByBoardId.forEach(projection => projection.matchedTaskIds.forEach(taskId => matchedTaskIds.add(taskId)));
    return loadedPlacedTasks.filter(task => matchedTaskIds.has(task.id));
  }, [filterProjectionByBoardId, loadedPlacedTasks]);

  const unplacedTasks = React.useMemo(() => {
    const canonicalUnplaced = Object.values(nodes).filter((task): task is TaskNode => (
      Boolean(task)
      && !task.isArchived
      && isTaskWorkbenchUnplacedTask(task)
    ));
    const stagedReferenceRows = stagedTrackingReferences.flatMap((staged) => {
      const canonical = nodes[staged.taskId];
      if (!canonical || canonical.isArchived) return [];
      return [{
        ...canonical,
        id: staged.referenceId,
        canonicalTaskId: canonical.id,
        boardId: TASK_WORKBENCH_UNPLACED_BOARD_ID,
        parentId: null,
        order: staged.order,
        isTrackingReference: true,
        trackingReferenceId: staged.referenceId,
        trackingReferenceParentPlacementId: null,
      } satisfies TaskNode];
    });
    return sortTasks([...canonicalUnplaced, ...stagedReferenceRows]);
  }, [nodes, stagedTrackingReferences]);

  const sortedPlacedTasks = React.useMemo(
    () => sortTasksByDueDate(visiblePlacedTasks),
    [visiblePlacedTasks],
  );

  const nextUnplacedOrder = React.useCallback(() => (
    unplacedTasks.reduce((max, task) => Math.max(max, task.order ?? 0), -1) + 1
  ), [unplacedTasks]);

  React.useEffect(() => {
    const controller = new AbortController();
    const hydrate = async () => {
      setUnplacedLoad({ identity: filterIdentity, status: 'loading' });
      const { tasks: storedTasks, status } = await loadTaskWorkbenchUnplacedTasks(accountId, controller.signal);
      if (controller.signal.aborted || filterReadIdentity(useAuthStore.getState().user) !== filterIdentity) return;
      hydrateUnplacedTasks(storedTasks);
      setUnplacedLoad({ identity: filterIdentity, status });
      if (status === 'unavailable') return;

      if (!fallbackWorkspaceId) return;

      const legacyItems = selectOwnedLegacyInboxItems(inboxItems, accountId);
      const existingNodes = useWbsStore.getState().nodes;
      const existingIds = new Set(Object.keys(existingNodes));
      const hydratedTasks: TaskNode[] = [];
      let nextOrder = Math.max(
        -1,
        ...Object.values(existingNodes)
          .filter(isTaskWorkbenchUnplacedTask)
          .map(task => task.order ?? 0),
        ...storedTasks.map(task => task.order ?? 0),
      ) + 1;

      legacyItems.forEach(item => {
        const taskId = item.promotedTaskNodeId || createUnplacedTaskNodeFromInboxItem(item, fallbackWorkspaceId, nextOrder).id;
        if (existingIds.has(taskId) || storedTasks.some(task => task.id === taskId)) return;
        const task = createUnplacedTaskNodeFromInboxItem({ ...item, promotedTaskNodeId: taskId }, fallbackWorkspaceId, nextOrder);
        hydratedTasks.push(task);
        markInboxPromoted(item.id, task.id);
        nextOrder += 1;
      });

      hydratedTasks.forEach(task => addNode(task));
    };
    void hydrate();
    window.addEventListener('online', retryUnplaced);
    return () => {
      controller.abort();
      window.removeEventListener('online', retryUnplaced);
    };
  }, [accountId, addNode, fallbackWorkspaceId, filterIdentity, hydrateUnplacedTasks, inboxItems, markInboxPromoted, unplacedRetry]);

  const handleCreateUnplacedTask = React.useCallback(() => {
    if (!canCreateTask || !fallbackWorkspaceId) return;
    const newTask = createNewUnplacedTaskNode('', fallbackWorkspaceId, nextUnplacedOrder());
    addNode(newTask);
    prepareNewTaskNaming(newTask.id);
  }, [addNode, canCreateTask, fallbackWorkspaceId, nextUnplacedOrder]);

  const handleClaimUnboundTasks = React.useCallback(async () => {
    if (!accountId || unboundClaimStatus === 'claiming') return;
    setUnboundClaimStatus('claiming');
    try {
      const claimed = await claimUnboundTaskWorkbenchUnplacedTasks(accountId);
      if (filterReadIdentity(useAuthStore.getState().user) !== filterIdentity) return;
      hydrateUnplacedTasks(claimed);
      setUnboundTaskCount(readUnboundTaskWorkbenchUnplacedTasks().length);
      retryUnplaced();
      setUnboundClaimStatus('idle');
    } catch (error) {
      console.error('[TaskWorkbenchPanel] unbound task claim failed:', error);
      if (filterReadIdentity(useAuthStore.getState().user) === filterIdentity) setUnboundClaimStatus('error');
    }
  }, [accountId, filterIdentity, hydrateUnplacedTasks, unboundClaimStatus]);

  const { setNodeRef: setPlacedBoardLaneRef, isOver: isPlacedBoardLaneOver } = useDroppable({
    id: `task-workbench-placed-board-lane-${selectedBoardId || 'none'}`,
    disabled: (!canMoveTask && !canManageTaskReference) || !selectedBoardOption,
    data: {
      type: 'task-workbench-placed-board-lane',
      placement: 'placed',
      boardId: selectedBoardOption?.boardId || null,
      workspaceId: selectedBoardOption?.workspaceId || null,
    },
  });

  const isExpanded = panelPrefs.open;
  const panelWidthStyle = getSharedInlinePanelWidthStyle(panelWidth);

  const commitPanelWidth = (value: number) => {
    const width = clampTaskWorkbenchPanelWidth(value);
    if (width === panelWidth) return;
    setPanelPrefs(current => ({ ...current, width }));
    persistTaskWorkbenchWidth(width, accountId);
  };

  const handleResizeStart = (event: React.PointerEvent<HTMLElement>) => {
    if (!isPrimaryPointerActivation(event)) return;
    if (resizeCleanupRef.current) return;
    event.preventDefault();
    event.stopPropagation();

    const { currentTarget, pointerId, pointerType, clientX, clientY } = event;
    currentTarget.setPointerCapture(pointerId);
    let dragging = false;
    let width = panelWidth;
    const handlePointerMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const dx = move.clientX - clientX;
      if (!dragging && pointerType === 'touch') {
        if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(move.clientY - clientY)) return;
      }
      dragging = true;
      width = clampTaskWorkbenchPanelWidth(panelWidth + dx);
      setPreviewWidth(width);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      currentTarget.removeEventListener('lostpointercapture', finish);
      window.removeEventListener('blur', cleanup);
      if (currentTarget.hasPointerCapture(pointerId)) currentTarget.releasePointerCapture(pointerId);
      resizeCleanupRef.current = null;
      setPreviewWidth(null);
    };
    const finish = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      cleanup();
      if (end.type === 'pointerup' && dragging) commitPanelWidth(width);
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    currentTarget.addEventListener('lostpointercapture', finish);
    window.addEventListener('blur', cleanup);
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    commitPanelWidth(panelWidth + (event.key === 'ArrowRight' ? 24 : -24));
  };

  const applyUnplacedRatio = (nextRatio: number, persist = false) => {
    const clampedRatio = clampTaskWorkbenchUnplacedRatio(nextRatio);
    unplacedRatioRef.current = clampedRatio;
    setUnplacedRatio(clampedRatio);
    if (persist) {
      setPanelPrefs(current => ({ ...current, unplacedRatio: clampedRatio }));
      persistTaskWorkbenchUnplacedRatio(clampedRatio, accountId);
    }
  };

  const handleLaneResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isPrimaryPointerActivation(event)) return;
    const laneStackHeight = laneStackRef.current?.getBoundingClientRect().height ?? 0;
    if (laneStackHeight <= 0) return;

    event.preventDefault();
    event.stopPropagation();
    laneResizeCleanupRef.current?.();

    const startY = event.clientY;
    const startRatio = unplacedRatioRef.current;
    const availableHeight = Math.max(laneStackHeight - 12, 1);
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;

    setIsResizingLanes(true);
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      applyUnplacedRatio(startRatio + (moveEvent.clientY - startY) / availableHeight);
    };

    const cleanup = () => {
      setIsResizingLanes(false);
      setPanelPrefs(current => ({ ...current, unplacedRatio: unplacedRatioRef.current }));
      persistTaskWorkbenchUnplacedRatio(unplacedRatioRef.current, accountId);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      laneResizeCleanupRef.current = null;
    };

    laneResizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleLaneResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const laneStackHeight = laneStackRef.current?.getBoundingClientRect().height ?? 0;
    const keyboardStep = laneStackHeight > 0 ? 24 / Math.max(laneStackHeight - 12, 1) : 0.05;
    let nextRatio: number | null = null;

    if (event.key === 'ArrowUp') nextRatio = unplacedRatio - keyboardStep;
    if (event.key === 'ArrowDown') nextRatio = unplacedRatio + keyboardStep;
    if (event.key === 'Home') nextRatio = MIN_TASK_WORKBENCH_UNPLACED_RATIO;
    if (event.key === 'End') nextRatio = MAX_TASK_WORKBENCH_UNPLACED_RATIO;
    if (nextRatio === null) return;

    event.preventDefault();
    applyUnplacedRatio(nextRatio, true);
  };

  React.useEffect(() => {
    if (!isExpanded) {
      markLeftPanelClosed('task-workbench');
      return undefined;
    }
    markLeftPanelOpened('task-workbench');
    return () => markLeftPanelClosed('task-workbench');
  }, [isExpanded]);

  if (!isExpanded) {
    return null;
  }

  return (
      <aside
        className={`relative z-20 flex h-full shrink-0 flex-col overflow-hidden rounded-xl border bg-slate-200 shadow-sm ${
          previewedPanel === 'task-workbench'
            ? 'border-primary-500 ring-2 ring-primary-400/95 shadow-[0_0_0_4px_rgba(99,102,241,0.22)]'
            : 'border-slate-300'
        } ${previewWidth !== null ? 'transition-none select-none' : ''}`}
       style={{ width: panelWidthStyle }}
        data-task-workbench-panel="true"
        data-layout-region="task-command-center"
        data-task-workbench-inline="true"
       data-ui-container="task-workbench"
       data-panel-previewed={previewedPanel === 'task-workbench' ? 'task-workbench' : undefined}
       aria-label="所有任務"
       onPointerDown={event => {
         // On touch screens the lane itself receives edge gestures so native vertical scrolling still works.
         if (event.pointerType !== 'touch' && !window.matchMedia('(pointer: coarse)').matches) return;
         if (event.currentTarget.getBoundingClientRect().right - event.clientX > 13) return;
         if ((event.target as Element).closest('button, [role="separator"], [data-task-workbench-filter-popover]')) return;
         handleResizeStart(event);
       }}
     >
        <div
          role="separator"
          aria-label="調整所有任務寬度"
          aria-orientation="vertical"
          aria-valuemin={MIN_TASK_WORKBENCH_WIDTH}
          aria-valuemax={maxPanelWidth}
          aria-valuenow={panelWidth}
          tabIndex={0}
          onPointerDown={handleResizeStart}
          onKeyDown={handleResizeKeyDown}
          title="拖拉調整所有任務寬度；方向鍵也可微調"
          className="task-workbench-resize-handle pointer-coarse:pointer-events-none touch-pan-y select-none absolute right-0 top-0 z-30 h-full w-3 cursor-col-resize focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          data-task-workbench-resize-handle="true"
        />
        <div
          className="relative flex min-h-0 flex-1 flex-col"
          data-panel-preview-subtree={previewedPanel === 'task-workbench' ? 'task-workbench' : undefined}
        >
          <div
            className={previewedPanel === 'task-workbench' ? 'relative h-[43px] shrink-0 border border-slate-300 bg-primary-50/70 px-3 py-1' : 'relative h-[43px] shrink-0 border border-slate-300 bg-gradient-to-r from-white via-slate-50 to-slate-100 px-3 py-1 shadow-[0_1px_0_rgba(15,23,42,0.08)]'}
            data-task-workbench-filter-control-area="true"
            data-panel-preview-source={previewedPanel === 'task-workbench' ? 'task-workbench' : undefined}
          >
          <div
            className="flex h-full touch-pan-y select-none items-center gap-2"
            onPointerDown={event => {
              if (event.pointerType !== 'touch' || (event.target as Element).closest('button')) return;
              handleResizeStart(event);
            }}
          >
            <div className="min-w-0 shrink-0 px-1 py-1" data-task-command-center-title="true">
              <div className="whitespace-nowrap text-sm font-black text-slate-700">
                所有任務
              </div>
            </div>
            <button
              ref={filterToggleRef}
              type="button"
              onClick={() => patchPanelPrefs({ filtersOpen: !panelPrefs.filtersOpen })}
              className={`inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md border px-1.5 transition-all disabled:cursor-not-allowed disabled:opacity-50 ${getTaskFilterTriggerClass(selectedBoardActiveFilterCount > 0, panelPrefs.filtersOpen)}`}
              data-task-workbench-filter-toggle="true"
              data-active-task-workbench-filter-count={selectedBoardActiveFilterCount}
              aria-expanded={panelPrefs.filtersOpen}
              aria-label={selectedBoardActiveFilterCount > 0 ? `過濾器已啟用（${selectedBoardActiveFilterCount} 項）` : '過濾器'}
              title="調整過濾器"
            >
              <SlidersHorizontal size={13} />
              {selectedBoardActiveFilterCount > 0 ? <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-white px-1 py-0.5 text-[10px] font-bold leading-none text-primary-700" aria-hidden="true">{selectedBoardActiveFilterCount > 99 ? '99+' : selectedBoardActiveFilterCount}</span> : null}
            </button>
            <button
              type="button"
              onClick={closePanel}
              className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700"
              title="收合所有任務"
              data-task-workbench-collapse-toggle="true"
            >
              <ChevronLeft size={16} />
            </button>
          </div>

          {panelPrefs.filtersOpen ? (
            <div
              ref={filterPopoverRef}
              className="absolute left-3 right-3 top-full z-40 mt-2 overflow-y-auto"
              style={{ maxHeight: 'min(520px, max(96px, calc(var(--usable-height) - 220px)))' }}
              data-task-workbench-filter-popover="true"
            >
              <WorkbenchFilterControls
                assigneeOptions={assigneeOptions}
                boardOptions={boardOptions}
                filters={selectedFilters}
                selectedBoardId={selectedBoardId}
                showContainersInAllTasks={panelPrefs.showContainersInAllTasks}
                tags={selectedTagOptions}
                onSelectedBoardChange={handleSelectedBoardChange}
                onShowContainersInAllTasksChange={showContainersInAllTasks => patchPanelPrefs({ showContainersInAllTasks })}
                updateFilters={updateSelectedFilters}
                disabled={filtersLocked || !boardsReady}
                onRetry={() => filtersLocked ? void loadFilterPreferences() : retrySave()}
                warning={filterWarning}
                peopleOptionsStatus={selectedOptionStatus}
                tagOptionsStatus={selectedOptionStatus}
              />
            </div>
          ) : null}
        </div>

        <div
          ref={laneStackRef}
          className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-200"
          data-task-workbench-lane-stack="true"
        >
          {filterWarning && !panelPrefs.filtersOpen ? <div role="alert" className="m-3 text-xs text-amber-800">{filterWarning} <button type="button" onClick={() => filtersLocked ? void loadFilterPreferences() : retrySave()}>重試</button></div> : null}
          {!boardsReady ? <div role="status" className="m-3 text-sm text-slate-500">{workspaceLoadStatus === 'error' ? '看板清單載入失敗' : <span className="projet-wait">載入看板清單中…</span>}</div> : null}
          {filtersLocked ? (
            <div
              className="m-3 flex min-h-32 items-center justify-center rounded-md border border-amber-300 bg-amber-50 px-4 text-center text-sm font-semibold text-amber-800"
              data-task-workbench-source-state="locked"
              role="alert"
            >
              {filterWarning || '所有任務篩選偏好無法載入，請重新載入後再試。'}
            </div>
          ) : boardsReady ? (
          <>
          {accountId && unboundTaskCount > 0 ? (
            <div
              className="mx-3 mt-2 flex shrink-0 items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-900"
              data-task-workbench-unbound-recovery="true"
              role={unboundClaimStatus === 'error' ? 'alert' : 'status'}
            >
              <span className="min-w-0 flex-1">
                {unboundClaimStatus === 'error'
                  ? '舊版未綁定任務仍保留在此裝置，尚未歸入目前帳號。'
                  : `此裝置有 ${unboundTaskCount} 筆舊版未綁定任務。`}
              </span>
              <button
                type="button"
                onClick={() => { void handleClaimUnboundTasks(); }}
                disabled={unboundClaimStatus === 'claiming'}
                className="shrink-0 rounded border border-amber-500 bg-white px-2 py-1 text-xs font-bold text-amber-900 disabled:cursor-wait disabled:opacity-60"
                data-task-workbench-unbound-claim="true"
              >
                {unboundClaimStatus === 'claiming' ? '歸入中…' : '歸入目前帳號'}
              </button>
            </div>
          ) : null}
          <WorkbenchUnclassifiedSection
            tasks={unplacedTasks}
            canCreateTask={canCreateTask}
            canMoveTask={canMoveTask}
            canManageTaskReference={canManageTaskReference}
            onCreateTask={handleCreateUnplacedTask}
            loadStatus={unplacedLoad.identity === filterIdentity ? unplacedLoad.status : 'loading'}
            onRetry={retryUnplaced}
            style={{ flexBasis: `calc(${unplacedRatio * 100}% - 6px)` }}
          />

          <div
            role="separator"
            aria-label="調整未歸位與已歸位區域高度"
            aria-orientation="horizontal"
            aria-valuemin={Math.round(MIN_TASK_WORKBENCH_UNPLACED_RATIO * 100)}
            aria-valuemax={Math.round(MAX_TASK_WORKBENCH_UNPLACED_RATIO * 100)}
            aria-valuenow={Math.round(unplacedRatio * 100)}
            aria-valuetext={`未歸位 ${Math.round(unplacedRatio * 100)}%，已歸位 ${Math.round((1 - unplacedRatio) * 100)}%`}
            tabIndex={0}
            onPointerDown={handleLaneResizeStart}
            onKeyDown={handleLaneResizeKeyDown}
            title="拖拉調整未歸位與已歸位高度；上下方向鍵也可微調"
            className={`group relative z-30 flex h-3 shrink-0 touch-none cursor-row-resize items-center bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${isResizingLanes ? 'bg-primary/5' : ''}`}
            data-task-workbench-lane-resize-handle="true"
          >
            <span
              aria-hidden="true"
              className={`h-px w-full transition-colors ${isResizingLanes ? 'bg-primary' : 'bg-slate-400 group-hover:bg-primary group-focus-visible:bg-primary'}`}
              data-task-workbench-lane-divider-line="true"
            />
          </div>

          <div
            ref={setPlacedBoardLaneRef}
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y touch-pinch-zoom bg-slate-100 px-3 pb-3 transition-colors ${isPlacedBoardLaneOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''}`}
            data-task-workbench-placed-board-lane="true"
            data-task-workbench-lane-drop-target="placed-board"
            data-task-workbench-reference-drop-target="true"
            data-board-id={selectedBoardOption?.boardId || undefined}
            data-workspace-id={selectedBoardOption?.workspaceId || undefined}
            title="將追蹤副本拖到此處可移至目前選定看板的根層"
          >
            <div
              className="sticky top-0 z-20 mb-px box-border flex h-8 w-full min-w-0 shrink-0 items-center gap-2 bg-slate-100"
              data-task-workbench-section-header="all-tasks"
            >
              <div
                className="box-border mb-px flex h-8 min-w-0 w-[104px] shrink items-center gap-2 rounded-md border border-slate-600 bg-slate-700 px-3 text-white"
                data-task-workbench-section-label="all-tasks"
              >
                <span className="min-w-0 truncate text-[13px] font-black leading-5 text-white">已歸位</span>
              </div>
              <span className="sr-only" data-task-workbench-all-tasks-count="true">
                {sortedPlacedTasks.length}
              </span>
            </div>

            <div className="space-y-px" data-task-workbench-all-tasks-list="true">
              {sortedPlacedTasks.map(task => (
                <WorkbenchDragCard
                  key={`all-${task.id}`}
                  task={task}
                  canMoveTask={canMoveTask}
                  canManageTaskReference={canManageTaskReference}
                  placement="placed"
                  surface="all-tasks"
                  hierarchyDepth={getTaskHierarchyDepth(task, nodes)}
                />
              ))}
              {workbenchSourceStatus === 'loading' ? (
                <div className="px-1 py-1 text-sm font-semibold text-slate-500" data-task-workbench-source-state="loading"><span className="projet-wait">載入任務中…</span></div>
              ) : workbenchSourceStatus === 'error' ? (
                <div className="px-1 py-1 text-sm font-semibold text-amber-700" data-task-workbench-source-state="error">部分看板任務載入失敗。</div>
              ) : sortedPlacedTasks.length === 0 ? (
                <div className="px-1 py-1 text-sm font-semibold text-slate-500">
                  目前沒有可排序的任務。
                </div>
              ) : null}
            </div>
          </div>
          </>
          ) : null}
        </div>

        </div>
      </aside>
  );
};

export default TaskWorkbenchPanel;
