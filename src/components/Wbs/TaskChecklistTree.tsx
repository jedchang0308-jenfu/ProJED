/**
 * TaskChecklistTree — neutral recursive renderer shared by Board L3+ and Task Details.
 * Host-specific dependency/record behavior is injected through TaskChecklistHostAdapter.
 */
import React from 'react';
import { useDndContext } from '@dnd-kit/core';
import { Check, Link } from 'lucide-react';
import { useTaskSelected } from '../../store/useBoardStore';
import { useWbsStore } from '../../store/useWbsStore';
import dayjs from 'dayjs';
import type { TaskNode } from '../../types';
import { useTagStore } from '../../store/useTagStore';
import { getNodeTags } from '../../utils/tags';
import { KanbanTagSticker } from '../Tags/KanbanTagSticker';
import type { TaskFilterResultProjection } from '../../features/taskFilters';
import { isTaskPrimaryActionTarget } from '../../utils/taskInteractions';
import { TaskDateBadge } from './TaskDateBadge';
import { MeetingTaskReservationMark } from './MeetingTaskReservationMark';
import {
  TASK_CHILD_DROP_HIGHLIGHT_EVENT,
  TASK_CHILD_DROP_SUCCESS_EVENT,
  type TaskChildDropSuccessDetail,
} from './taskDrag/taskChildDropFeedback';
import { taskStatusTitleClass } from '../ui/taskStatusStyles';
import { TaskPlacementPendingIndicator } from './taskDrag/TaskPlacementPendingIndicator';
import { primaryPlacementId } from '../../features/taskTracking/model';
import type { TaskTrackingReference } from '../../features/taskTracking/types';
import { TaskSurfaceFrame } from './TaskSurfaceFrame';
import { buildTaskPlacementTreeRows } from './taskPlacementRows';
import { TaskPlacementTree } from './TaskPlacementTree';
import { useTaskPlacementController } from './useTaskPlacementController';
import type { TaskCommandDependencies } from '../../interactions/task/taskCommandExecutor';
import type { TaskInteractionSurfaceId } from '../../interactions/task/types';
import { TaskDescriptionIndicator } from '../TaskDescriptionIndicator';
import { TaskHierarchyDisclosure } from './TaskHierarchyIndentedRow';

export type TaskChecklistInteractionMode = 'default' | 'dependency-selection' | 'record-capture';

export type TaskChecklistHostAdapter = {
  surfaceId: TaskInteractionSurfaceId;
  interactionMode?: TaskChecklistInteractionMode;
  dependencySelection?: { id: string; side: 'start' | 'end'; title: string } | null;
  onDependencySelect?: (taskId: string, side: 'start' | 'end', title: string) => void;
  isRecordSelected?: (taskId: string) => boolean;
  onRecordCapture?: (taskId: string, title: string) => void;
  onOpenDetails?: (taskId: string, trackingReferenceId?: string, placementId?: string) => void;
  commandDependencies?: TaskCommandDependencies;
  showTags?: boolean;
  meetingReservationValues?: Readonly<Record<string, number>> | null;
};

export type TaskChecklistTreeProps = {
  parentId: string;
  depth?: number;
  previewNodes?: Record<string, TaskNode> | null;
  previewParentIndex?: Record<string, string[]> | null;
  ancestorIds?: string[];
  ancestorPlacementIds?: string[];
  parentPlacementId?: string;
  filterProjection?: TaskFilterResultProjection | null;
  hostAdapter?: TaskChecklistHostAdapter;
};

const DEFAULT_HOST_ADAPTER: TaskChecklistHostAdapter = {
  surfaceId: 'board.checklist-row',
};

type TaskChecklistRowProps = {
  child: TaskNode;
  depth: number;
  hasNextSibling: boolean;
  previewNodes?: Record<string, TaskNode> | null;
  previewParentIndex?: Record<string, string[]> | null;
  ancestorIds?: string[];
  ancestorPlacementIds?: string[];
  trackingReference?: TaskTrackingReference;
  filterProjection?: TaskFilterResultProjection | null;
  hostAdapter: TaskChecklistHostAdapter;
};

const TaskChecklistRow: React.FC<TaskChecklistRowProps> = ({
  child: initialChild,
  depth,
  hasNextSibling,
  previewNodes,
  previewParentIndex,
  ancestorIds = [],
  ancestorPlacementIds = [],
  trackingReference,
  filterProjection,
  hostAdapter,
}) => {
  const storeChild = useWbsStore(s => s.nodes[initialChild.id]);
  const child = previewNodes?.[initialChild.id] || storeChild;
  const storeGrandchildIds = useWbsStore(s => s.parentNodesIndex[initialChild.id]);
  const grandchildIds = previewParentIndex?.[initialChild.id] || storeGrandchildIds;
  const childId = child?.id || initialChild.id;
  const placementId = trackingReference?.id || primaryPlacementId(childId);
  const isInvalidChild = !child || child.isArchived || ancestorPlacementIds.includes(placementId)
    || (!trackingReference && ancestorIds.includes(childId));

  const status = child?.status || 'todo';
  const tags = useTagStore(s => s.tags);
  const nodeTags = getNodeTags(child, tags);
  const hasGrandchildren = !trackingReference && Boolean(grandchildIds && grandchildIds.length > 0);
  const isBoardRow = hostAdapter.surfaceId === 'board.checklist-row';
  const isTaskDetailsRow = hostAdapter.surfaceId === 'task-details.subtask-row';
  const hasIncomingBranch = depth > 0 || isTaskDetailsRow;
  const [isExpanded, setIsExpanded] = React.useState(true);
  const subtreeId = React.useId();
  const hasVisibleGrandchildren = hasGrandchildren && grandchildIds?.some(id => {
    const task = previewNodes?.[id] || useWbsStore.getState().nodes[id];
    return task && !task.isArchived && id !== childId && !ancestorIds.includes(id)
      && (!filterProjection || filterProjection.visibleTaskIds.has(id));
  });
  const showTags = hostAdapter.showTags ?? true;
  const isSelectedTask = useTaskSelected(childId);
  const trackingReferences = useWbsStore(s => s.trackingReferences);
  const { active } = useDndContext();
  const activeType = active?.data.current?.type;
  // 看板依賴選取 Context
  const dependencySelection = hostAdapter.dependencySelection || null;
  const isSelectingMode = hostAdapter.interactionMode === 'dependency-selection';
  const isRecordCaptureMode = hostAdapter.interactionMode === 'record-capture';
  const isRecordSelected = hostAdapter.isRecordSelected?.(childId) ?? false;
  const isSelfStart = isSelectingMode && dependencySelection?.id === childId && dependencySelection.side === 'start';
  const isSelfEnd = isSelectingMode && dependencySelection?.id === childId && dependencySelection.side === 'end';
  const isSelfNode = isSelfStart || isSelfEnd;
  const hasTrackingGrandchildren = trackingReferences.some(reference => {
    const task = previewNodes?.[reference.taskId] || useWbsStore.getState().nodes[reference.taskId];
    return Boolean(task && !task.isArchived
      && !reference.removedAt
      && reference.boardId === (trackingReference?.boardId || child?.boardId)
      && reference.parentPlacementId === (trackingReference?.id || primaryPlacementId(childId))
      && (!filterProjection || filterProjection.visibleTaskIds.has(reference.taskId))
      && !ancestorPlacementIds.includes(reference.id)
      && reference.id !== placementId);
  });
  const hasVisibleSubtree = hasVisibleGrandchildren || hasTrackingGrandchildren;

  const wbsDependencies = useWbsStore(s => s.dependencies);
  const getNodeLockStatus = useWbsStore(s => s.getNodeLockStatus);
  const lockStatus = getNodeLockStatus(childId, wbsDependencies);
  const rowCommandDependencies = React.useMemo(() => {
    if (!hostAdapter.onOpenDetails) return hostAdapter.commandDependencies;
    return {
      ...(hostAdapter.commandDependencies || {}),
      'task.open-details': () => {
        hostAdapter.onOpenDetails?.(childId, trackingReference?.id, placementId);
        return 'executed' as const;
      },
    };
  }, [childId, hostAdapter, placementId, trackingReference?.id]);
  const placementController = useTaskPlacementController({
    task: child || initialChild,
    reference: trackingReference,
    surfaceId: hostAdapter.surfaceId,
    sortableType: 'wbs-checklist',
    sortableData: { parentId: child?.parentId },
    sourceKind: 'checklist-row',
    commandDependencies: rowCommandDependencies,
    interactionDisabled: isSelectingMode || isRecordCaptureMode,
    transientOwners: [
      ...(isSelectingMode ? ['dependency-selection' as const] : []),
      ...(isRecordCaptureMode ? ['record-capture' as const] : []),
    ],
  });
  const { activationProps, interactionBinding, permissions, taskGesture } = placementController;
  const { canCreateDependency } = permissions;

  // 每個任務都是可拖曳元素
  // data.type = 'wbs-checklist' 供 handleDragEnd 辨識
  // data.parentId 記錄當前父節點，用於跨階層移動後的 Roll-up 計算
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = placementController.sortable;
  const rowScopeRef = React.useRef<HTMLDivElement | null>(null);
  const setRowScopeRef = React.useCallback((element: HTMLDivElement | null) => {
    rowScopeRef.current = element;
    setNodeRef(element);
  }, [setNodeRef]);
  const isDragPlaceholder = isDragging || taskGesture.isActive;
  const [rowHeight, setRowHeight] = React.useState<number | null>(null);

  React.useLayoutEffect(() => {
    const element = rowScopeRef.current;
    if (!element || isDragPlaceholder) return;
    const measure = () => {
      const height = element.getBoundingClientRect().height;
      if (height > 0) setRowHeight(previous => previous === height ? previous : height);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [childId, isDragPlaceholder]);

  React.useEffect(() => {
    if (!isBoardRow) return;
    const expandDropTarget = (event: Event) => {
      const detail = (event as CustomEvent<TaskChildDropSuccessDetail>).detail;
      if (detail?.targetNodeId === childId && !trackingReference) setIsExpanded(true);
    };
    window.addEventListener(TASK_CHILD_DROP_SUCCESS_EVENT, expandDropTarget);
    return () => window.removeEventListener(TASK_CHILD_DROP_SUCCESS_EVENT, expandDropTarget);
  }, [childId, isBoardRow, trackingReference]);

  const freezeDesktopTaskLayout = Boolean(active && ['wbs-card', 'wbs-checklist'].includes(activeType || ''));
  const style = {
    transform: freezeDesktopTaskLayout || !transform ? undefined : `translate3d(${transform.x}px, ${transform.y}px, 0)`,
    transition: freezeDesktopTaskLayout ? undefined : transition,
    // Preserve the complete source row + descendant subtree footprint while
    // the dragged row is rendered as a placeholder.  Without this, removing
    // an expanded descendant shifts every following card and makes a valid
    // sibling-row target appear to move under the pointer.
    minHeight: isDragPlaceholder
      ? rowHeight ?? taskGesture.activeSurfaceHeight ?? undefined
      : taskGesture.activeSurfaceHeight ?? undefined,
  };
  const [isRecentlyChildDropped, setIsRecentlyChildDropped] = React.useState(false);

  React.useEffect(() => {
    let highlightTimer: ReturnType<typeof setTimeout> | null = null;
    const handleChildDropHighlight = (event: Event) => {
      const detail = (event as CustomEvent<TaskChildDropSuccessDetail>).detail;
      if (!detail || detail.sourceNodeId !== childId) return;
      setIsRecentlyChildDropped(true);
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => setIsRecentlyChildDropped(false), 1400);
    };
    window.addEventListener(TASK_CHILD_DROP_HIGHLIGHT_EVENT, handleChildDropHighlight);
    return () => {
      window.removeEventListener(TASK_CHILD_DROP_HIGHLIGHT_EVENT, handleChildDropHighlight);
      if (highlightTimer) clearTimeout(highlightTimer);
    };
  }, [childId]);

  const dragSurfaceBindings = taskGesture.mobileActionMode || isSelectingMode || isRecordCaptureMode || taskGesture.isPlacementPending
    || !permissions.canDragPlacement
    ? {}
    : { ...attributes, ...listeners };

  // Keep hooks above this guard so archived/missing/cyclic nodes do not change hook order.
  if (isInvalidChild || !child) return null;

  return (
    <TaskSurfaceFrame
      task={child}
      reference={trackingReference}
      surfaceKind="checklist-row"
      ref={setRowScopeRef}
      {...activationProps}
      style={{
        ...style,
        '--kanban-checklist-child-depth': depth + 1,
      } as React.CSSProperties}
      data-task-surface-scope="true"
      data-desktop-task-hover-scope="true"
      data-task-child-drop-target="true"
      data-task-child-drop-level="L3+"
      data-task-id={child.id}
      data-task-placement-id={placementId}
      data-task-placement-kind={trackingReference ? 'tracking-reference' : 'primary'}
      data-task-hover-scope-kind="checklist"
      data-task-hover-scope-source-id={child.id}
      data-task-hover-has-descendants={hasGrandchildren ? 'true' : undefined}
      data-task-placement-pending={taskGesture.isPlacementPending ? 'true' : undefined}
      data-kanban-tree-continuation={hasIncomingBranch && hasNextSibling && !isDragPlaceholder ? 'true' : undefined}
      className={`relative ${isDragging ? 'pointer-events-none' : ''}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 h-px w-px opacity-0"
        data-task-direct-child-title-anchor="true"
        style={{
          left: 'calc((var(--kanban-checklist-child-depth, 1) + 1) * var(--kanban-tree-indent) + var(--kanban-tree-title-inset))',
        }}
      />
      {/* 單一待辦項目列 — root surface 承接拖曳，互動子元件由 sensor 層防誤觸 */}
      <div
        {...dragSurfaceBindings}
        {...taskGesture.handlers}
        className={`kanban-checklist-item relative kanban-scroll-touch flex min-h-[20px] items-center gap-1 py-0.5 group transition-colors ${
          isDragPlaceholder
            ? 'kanban-drag-source-placeholder kanban-drag-origin-placeholder pointer-events-none bg-transparent shadow-none ring-0'
            : isRecordCaptureMode
              ? isRecordSelected
                ? 'cursor-pointer bg-primary-light ring-1 ring-inset ring-primary/50'
                : 'cursor-pointer hover:bg-primary/[0.05]'
            : isSelectingMode
              ? isSelfNode
                ? 'bg-amber-50 ring-1 ring-inset ring-amber-400 cursor-crosshair'
                : 'hover:bg-amber-50/60 cursor-crosshair'
              : isTaskDetailsRow
                ? 'cursor-pointer bg-transparent hover:bg-slate-100/70 active:bg-slate-100 focus-visible:bg-slate-100/70 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary/50'
                : 'cursor-pointer hover:bg-white'
        }`}
        style={{ '--kanban-checklist-depth': depth } as React.CSSProperties}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (isRecordCaptureMode) return;
          void interactionBinding.openMenu({ x: e.clientX, y: e.clientY });
        }}
        onClick={(e) => {
          if (isRecordCaptureMode) {
            e.preventDefault();
            e.stopPropagation();
            hostAdapter.onRecordCapture?.(child.id, child.title || child.id);
            return;
          }
          if (isDragPlaceholder || isSelectingMode || isTaskPrimaryActionTarget(e.target)) {
            e.stopPropagation();
            return;
          }
          e.stopPropagation();
          // Compatibility contract: selectAndOpenTaskDetails(child.id) is dispatched by the interaction kernel.
          void interactionBinding.dispatch('pointer.primary');
        }}
        data-task-id={child.id}
        data-mobile-drop-target={child.id}
        data-task-drop-surface-kind="checklist-row"
        data-desktop-drop-surface="true"
        data-desktop-drop-id={placementId}
        data-task-drag-surface="true"
        data-task-drag-surface-kind="checklist-row"
        data-task-surface-source="true"
        data-task-description-hover-trigger={hostAdapter.surfaceId === 'task-details.subtask-row' && child.description?.trim() ? 'true' : undefined}
        data-kanban-drag-source-placeholder={isDragPlaceholder ? 'true' : undefined}
        data-desktop-task-hover-preview={!isDragPlaceholder && !isSelectingMode && !isRecordCaptureMode ? 'true' : undefined}
        data-task-selected={isSelectedTask ? 'true' : undefined}
        data-touch-tap-guard="true"
        data-task-touch-gesture-surface={taskGesture.touchGestureEnabled ? 'true' : undefined}
        data-kanban-checklist-row-visual={hasIncomingBranch ? 'rounded-branch' : 'flat-unlined'}
        data-kanban-tree-stem={hasVisibleSubtree && isExpanded && !isDragPlaceholder ? 'true' : undefined}
        data-task-hierarchy-depth={depth}
        data-task-hierarchy-level="L3+"
        data-task-child-drop-committed={isRecentlyChildDropped ? 'true' : undefined}
      >
        {hasVisibleSubtree && !isDragPlaceholder ? (
          <TaskHierarchyDisclosure
            expanded={isExpanded}
            className="task-tree-dot kanban-tree-disclosure"
            aria-controls={subtreeId}
            aria-label={`${isExpanded ? '收合' : '展開'} ${child.title || '未命名任務'}`}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => {
              event.stopPropagation();
              setIsExpanded(current => !current);
            }}
            data-kanban-branch-toggle="true"
          />
        ) : null}
        <span
          className={`task-title-text relative flex min-w-0 flex-1 items-center gap-[2px] rounded-sm pr-2 text-xs font-medium leading-tight transition-[color,background-color,box-shadow] ${
            isRecentlyChildDropped ? 'bg-primary/10 ring-2 ring-primary/40' : ''
          } ${taskStatusTitleClass[status]}`}
          aria-label={child.title || '未命名任務'}
          data-task-title-slot="true"
          data-task-id={childId}
          onClick={(e) => {
            if (isRecordCaptureMode) {
              e.preventDefault();
              e.stopPropagation();
              hostAdapter.onRecordCapture?.(child.id, child.title || child.id);
            }
          }}
        >
          <span
            className="min-w-0 truncate"
            data-task-id={childId}
          >
            {child.title || '未命名任務'}
          </span>
          <TaskDescriptionIndicator description={child.description} />
        </span>

        {taskGesture.isPlacementPending ? <TaskPlacementPendingIndicator /> : null}

        {isRecordCaptureMode ? (
          <span
            className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
              isRecordSelected ? 'border-primary bg-primary text-white' : 'border-primary/40 bg-white'
            }`}
            data-task-record-capture-checkbox="true"
          >
            {isRecordSelected ? <Check size={9} /> : null}
          </span>
        ) : null}

        {!isDragPlaceholder && showTags && nodeTags.length > 0 ? (
          <KanbanTagSticker tags={nodeTags} compact />
        ) : null}

        {/* 日期標籤區 — 選取模式：顯示可點擊按鈕；一般模式：顯示日期 */}
        {isSelectingMode ? (
          <div className="flex items-center gap-0.5 ml-0.5">
            {/* 開始日按鈕 */}
            <button
              disabled={!canCreateDependency}
              onClick={(e) => { e.stopPropagation(); if (canCreateDependency) hostAdapter.onDependencySelect?.(child.id, 'start', child.title || child.id); }}
              className={`flex items-center gap-0.5 px-1 py-0 rounded-full border text-[9px] font-semibold transition-all ${
                isSelfStart
                  ? 'bg-amber-100 border-amber-400 text-amber-700 ring-1 ring-amber-300'
                  : 'bg-primary-light border-primary/30 text-primary hover:bg-primary/10 cursor-crosshair'
              }`}
            >
              <Link size={8} />
              <span>開始 {child.startDate ? dayjs(child.startDate).format('MM/DD') : '...'}</span>
            </button>
            {/* 結束日按鈕 */}
            <button
              disabled={!canCreateDependency}
              onClick={(e) => { e.stopPropagation(); if (canCreateDependency) hostAdapter.onDependencySelect?.(child.id, 'end', child.title || child.id); }}
              className={`flex items-center gap-0.5 px-1 py-0 rounded-full border text-[9px] font-semibold transition-all ${
                isSelfEnd
                  ? 'bg-amber-100 border-amber-400 text-amber-700 ring-1 ring-amber-300'
                  : 'bg-primary-light border-primary/30 text-primary hover:bg-primary/10 cursor-crosshair'
              }`}
            >
              <Link size={8} />
              <span>結束 {child.endDate ? dayjs(child.endDate).format('MM/DD') : '...'}</span>
            </button>
          </div>
        ) : (
          <>
          {isBoardRow ? <MeetingTaskReservationMark value={hostAdapter.meetingReservationValues?.[childId]} className="self-center" /> : null}
          {/* 到期日標籤 */}
          <TaskDateBadge
            startDate={child.startDate}
            endDate={child.endDate}
            status={status}
            showStartDate={false}
            startLocked={lockStatus.startLocked}
            endLocked={lockStatus.endLocked}
            durationLocked={Boolean(child.isDurationLocked)}
            surface="checklist"
            className="kanban-tree-date"
          />
          {!isBoardRow ? <MeetingTaskReservationMark value={hostAdapter.meetingReservationValues?.[childId]} className="self-center" /> : null}
          </>
        )}
      </div>

      {/* 遞迴渲染更深層的子節點 */}
      {!isDragPlaceholder && hasVisibleSubtree && (
        <div id={subtreeId} hidden={!isExpanded} data-task-surface-subtree="true">
          {isExpanded && <TaskChecklistTree
            parentId={child.id}
            parentPlacementId={trackingReference?.id}
            depth={depth + 1}
            previewNodes={previewNodes}
            previewParentIndex={previewParentIndex}
            ancestorIds={ancestorIds}
            ancestorPlacementIds={ancestorPlacementIds}
            filterProjection={filterProjection}
            hostAdapter={hostAdapter}
          />}
        </div>
      )}
    </TaskSurfaceFrame>
  );
};

// =====================================================
// TaskChecklistTree — 主要容器元件
// =====================================================
export const TaskChecklistTree: React.FC<TaskChecklistTreeProps> = ({ parentId, parentPlacementId, depth = 0, previewNodes, previewParentIndex, ancestorIds = [], ancestorPlacementIds = [], filterProjection, hostAdapter = DEFAULT_HOST_ADAPTER }) => {
  const effectiveParentPlacementId = parentPlacementId || primaryPlacementId(parentId);
  const isRecursiveParent = ancestorPlacementIds.includes(effectiveParentPlacementId)
    || (!parentPlacementId && ancestorIds.includes(parentId));
  const nextAncestorIds = [...ancestorIds, parentId];
  const nextAncestorKey = nextAncestorIds.join('|');
  // 訂閱該父節點的子節點 ID 陣列
  const storeChildIds = useWbsStore(s => s.parentNodesIndex[parentId]);
  const childIds = previewParentIndex?.[parentId] || storeChildIds;
  const trackingReferences = useWbsStore(s => s.trackingReferences);

  // 取得子節點的完整資料，按 order 排序
  const children = React.useMemo(() => {
    const state = useWbsStore.getState();
    const nodes = previewNodes || state.nodes;
    const nextAncestors = new Set(nextAncestorKey.split('|'));
    if (parentPlacementId) return [];
    return (childIds || [])
      .filter(id => !nextAncestors.has(id))
      .map(id => nodes[id])
      .filter(n => n && !n.isArchived && (!filterProjection || filterProjection.visibleTaskIds.has(n.id)))
      .sort((a, b) => a.order - b.order);
  }, [childIds, filterProjection, parentPlacementId, previewNodes, nextAncestorKey]);

  const trackingChildren = React.useMemo(() => {
    const state = useWbsStore.getState();
    const nodes = previewNodes || state.nodes;
    const parentNode = nodes[parentId];
    const parentReference = parentPlacementId
      ? trackingReferences.find(reference => reference.id === parentPlacementId)
      : null;
    const effectiveBoardId = parentReference?.boardId || parentNode?.boardId;
    return trackingReferences
      .filter(reference => !reference.removedAt
        && reference.boardId === effectiveBoardId
        && reference.parentPlacementId === effectiveParentPlacementId
        && (!filterProjection || filterProjection.visibleTaskIds.has(reference.taskId)))
      .map(reference => ({ reference, task: nodes[reference.taskId] }))
      .filter((row): row is { reference: typeof trackingReferences[number]; task: TaskNode } => Boolean(row.task));
  }, [effectiveParentPlacementId, filterProjection, parentId, parentPlacementId, previewNodes, trackingReferences]);
  const renderRows = React.useMemo(() => buildTaskPlacementTreeRows({
    primaryTasks: parentPlacementId ? [] : children,
    trackingReferences: trackingChildren.map(row => row.reference),
    tasksById: previewNodes || useWbsStore.getState().nodes,
    parentPlacementId: effectiveParentPlacementId,
  }), [children, effectiveParentPlacementId, parentPlacementId, previewNodes, trackingChildren]);

  // 無子節點則不渲染
  if (isRecursiveParent || renderRows.length === 0) return null;

  return (
    <div className={depth === 0 ? 'kanban-checklist-root' : undefined}>
      <TaskPlacementTree rows={renderRows}>
        {row => (
          <TaskChecklistRow
            child={row.task}
            hasNextSibling={row.placementId !== renderRows[renderRows.length - 1].placementId}
            trackingReference={row.reference}
            depth={depth}
            previewNodes={previewNodes}
            previewParentIndex={previewParentIndex}
            ancestorIds={nextAncestorIds}
            ancestorPlacementIds={[...ancestorPlacementIds, effectiveParentPlacementId]}
            filterProjection={filterProjection}
            hostAdapter={hostAdapter}
          />
        )}
      </TaskPlacementTree>
    </div>
  );
};
