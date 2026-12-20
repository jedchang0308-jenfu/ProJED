import { GoalTaskWidthHandle } from './GoalTaskWidthHandle';
import { changedAssignmentFields } from '../utils/taskAssignments';
import { dateEdit, dateIssue, durationOf } from '../utils/taskDateEdit';
import React from 'react';
import dayjs from 'dayjs';
import { closestCorners, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ChevronLeft, Link, Loader2, Lock, X } from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import useAuthStore from '../store/useAuthStore';
import { useWbsStore } from '../store/useWbsStore';
import { selectTaskFilterResultError, useTaskFilterStore } from '../store/useTaskFilterStore';
import { useMemberStore } from '../store/useMemberStore';
import { useTagStore } from '../store/useTagStore';
import useRecordStore, { createRecordScopeKey } from '../store/useRecordStore';
import { projectTaskFilterResults } from '../features/taskFilters';
import { buildGoalTaskRows, type GoalTaskRow } from '../features/goalMode/taskRows';
import { normalizeManualTaskStatus } from '../utils/taskStatus';
import { getNodeTags } from '../utils/tags';
import { isTaskPrimaryActionTarget, prepareNewTaskNaming } from '../utils/taskInteractions';
import { createBlankTaskNode } from '../features/taskCreation/createBlankTaskNode';
import { createOrderedBoardTask } from '../features/taskCreation/boardTaskOrderActions';
import {
  projectMeetingTaskQuickNotesByTask,
  type MeetingTaskQuickNoteProjection,
} from '../utils/meetingTaskQuickNotes';
import {
  buildGoalSparseProjection,
  type GoalOwnedCell,
  type GoalProjectionRow,
} from '../features/goalMode/projection';
import {
  buildGoalHierarchyDecorations,
  type GoalHierarchyDecoration,
} from '../features/goalMode/hierarchyPresentation';
import type { TaskNode, TaskStatus } from '../types';
import { taskStatusTitleClass } from './ui/taskStatusStyles';
import { TaskListNameRow } from './Wbs/TaskListNameRow';
import { taskViewFrameClassName } from './ui/compactTokens';
import MeetingQuickNoteRows from './TaskNotes/MeetingQuickNoteRows';
import { TaskDragPresenter } from './Wbs/taskDrag/TaskDragPresenter';
import { useTaskDragSession } from './Wbs/taskDrag/useTaskDragSession';
import { MobileTaskActionContext } from './Wbs/mobileTaskActionContext';
import { useTaskPlacementController } from './Wbs/useTaskPlacementController';
import { useTableDependencySelection } from './Wbs/useTableDependencySelection';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import { useDragSensors } from '../hooks/useDragSensors';
import { buildTaskFilterNodesWithTrackingReferences, primaryPlacementId } from '../features/taskTracking/model';
import type { TaskTrackingReference } from '../features/taskTracking/types';
import DesktopTaskDragHost from './Wbs/taskDrag/DesktopTaskDragHost';
import { DesktopTaskInsertionIndicator } from './Wbs/taskDrag/DesktopTaskDragLayer';
import GoalHierarchyGuides from './Wbs/GoalHierarchyGuides';
import { commitPrimaryDesktopTaskDrag } from './Wbs/taskDrag/taskDragCommit';
import {
  advanceTaskChildIntent,
  getTaskChildIntentRemainingMs,
  type TaskChildIntentSnapshot,
} from './Wbs/taskDrag/taskChildDropTarget';
import {
  resolveGoalDropPosition,
  resolveGoalChildEntryWindow,
  resolveGoalTaskRowDropGeometry,
  type GoalDropGeometry,
  type GoalTaskRect,
} from './Wbs/taskDrag/goalDesktopTaskDragAdapter';
import TaskAssignmentPicker, { type TaskAssignmentOption } from './TaskAssignmentPicker';
import { TagChip } from './Tags/TagChip';
import { useGoalCellSession } from './goalCellSession';
import { getTaskDetailNotesWithCanonicalPurpose, getTaskPurposeText, taskNoteToPlainText } from '../utils/taskNoteRichContent';
import {
  hydrateAccountLayoutPreferences,
  persistAccountLayoutPreferences,
} from '../services/accountPreferencesService';

const TaskDetailNoteEditor = React.lazy(() => import('./TaskNotes/TaskDetailNoteEditor'));

type GoalViewProps = {
  boardId: string;
};

type TableDependencySelection = ReturnType<typeof useTableDependencySelection>;

const formatGoalDateDisplay = (value?: string | null) => {
  if (!value || !dayjs(value).isValid()) return '';
  const date = dayjs(value);
  return date.year() === dayjs().year() ? date.format('MM/DD') : date.format('YYYY/MM/DD');
};

function GoalDateDependency({ task, side, dependency, canSelect, activeDependencyId, onDependencyHover, onNavigateDependency }: {
  task: TaskNode;
  side: 'start' | 'end';
  dependency: TableDependencySelection;
  canSelect: boolean;
  activeDependencyId: string | null;
  onDependencyHover: (dependencyId: string | null) => void;
  onNavigateDependency: (dependencyId: string, role: 'active' | 'passive') => void;
}) {
  const { selection, showMarkers, markers, selectTarget } = dependency;
  if (selection && canSelect) {
    const label = `${task.title || '未命名任務'}的${side === 'start' ? '開始日期' : '結束日期'}`;
    const isSelectedEndpoint = selection.id === task.id && selection.side === side;
    const selectedDate = side === 'start' ? task.startDate : task.endDate;
    const selectedDateLabel = formatGoalDateDisplay(selectedDate) || '未設定';
    return (
      <button
        type="button"
        className={`absolute inset-0 flex items-center justify-end gap-1 rounded-sm border px-1 text-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 ${isSelectedEndpoint ? 'border-amber-500 bg-amber-100 font-semibold' : 'border-dashed border-amber-400 hover:bg-amber-100/50 focus-visible:bg-amber-100/50'}`}
        aria-label={isSelectedEndpoint ? `目前設定端點：${label}，${selectedDateLabel}；再次點選可取消` : `選取${label}`}
        aria-pressed={isSelectedEndpoint}
        title={isSelectedEndpoint ? `目前設定：${selectedDateLabel}（再次點選可取消）` : `選取${label}作為依賴目標`}
        onClick={() => void selectTarget(task.id, side, task.title)}
      >
        {isSelectedEndpoint ? (
          <>
            <span className="shrink-0 rounded bg-amber-500 px-1 text-[9px] leading-4 text-white">來源</span>
            <span className="truncate text-[10px] tabular-nums">{selectedDateLabel}</span>
          </>
        ) : <Link size={12} />}
      </button>
    );
  }
  const dateMarkers = markers[`${task.id}_${side}`]?.filter(marker => !marker.isSelf || marker.role === 'passive');
  if (!dateMarkers?.length) return null;
  return (
    <span className="flex shrink-0 flex-nowrap items-center gap-0.5 whitespace-nowrap" data-goal-dependency-markers="true">
      {dateMarkers.map(marker => {
        const isHighlighted = activeDependencyId === marker.id;
        const description = marker.isSelf ? '工期' : marker.role === 'active' ? '主動驅動' : '被動跟隨';
        return (
          <button
            key={`${marker.id}-${marker.role}`}
            type="button"
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded px-0.5 text-[9px] leading-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${isHighlighted ? 'bg-primary text-white ring-2 ring-primary/40' : showMarkers ? marker.role === 'active' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700' : 'text-amber-600 hover:bg-amber-100'}`}
            title={`${description}；點擊定位另一端`}
            aria-label={`依賴關係 ${marker.label}，${description}；點擊定位另一端`}
            data-goal-dependency-marker="true"
            data-goal-dependency-marker-id={marker.id}
            data-goal-dependency-role={marker.role}
            onPointerEnter={event => { if (event.pointerType === 'mouse') onDependencyHover(marker.id); }}
            onPointerLeave={event => { if (event.pointerType === 'mouse') onDependencyHover(null); }}
            onFocus={() => onDependencyHover(marker.id)}
            onBlur={() => onDependencyHover(null)}
            onClick={() => onNavigateDependency(marker.id, marker.role)}
          >
            {showMarkers ? marker.isSelf ? `${marker.offset ?? 0} 天` : marker.label : <Link size={9} />}
          </button>
        );
      })}
    </span>
  );
}

const GOAL_CONTENT_ROW_HEIGHT_PX = 32;
const GOAL_CONTENT_LINE_HEIGHT_PX = 20;
const GOAL_CONTENT_EDGE_HIT_PX = 12;
const GOAL_TASK_COLUMN_WIDTH_PX = 252;
const GOAL_CONTENT_COLUMN_MIN_WIDTH_PX = 220;
const GOAL_COLLAPSED_COLUMN_WIDTH_PX = 22.4;
const GOAL_PLANNING_WIDTHS = {
  owner: 144,
  status: 72,
  start: 112,
  end: 112,
  duration: 96,
} as const;
const GOAL_STATUS_SELECT_CLASS = 'h-7 w-full appearance-none border-0 bg-transparent px-1 py-0 text-center text-[11px] font-semibold outline-none transition-colors focus-visible:rounded-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary/50';
const GOAL_DATE_INPUT_CLASS = 'peer block h-7 w-full min-w-0 border border-transparent bg-transparent px-1 py-0 text-xs text-slate-600 outline-none transition-colors hover:bg-slate-100/50 focus:bg-white focus-visible:border-transparent focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary/50 [&::-webkit-calendar-picker-indicator]:opacity-0 hover:[&::-webkit-calendar-picker-indicator]:opacity-100 focus:[&::-webkit-calendar-picker-indicator]:opacity-100';
const EMPTY_COLLAPSED_IDS: ReadonlySet<string> = new Set();
const EMPTY_GOAL_HIERARCHY_DECORATION: GoalHierarchyDecoration = Object.freeze({
  parentId: null,
  isLastVisibleSibling: true,
  hasVisibleChildren: false,
  ancestorTaskIds: Object.freeze([]),
  ancestorContinuations: Object.freeze([]),
  eligibleDescendantCount: 0,
});

const safeTaskDomId = (taskId: string) => `goal-task-${Array.from(taskId)
  .map(character => character.codePointAt(0)?.toString(16) || '0')
  .join('-')}`;

type GoalCellColumn = 'description' | 'meeting';
type GoalContentScope = 'active' | 'descendant';
type GoalColumnKey = 'description' | 'meeting' | 'owner' | 'status' | 'start-date' | 'end-date' | 'duration' | 'notes';

const GOAL_COLUMN_LABELS: Record<GoalColumnKey, string> = {
  description: '任務目的',
  meeting: '會議紀錄',
  owner: '負責人',
  status: '狀態',
  'start-date': '開始日期',
  'end-date': '結束日期',
  duration: '工期(天)',
  notes: '備註',
};

const normalizeGoalCollapsedColumns = (value: unknown): Set<GoalColumnKey> => {
  if (!Array.isArray(value)) return new Set();
  const allowed = new Set<GoalColumnKey>(['description', 'meeting', 'owner', 'status', 'start-date', 'end-date', 'duration', 'notes']);
  return new Set(value.filter((column): column is GoalColumnKey => typeof column === 'string' && allowed.has(column as GoalColumnKey)));
};

const GoalColumnHeader: React.FC<{
  id: string;
  column: GoalColumnKey;
  label?: string;
  collapsed: boolean;
  onToggle: () => void;
  className: string;
  collapsedClassName?: string;
  override?: { label: string; hint: string; control: React.ReactNode };
  hint?: string;
}> = ({ id, column, label = GOAL_COLUMN_LABELS[column], collapsed, onToggle, className, collapsedClassName = 'w-[22.4px] min-w-[22.4px] px-0 text-center', override, hint }) => (
  <th
    id={id}
    scope="col"
    className={`${className} ${collapsed ? collapsedClassName : ''}`}
    data-goal-column-header={column}
    title={override?.hint ?? hint}
  >
    <span className={`flex w-full min-w-0 items-center ${collapsed ? 'justify-center' : 'justify-between gap-1'}`}>
      <span className={collapsed ? 'sr-only' : 'min-w-0 truncate leading-tight'} data-goal-column-label={column}>{override?.label ?? label}</span>
      {override ? <>
        <span className="sr-only" role="status">{override.hint}</span>
        {override.control}
      </> : <button
        type="button"
        className={`group inline-grid ${collapsed ? 'h-5 w-5' : 'h-6 w-6'} shrink-0 place-items-center rounded-md text-slate-400 transition-transform duration-150 ease-out hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 focus-visible:ring-offset-1 focus-visible:ring-offset-surface-panel active:scale-95 motion-reduce:transform-none motion-reduce:transition-none`}
        aria-label={collapsed ? `展開${label}欄` : `收合${label}欄`}
        aria-expanded={!collapsed}
        title={collapsed ? `展開${label}欄` : `收合${label}欄`}
        data-goal-column-toggle={column}
        data-goal-column-toggle-state={collapsed ? 'collapsed' : 'expanded'}
        data-goal-description-column-toggle={column === 'description' ? 'true' : undefined}
        onClick={onToggle}
      >
        <span
          className={`grid ${collapsed ? 'h-4 w-4 rounded-[4px]' : 'h-[18px] w-[18px] rounded-[5px]'} place-items-center border transition-[color,background-color,border-color,box-shadow] duration-150 ease-out group-hover:border-primary/30 group-hover:bg-white group-hover:text-primary group-hover:shadow-sm motion-reduce:transition-none ${collapsed
            ? 'border-primary/25 bg-primary/10 text-primary shadow-[0_1px_2px_rgb(79_70_229/0.10)]'
            : 'border-slate-300/70 bg-white/70 text-slate-400 shadow-[0_1px_1px_rgb(15_23_42/0.04)]'
          }`}
          data-goal-column-toggle-glyph="true"
          aria-hidden="true"
        >
          <ChevronLeft
            size={11}
            strokeWidth={2.25}
            className={`transition-transform duration-150 ease-out motion-reduce:transition-none ${collapsed ? 'rotate-180' : ''}`}
          />
        </span>
      </button>}
    </span>
  </th>
);

const OwnedCell: React.FC<{
  cell: GoalOwnedCell<string>;
  column: GoalCellColumn;
  ownerTaskId?: string;
  className?: string;
  children?: React.ReactNode;
  headers?: string;
  ownerAttribute?: string;
  activeScope?: GoalContentScope;
  selected: boolean;
  expanded: boolean;
  lineAlignedScroll?: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onHierarchyScopeChange: (taskId: string | null) => void;
  onToggleExpanded: () => void;
  onOpenMenu: (event: React.MouseEvent<HTMLTableCellElement> | React.KeyboardEvent<HTMLTableCellElement>) => void;
  'data-goal-column'?: string;
}> = ({ cell, column, ownerTaskId, className, children, headers, ownerAttribute, activeScope, selected, expanded, lineAlignedScroll = false, canEdit, onSelect, onHierarchyScopeChange, onToggleExpanded, onOpenMenu, 'data-goal-column': dataGoalColumn }) => {
  const goalSession = useGoalCellSession();
  const isDescriptionOwner = column === 'description' && cell.kind === 'owner' && Boolean(ownerTaskId);
  const isSessionCell = Boolean(ownerTaskId && goalSession.isCellActive(ownerTaskId, column));
  const canFillPurpose = isDescriptionOwner && canEdit && cell.kind === 'owner' && !cell.value && !isSessionCell;
  const beginPurposeEdit = () => {
    const node = ownerTaskId && useWbsStore.getState().nodes[ownerTaskId];
    if (node) goalSession.beginEditing(node);
  };
  const draftNote = isSessionCell ? goalSession.session.draftNote : null;
  const isEditorVisible = isDescriptionOwner && isSessionCell && Boolean(draftNote);
  const cellLabel = column === 'description' ? '任務目的' : '會議紀錄';
  const cellKey = ownerTaskId ? `${column}:${ownerTaskId}` : undefined;
  const content = children ?? (cell.kind === 'owner' ? cell.value : null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  // Keep the meeting history viewport scrollable, but round its height down
  // to a complete text-line boundary so the last visible glyph is never cut
  // halfway by the rowSpan edge.
  const lineAlignedViewportHeight = cell.kind === 'owner' && lineAlignedScroll
    ? Math.max(GOAL_CONTENT_LINE_HEIGHT_PX, Math.floor((cell.rowSpan * GOAL_CONTENT_ROW_HEIGHT_PX) / GOAL_CONTENT_LINE_HEIGHT_PX) * GOAL_CONTENT_LINE_HEIGHT_PX)
    : null;
  React.useLayoutEffect(() => {
    if (!lineAlignedScroll || expanded || cell.kind !== 'owner') return undefined;
    const contentElement = contentRef.current;
    if (!contentElement) return undefined;
    const syncClippedRows = () => {
      const viewport = contentElement.getBoundingClientRect();
      contentElement.querySelectorAll<HTMLElement>('[data-task-meeting-quick-note-row]').forEach(row => {
        const rect = row.getBoundingClientRect();
        const intersectsViewport = rect.bottom > viewport.top + 0.5 && rect.top < viewport.bottom - 0.5;
        const fullyVisible = rect.top >= viewport.top - 0.5 && rect.bottom <= viewport.bottom + 0.5;
        row.setAttribute('data-goal-content-row-clipped', intersectsViewport && !fullyVisible ? 'true' : 'false');
      });
    };
    syncClippedRows();
    contentElement.addEventListener('scroll', syncClippedRows, { passive: true });
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncClippedRows);
    resizeObserver?.observe(contentElement);
    return () => {
      contentElement.removeEventListener('scroll', syncClippedRows);
      resizeObserver?.disconnect();
    };
  }, [cell.kind, content, expanded, lineAlignedScroll]);
  React.useEffect(() => {
    if (!isEditorVisible || !cellKey) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const editor = Array.from(document.querySelectorAll<HTMLElement>('[data-goal-cell-key]'))
        .find(element => element.dataset.goalCellKey === cellKey)
        ?.querySelector<HTMLElement>('[contenteditable="true"]');
      editor?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [cellKey, isEditorVisible]);
  if (cell.kind === 'covered') return null;
  const handleDoubleClick = (event: React.MouseEvent<HTMLTableCellElement>) => {
    if (cell.kind !== 'owner' || isSessionCell) return;
    if (isDescriptionOwner) {
      event.preventDefault();
      onToggleExpanded();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientY >= rect.bottom - GOAL_CONTENT_EDGE_HIT_PX) {
      event.preventDefault();
      onToggleExpanded();
    }
  };
  const handleContentDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (cell.kind !== 'owner' || isSessionCell) return;
    if (isDescriptionOwner) {
      event.preventDefault();
      event.stopPropagation();
      onToggleExpanded();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientY < rect.bottom - GOAL_CONTENT_EDGE_HIT_PX) return;
    event.preventDefault();
    event.stopPropagation();
    onToggleExpanded();
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLTableCellElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && isSessionCell) {
      event.preventDefault();
      event.stopPropagation();
      goalSession.cancel();
      return;
    }
    if ((event.key === 'F2' || (canFillPurpose && event.key === 'Enter')) && isDescriptionOwner && canEdit && ownerTaskId) {
      event.preventDefault();
      event.stopPropagation();
      beginPurposeEdit();
      return;
    }
    if (event.shiftKey && event.key === 'F10') {
      event.preventDefault();
      event.stopPropagation();
      onOpenMenu(event);
    }
  };
  return (
    <td
      rowSpan={cell.kind === 'owner' ? cell.rowSpan : undefined}
      className={[className, canFillPurpose && 'cursor-text', selected && !isEditorVisible ? 'outline outline-2 outline-inset outline-primary/70' : ''].filter(Boolean).join(' ')}
      headers={headers}
      tabIndex={cell.kind === 'owner' ? 0 : undefined}
      aria-label={cell.kind === 'owner' ? `${cellLabel}${ownerTaskId ? `：${ownerTaskId}` : ''}` : undefined}
      data-goal-cell-key={cellKey}
      data-goal-cell-selected={selected ? 'true' : undefined}
      onClick={cell.kind === 'owner' ? () => {
        onSelect();
        if (canFillPurpose) beginPurposeEdit();
      } : undefined}
      onDoubleClick={cell.kind === 'owner' ? handleDoubleClick : undefined}
      onKeyDown={cell.kind === 'owner' ? handleKeyDown : undefined}
      data-goal-column={dataGoalColumn}
      data-goal-cell-kind={cell.kind}
      data-goal-span={cell.kind === 'owner' ? cell.rowSpan : undefined}
      data-goal-group-span={cell.kind === 'owner' && cell.rowSpan > 1 ? 'true' : undefined}
      data-goal-description-owner={dataGoalColumn === 'description' && cell.kind === 'owner' ? 'true' : undefined}
      data-goal-meeting-owner={dataGoalColumn === 'meeting' && cell.kind === 'owner' ? 'true' : undefined}
      data-goal-owner={ownerAttribute}
      data-goal-content-scope={activeScope}
      data-goal-cell-editing={isEditorVisible ? 'true' : undefined}
      onMouseEnter={cell.kind === 'owner' && ownerTaskId ? () => onHierarchyScopeChange(ownerTaskId) : undefined}
      onMouseLeave={cell.kind === 'owner' && ownerTaskId ? event => {
        if (!event.currentTarget.contains(document.activeElement)) onHierarchyScopeChange(null);
      } : undefined}
      onFocusCapture={cell.kind === 'owner' && ownerTaskId ? () => onHierarchyScopeChange(ownerTaskId) : undefined}
      onBlurCapture={cell.kind === 'owner' && ownerTaskId ? event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !event.currentTarget.matches(':hover')) {
          onHierarchyScopeChange(null);
        }
      } : undefined}
    >
      {cell.kind === 'owner' ? (
        <div
          ref={contentRef}
          className={expanded ? 'whitespace-pre-wrap break-words leading-5' : 'overflow-y-auto whitespace-pre-wrap break-words leading-5'}
          style={expanded
            ? { height: 'auto', maxHeight: 'none' }
            : lineAlignedViewportHeight
              ? { height: `${lineAlignedViewportHeight}px`, maxHeight: `${lineAlignedViewportHeight}px` }
              : { height: '100%', maxHeight: `${cell.rowSpan * GOAL_CONTENT_ROW_HEIGHT_PX}px` }}
          data-goal-content-scroll="true"
          data-goal-content-expanded={expanded ? 'true' : 'false'}
          data-goal-content-line-aligned={lineAlignedViewportHeight ? 'true' : 'false'}
          onDoubleClick={handleContentDoubleClick}
        >
          {isDescriptionOwner && !isSessionCell && !canFillPurpose && (
            <button
              type="button"
              data-purpose-toggle={expanded ? '收合' : '展開'}
              aria-label={expanded ? '收合任務目的' : '展開任務目的'}
              aria-expanded={expanded}
              onDoubleClick={event => event.stopPropagation()}
              onClick={event => {
                event.stopPropagation();
                onToggleExpanded();
                if (contentRef.current) contentRef.current.scrollTop = 0;
              }}
            />
          )}
          {isEditorVisible && draftNote ? (
            <React.Suspense fallback={<span data-goal-cell-editor-fallback="true">{draftNote.content}</span>}>
              <TaskDetailNoteEditor
                key={`${ownerTaskId}:${goalSession.session.attemptId || 'editing'}`}
                variant="cell"
                taskId={ownerTaskId || ''}
                note={draftNote}
                canEdit={canEdit && goalSession.session.status !== 'saving' && goalSession.session.status !== 'unknown'}
                onUpdate={goalSession.updateDraft}
                onCommit={goalSession.commit}
                onCancel={goalSession.cancel}
              />
            </React.Suspense>
          ) : content}
          {isSessionCell && goalSession.session.status === 'saving' ? <span className="mt-1 block text-[11px] text-slate-400" role="status" data-goal-cell-saving="true"><span className="projet-wait">儲存中…</span></span> : null}
          {isSessionCell && goalSession.session.status === 'unknown' ? <span className="mt-1 block text-[11px] text-amber-700" role="status" data-goal-cell-unknown="true">儲存結果未確認</span> : null}
          {isSessionCell && goalSession.session.status === 'error' ? (
            <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-red-600" role="alert" data-goal-cell-save-error="true">
              <span>{goalSession.session.error || '儲存失敗'}</span>
              <button type="button" className="font-semibold underline" onClick={goalSession.retry}>重試</button>
            </span>
          ) : null}
        </div>
      ) : content}
    </td>
  );
};

const GoalCellActionMenu: React.FC<{
  taskId: string;
  column: GoalCellColumn;
  expanded: boolean;
  canEdit: boolean;
  x: number;
  y: number;
  onEdit: () => void;
  onToggleExpanded: () => void;
  onClose: () => void;
}> = ({ taskId, column, expanded, canEdit, x, y, onEdit, onToggleExpanded, onClose }) => {
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`${column === 'description' ? '任務目的' : '會議紀錄'}操作`}
      className="fixed z-[60] min-w-36 border border-slate-200 bg-white py-1 text-xs shadow-lg"
      style={{ left: Math.max(8, x), top: Math.max(8, y) }}
      data-goal-cell-menu="true"
      data-goal-cell-menu-task-id={taskId}
    >
      {column === 'description' && canEdit ? (
        <button type="button" role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none" onClick={() => { onEdit(); onClose(); }}>
          編輯內容
        </button>
      ) : null}
      <button type="button" role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none" onClick={() => { onToggleExpanded(); onClose(); }}>
        {expanded ? '收合內容' : '展開全部內容'}
      </button>
    </div>
  );
};

const GoalRow: React.FC<{
  row: GoalProjectionRow;
  node: GoalTaskRow;
  hasChildren: boolean;
  dependency: TableDependencySelection;
  activeDependencyId: string | null;
  onDependencyHover: (dependencyId: string | null) => void;
  onNavigateDependency: (dependencyId: string, role: 'active' | 'passive') => void;
  collapsed: boolean;
  onToggle: () => void;
  showMeetingColumn: boolean;
  notes: readonly { id: string; title: string; content: string }[];
  showNoteTitles: boolean;
  collapsedColumns: ReadonlySet<GoalColumnKey>;
  meetingStatus: 'ready' | 'loading' | 'error' | 'partial' | 'empty';
  isFirstRow: boolean;
  onRetryMeeting: () => void;
  meetingEntries: readonly MeetingTaskQuickNoteProjection[];
  assigneeOptions: TaskAssignmentOption[];
  membersLoading: boolean;
  showStartDate: boolean;
  showTags: boolean;
  hierarchyDecoration: GoalHierarchyDecoration;
  activeHierarchyScopeId: string | null;
  childDropCandidate: boolean;
  childDropTarget: boolean;
  activeDescriptionScope?: GoalContentScope;
  activeMeetingScope?: GoalContentScope;
  onHierarchyScopeChange: (taskId: string | null) => void;
  selectedCellKey: string | null;
  cellExpansionOverrides: ReadonlySet<string>;
  onSelectCell: (key: string) => void;
  onToggleCell: (key: string) => void;
  onOpenCellMenu: (key: string, column: GoalCellColumn, taskId: string, event: React.MouseEvent<HTMLTableCellElement> | React.KeyboardEvent<HTMLTableCellElement>) => void;
}> = ({
  row,
  node,
  hasChildren,
  dependency,
  activeDependencyId,
  onDependencyHover,
  onNavigateDependency,
  collapsed,
  onToggle,
  showMeetingColumn,
  notes,
  showNoteTitles,
  collapsedColumns,
  meetingStatus,
  isFirstRow,
  onRetryMeeting,
  meetingEntries,
  assigneeOptions,
  membersLoading,
  showStartDate,
  showTags,
  hierarchyDecoration,
  activeHierarchyScopeId,
  childDropCandidate,
  childDropTarget,
  activeDescriptionScope,
  activeMeetingScope,
  onHierarchyScopeChange,
  selectedCellKey,
  cellExpansionOverrides,
  onSelectCell,
  onToggleCell,
  onOpenCellMenu,
}) => {
  const descriptionColumnCollapsed = collapsedColumns.has('description');
  const meetingColumnCollapsed = collapsedColumns.has('meeting');
  const ownerColumnCollapsed = collapsedColumns.has('owner');
  const statusColumnCollapsed = collapsedColumns.has('status');
  const startDateColumnCollapsed = collapsedColumns.has('start-date');
  const endDateColumnCollapsed = collapsedColumns.has('end-date');
  const durationColumnCollapsed = collapsedColumns.has('duration');
  const dependencies = useWbsStore(state => state.dependencies);
  const getNodeLockStatus = useWbsStore(state => state.getNodeLockStatus);
  const updateNode = useWbsStore(state => state.updateNode);
  const tags = useTagStore(state => state.tags);
  const nodeTags = getNodeTags(node, tags);
  const [localStartDate, setLocalStartDate] = React.useState(node.startDate || '');
  const [localEndDate, setLocalEndDate] = React.useState(node.endDate || '');
  const placementController = useTaskPlacementController({
    task: node,
    reference: node.reference,
    surfaceId: 'goal.row',
    sortableType: 'goal-row',
    sourceKind: 'wbs-list-row',
    origin: 'mode-primary',
    interactionDisabled: Boolean(dependency.selection),
  });
  const { interactionBinding, permissions, sortable } = placementController;
  const { attributes, listeners, setNodeRef, isDragging } = sortable;
  const { onKeyDown: sortableKeyDown, ...pointerDragListeners } = listeners ?? {};
  const lockStatus = getNodeLockStatus(node.id, dependencies);
  const isEndDateEffectivelyLocked = lockStatus.endLocked || Boolean(node.isDurationLocked);
  const isStartDateReadOnly = !permissions.canEditTask || lockStatus.startLocked;
  const isEndDateReadOnly = !permissions.canEditTask || isEndDateEffectivelyLocked;
  const isDueToday = node.status !== 'completed'
    && Boolean(localEndDate)
    && dayjs(localEndDate).isSame(dayjs(), 'day');

  React.useEffect(() => {
    setLocalStartDate(node.startDate || '');
    setLocalEndDate(node.endDate || '');
  }, [node.startDate, node.endDate]);

  const dates = { ...node, startDate: localStartDate, endDate: localEndDate };
  const durationDays = durationOf(dates);
  const applyDates = (patch: Pick<TaskNode, 'startDate' | 'endDate' | 'isDurationLocked'>) => {
    if (!permissions.canEditTask) return;
    const issue = dateIssue(dates, patch, useWbsStore.getState(), lockStatus);
    if (issue) { alert(issue); return; }
    if ('startDate' in patch) setLocalStartDate(patch.startDate ?? '');
    if ('endDate' in patch) setLocalEndDate(patch.endDate ?? '');
    updateNode(node.id, patch);
  };
  const handleStartDateChange = (event: React.ChangeEvent<HTMLInputElement>) =>
    applyDates(dateEdit(dates, 'startDate', event.target.value));
  const handleEndDateChange = (event: React.ChangeEvent<HTMLInputElement>) =>
    applyDates(dateEdit(dates, 'endDate', event.target.value));
  const handleDurationChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const days = event.target.valueAsNumber;
    if (!Number.isInteger(days) || days < 0) return;
    if (!localStartDate) { alert('請先設定開始日期，再修改工期。'); return; }
    applyDates({ endDate: dayjs(localStartDate).add(days, 'day').format('YYYY-MM-DD') });
  };

  const descriptionCell = row.descriptionCell.kind === 'empty' && !node.reference && permissions.canEditTask
    ? { kind: 'owner' as const, rowSpan: 1, value: '' }
    : row.descriptionCell;
  const dndStyle = {
    position: 'relative' as const,
    zIndex: isDragging ? 40 : 1,
  };
  const hierarchyScope = activeHierarchyScopeId === node.rowId
    ? 'parent'
    : activeHierarchyScopeId && hierarchyDecoration.ancestorTaskIds.includes(activeHierarchyScopeId)
      ? 'descendant'
      : undefined;
  const hierarchyInteractionProps = {
    ...placementController.activationProps,
    ...attributes,
    'aria-disabled': dependency.selection ? true : undefined,
    ...pointerDragListeners,
    ...placementController.taskGesture.handlers,
    'data-task-touch-gesture-surface': 'true',
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === ' ' && event.shiftKey) sortableKeyDown?.(event);
      else placementController.activationProps.onKeyDown(event);
    },
    onClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (isDragging || isTaskPrimaryActionTarget(event.target)) return;
      void interactionBinding.dispatch('pointer.primary');
    },
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      void interactionBinding.openMenu({ x: event.clientX, y: event.clientY });
    },
    onMouseEnter: () => {
      onHierarchyScopeChange(node.rowId);
    },
    onMouseLeave: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(document.activeElement)) onHierarchyScopeChange(null);
    },
    onFocusCapture: () => {
      onHierarchyScopeChange(node.rowId);
    },
    onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !event.currentTarget.matches(':hover')) {
        onHierarchyScopeChange(null);
      }
    },
    'data-goal-task-id': node.id,
    'aria-keyshortcuts': sortableKeyDown ? 'Shift+Space' : undefined,
    'data-task-drag-surface': 'true',
    'data-task-drag-surface-kind': 'goal-row',
  } as React.HTMLAttributes<HTMLDivElement>;

  return (
    <tr
      ref={setNodeRef}
      style={dndStyle}
      className={isDragging ? 'opacity-50' : ''}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
        void interactionBinding.openMenu({ x: event.clientX, y: event.clientY });
      }}
      onMouseEnter={() => onHierarchyScopeChange(node.rowId)}
      onMouseLeave={event => {
        if (!event.currentTarget.contains(document.activeElement)) onHierarchyScopeChange(null);
      }}
      onFocusCapture={() => onHierarchyScopeChange(node.rowId)}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !event.currentTarget.matches(':hover')) {
          onHierarchyScopeChange(null);
        }
      }}
      data-goal-task-row="true"
      data-mobile-drop-target={node.id}
      data-task-drop-surface-kind="kanban-card"
      data-touch-active={placementController.taskGesture.isActive || undefined}
      data-goal-task-row-id={node.rowId}
      data-task-placement-kind={node.reference ? 'tracking-reference' : 'primary'}
      data-task-placement-id={placementController.placementId}
      data-goal-level={node.level}
      data-goal-hierarchy-last-sibling={hierarchyDecoration.isLastVisibleSibling ? 'true' : 'false'}
      data-goal-hierarchy-scope={hierarchyScope}
      data-goal-child-drop-candidate={childDropCandidate ? 'true' : undefined}
      data-goal-child-drop-target={childDropTarget ? 'true' : undefined}
      data-task-id={node.id}
      data-task-drag-surface="true"
      data-task-drag-surface-kind="goal-row"
    >
      <th
        scope="row"
        id={safeTaskDomId(node.rowId)}
        className="relative sticky left-0 z-[2] border-r border-t-0 border-slate-200 bg-white py-0 align-middle text-left font-normal pl-[10px] pr-0"
        data-goal-task-cell="true"
        data-goal-task-cell-located={hierarchyScope}
      >
        <TaskListNameRow
          task={node}
          rowId={node.rowId}
          isTrackingReference={Boolean(node.reference)}
          hasChildren={hasChildren}
          collapsed={collapsed}
          onToggle={onToggle}
          surface="goal"
          decoration={hierarchyDecoration}
          activeScopeId={activeHierarchyScopeId}
          containerProps={hierarchyInteractionProps}
        >
          {showTags && nodeTags.length > 0 ? (
            <div className="hidden max-w-[150px] shrink-0 gap-1 xl:flex" data-goal-task-tags="true">
              {nodeTags.slice(0, 2).map(tag => <TagChip key={tag.id} tag={tag} compact />)}
            </div>
          ) : null}
        </TaskListNameRow>
      </th>
      {!descriptionColumnCollapsed ? (
        <OwnedCell cell={descriptionCell} column="description" ownerTaskId={descriptionCell.kind === 'owner' ? node.id : undefined} headers={`goal-column-description ${safeTaskDomId(node.rowId)}`} ownerAttribute={descriptionCell.kind === 'owner' ? node.id : undefined} activeScope={activeDescriptionScope} className="max-w-[360px] border-r border-slate-200 px-3 py-0 align-top text-xs text-slate-600" selected={selectedCellKey === `description:${node.rowId}`} expanded={!cellExpansionOverrides.has(`description:${node.rowId}`)} canEdit={permissions.canEditTask} onSelect={() => onSelectCell(`description:${node.rowId}`)} onHierarchyScopeChange={onHierarchyScopeChange} onToggleExpanded={() => onToggleCell(`description:${node.rowId}`)} onOpenMenu={event => onOpenCellMenu(`description:${node.rowId}`, 'description', node.id, event)} data-goal-column="description">
          {descriptionCell.kind === 'owner' ? descriptionCell.value : ''}
        </OwnedCell>
      ) : (
        <td
          className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0"
          data-goal-column="description"
          data-goal-column-collapsed="true"
          data-goal-description-column-collapsed="true"
          aria-hidden="true"
        />
      )}
      {showMeetingColumn && !meetingColumnCollapsed ? (
        <OwnedCell cell={row.meetingCell} column="meeting" ownerTaskId={row.meetingCell.kind === 'owner' ? node.id : undefined} headers={`goal-column-meeting ${safeTaskDomId(node.rowId)}`} ownerAttribute={row.meetingCell.kind === 'owner' ? node.id : undefined} activeScope={activeMeetingScope} className="max-w-[380px] border-r border-slate-200 px-3 py-0 align-top text-xs text-slate-600" selected={selectedCellKey === `meeting:${node.rowId}`} expanded={cellExpansionOverrides.has(`meeting:${node.rowId}`)} lineAlignedScroll canEdit={false} onSelect={() => onSelectCell(`meeting:${node.rowId}`)} onHierarchyScopeChange={onHierarchyScopeChange} onToggleExpanded={() => onToggleCell(`meeting:${node.rowId}`)} onOpenMenu={event => onOpenCellMenu(`meeting:${node.rowId}`, 'meeting', node.id, event)} data-goal-column="meeting">
          {isFirstRow && meetingStatus === 'partial' ? <span role="status" data-goal-record-warning="partial" className="block text-amber-700">部分會議紀錄無法辨識，已略過。</span> : null}
          {row.meetingCell.kind === 'owner' ? <MeetingQuickNoteRows entries={meetingEntries} /> : isFirstRow && meetingStatus === 'loading' ? <span className="inline-flex items-center gap-1 text-slate-400"><Loader2 size={12} className="animate-spin" />載入中…</span> : isFirstRow && meetingStatus === 'error' ? <span role="alert" className="inline-flex flex-wrap items-center gap-2 text-red-600">紀錄載入失敗<button type="button" onClick={onRetryMeeting} className="font-semibold underline">重試</button></span> : null}
        </OwnedCell>
      ) : showMeetingColumn && meetingColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="meeting" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : null}
      {ownerColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="owner" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : (
      <td className="border-l border-slate-200/70 px-1 py-0 align-middle" data-goal-column="owner" data-goal-planning-control="assignee">
        <TaskAssignmentPicker
          node={node}
          options={assigneeOptions}
          membersLoading={membersLoading}
          disabled={!permissions.canAssignTask}
          compact
          fullSummary
          portal
          showIcon={false}
          triggerVariant="quiet"
          onChange={(primaryIds, collaboratorIds) => {
            if (!permissions.canAssignTask) return;
            updateNode(node.id, { ...changedAssignmentFields(node, primaryIds, collaboratorIds), updatedAt: Date.now(), });
          }}
        />
      </td>
      )}
      {statusColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="status" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : (
      <td className="whitespace-nowrap px-1 py-0 align-middle" data-goal-column="status" data-goal-planning-control="status">
        <select
          value={normalizeManualTaskStatus(node.status)}
          onChange={event => {
            event.stopPropagation();
            if (permissions.canEditTask) updateNode(node.id, { status: event.target.value as TaskStatus });
          }}
          disabled={!permissions.canEditTask}
          className={`${GOAL_STATUS_SELECT_CLASS} ${taskStatusTitleClass[node.status]}`}
          title="修改狀態"
          aria-label={`修改「${node.title || '未命名任務'}」狀態`}
        >
          <option value="todo">待辦</option>
          <option value="in_progress">進行中</option>
          <option value="onhold">暫緩</option>
          <option value="completed">完成</option>
        </select>
      </td>
      )}
      {showStartDate && !startDateColumnCollapsed ? (
        <td className="relative min-w-0 px-1 py-0 align-middle" data-goal-column="start-date" data-goal-planning-control="start-date">
          <div className="relative flex min-w-0 items-center gap-1">
            <input
              type="date"
              value={localStartDate}
              onChange={handleStartDateChange}
              readOnly={isStartDateReadOnly || Boolean(dependency.selection)}
              className={`${GOAL_DATE_INPUT_CLASS} flex-1 text-transparent [-webkit-text-fill-color:transparent] ${isStartDateReadOnly ? 'pointer-events-none cursor-not-allowed' : ''}`}
              title={lockStatus.startLocked ? '此日期受依賴關係鎖定，請至甘特圖追蹤' : ''}
              aria-label={`修改「${node.title || '未命名任務'}」開始日期`}
            />
            <span aria-hidden="true" className={`pointer-events-none absolute left-1 right-7 top-1/2 -translate-y-1/2 truncate text-xs ${isStartDateReadOnly ? 'text-slate-500' : 'text-slate-600'}`}>
              {formatGoalDateDisplay(localStartDate) || '年/月/日'}
            </span>
            {isStartDateReadOnly ? <Lock size={11} className="pointer-events-none shrink-0 text-slate-400" aria-hidden="true" /> : null}
            <GoalDateDependency task={node} side="start" dependency={dependency} canSelect={permissions.canCreateDependency} activeDependencyId={activeDependencyId} onDependencyHover={onDependencyHover} onNavigateDependency={onNavigateDependency} />
          </div>
        </td>
      ) : showStartDate && startDateColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="start-date" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : null}
      {endDateColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="end-date" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : (
      <td className="relative min-w-0 px-1 py-0 align-middle" data-goal-column="end-date" data-goal-planning-control="end-date">
        <div className="relative flex min-w-0 items-center gap-1">
          <input
            type="date"
            value={localEndDate}
            onChange={handleEndDateChange}
            readOnly={isEndDateReadOnly || Boolean(dependency.selection)}
            className={`${GOAL_DATE_INPUT_CLASS} flex-1 text-transparent [-webkit-text-fill-color:transparent] ${lockStatus.endLocked ? 'pointer-events-none cursor-not-allowed' : ''}`}
            title={isEndDateEffectivelyLocked ? (node.isDurationLocked ? '因工期鎖定，請調整開始日期或修改工期' : '此日期受依賴關係鎖定，請至甘特圖追蹤') : ''}
            aria-label={`修改「${node.title || '未命名任務'}」結束日期`}
          />
          <span aria-hidden="true" className={`pointer-events-none absolute left-1 right-7 top-1/2 -translate-y-1/2 truncate text-xs ${isDueToday ? 'font-semibold text-orange-600' : isEndDateEffectivelyLocked ? 'text-slate-500' : 'text-slate-600'}`}>
            {formatGoalDateDisplay(localEndDate) || '年/月/日'}
          </span>
          {isEndDateReadOnly ? <Lock size={11} className="pointer-events-none shrink-0 text-slate-400" aria-hidden="true" /> : null}
          <GoalDateDependency task={node} side="end" dependency={dependency} canSelect={permissions.canCreateDependency} activeDependencyId={activeDependencyId} onDependencyHover={onDependencyHover} onNavigateDependency={onNavigateDependency} />
        </div>
      </td>
      )}
      {durationColumnCollapsed ? (
        <td className="w-[22.4px] min-w-[22.4px] border-r border-slate-200 px-0 py-0" data-goal-column="duration" data-goal-column-collapsed="true" aria-hidden="true" />
      ) : (
      <td className="py-0 pl-1 pr-0 align-middle" data-goal-column="duration" data-goal-planning-control="duration">
        <div className={`group relative flex h-7 w-full min-w-0 items-center gap-0 rounded-sm focus-within:outline focus-within:outline-1 focus-within:outline-primary/50 ${node.isDurationLocked ? 'text-primary' : 'text-slate-400'}`}>
          <button
            type="button"
            onClick={() => {
              if (!permissions.canEditTask) return;
              applyDates({ isDurationLocked: !node.isDurationLocked });
            }}
            disabled={!permissions.canEditTask}
            role="switch"
            aria-checked={Boolean(node.isDurationLocked)}
            className={`relative flex h-5 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${node.isDurationLocked ? 'bg-primary' : 'bg-slate-300'}`}
            title={node.isDurationLocked ? '改為自動計算工期' : localStartDate ? '固定工期天數' : '請先設定開始日期，再固定工期'}
            aria-label={`${node.isDurationLocked ? '改為自動計算' : '固定'}「${node.title || '未命名任務'}」工期`}
          >
            <span aria-hidden="true" className={`absolute text-[8px] font-bold leading-none text-white ${node.isDurationLocked ? 'left-1.5' : 'right-1.5'}`}>
              {node.isDurationLocked ? 'ON' : 'OFF'}
            </span>
            <span aria-hidden="true" className={`absolute left-0.5 top-0.5 inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${node.isDurationLocked ? 'translate-x-7' : ''}`} />
          </button>
          <input
            type="number"
            min="0"
            value={durationDays}
            onChange={handleDurationChange}
            disabled={!permissions.canEditTask || !node.isDurationLocked}
            className={`peer h-7 min-w-0 flex-1 border-0 bg-transparent px-0 text-right text-xs outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary/50 ${node.isDurationLocked ? 'text-slate-600' : 'pointer-events-none text-slate-400'}`}
            aria-label={`修改「${node.title || '未命名任務'}」工期天數`}
          />
          {durationDays === '' ? <span className="pointer-events-none absolute inset-y-0 left-12 flex items-center px-1 text-xs text-slate-400 peer-focus:hidden">—</span> : null}
        </div>
      </td>
      )}
      {collapsedColumns.has('notes') ? (
        <td data-goal-column="notes" data-goal-column-collapsed="true" aria-hidden="true" className="border-l border-slate-200 p-0" />
      ) : (
        <td data-goal-column="notes" className="border-l border-slate-200 px-2 py-1 align-top text-xs text-slate-700">
          {notes.length > 0 && (
            <div className="max-h-40 divide-y divide-slate-200 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
              {notes.map(note => (
                <div key={note.id} className="py-0.5">
                  {showNoteTitles && <strong className="mr-1 text-slate-500">{note.title}</strong>}
                  {note.content}
                </div>
              ))}
            </div>
          )}
        </td>
      )}
    </tr>
  );
};

const GoalView: React.FC<GoalViewProps> = ({ boardId }) => {
  const accountId = useAuthStore(state => state.user?.uid ?? null);
  const activeWorkspaceId = useBoardStore(state => state.activeWorkspaceId);
  const nodes = useWbsStore(state => state.nodes);
  const references = useWbsStore(state => state.trackingReferences);
  const moveTrackingReference = useWbsStore(state => state.moveTrackingReference);
  const parentNodesIndex = useWbsStore(state => state.parentNodesIndex);
  const batchUpdateNodes = useWbsStore(state => state.batchUpdateNodes);
  const recalculateAncestorStatus = useWbsStore(state => state.recalculateAncestorStatus);
  const taskLoading = useWbsStore(state => state.loading);
  const taskError = useWbsStore(state => state.error);
  const taskFilters = useTaskFilterStore(state => state.filters);
  const taskFilterResultError = useTaskFilterStore(selectTaskFilterResultError);
  const boardMembers = useMemberStore(state => state.boardMembers);
  const membersLoading = useMemberStore(state => state.loading);
  const records = useRecordStore(state => state.records);
  const recordListLoad = useRecordStore(state => state.recordListLoad);
  const loadRecords = useRecordStore(state => state.loadRecords);
  const showStartDatePreference = useBoardStore(state => state.showStartDate);
  const showTags = useBoardStore(state => state.showTags);
  const { canMoveTask, canEditTask, canCreateTask, canCreateDependency, canManageTaskReference, canDeleteTask } = useBoardPermissions();
  const scrollSurfaceRef = React.useRef<HTMLDivElement>(null);
  const actions = useWbsStore.getState();
  const touch = useTaskDragSession({
    activeBoardId: boardId, activeWorkspaceId, scrollSurfaceRef,
    canMoveTask, canEditTask, canCreateTask, canDeleteTask, canManageTaskReference,
    addNode: actions.addNode, updateNode: actions.updateNode, batchUpdateNodes,
    commitTaskPlacementCommand: actions.commitTaskPlacementCommand,
    archiveNode: actions.archiveNode, moveTrackingReference,
    stageTrackingReference: actions.stageTrackingReference,
    placeStagedTrackingReference: actions.placeStagedTrackingReference,
    recalculateAncestorStatus,
  });
  const dependency = useTableDependencySelection(boardId, canCreateDependency);
  const [hoveredDependencyId, setHoveredDependencyId] = React.useState<string | null>(null);
  const [pinnedDependencyId, setPinnedDependencyId] = React.useState<string | null>(null);
  const activeDependencyId = hoveredDependencyId ?? pinnedDependencyId;
  const showStartDate = showStartDatePreference || Boolean(dependency.selection);
  const creatingRootTask = React.useRef(false);
  const [isCreatingRootTask, setIsCreatingRootTask] = React.useState(false);
  const createRootTask = async () => {
    if (!canCreateTask || !activeWorkspaceId || !boardId || creatingRootTask.current) return;
    creatingRootTask.current = true;
    setIsCreatingRootTask(true);
    try {
      const task = createBlankTaskNode({
        id: `node_${crypto.randomUUID()}`,
        workspaceId: activeWorkspaceId,
        boardId,
        parentId: null,
        nodeType: 'group',
        order: 0,
      });
      if (await createOrderedBoardTask(task) && useBoardStore.getState().activeBoardId === boardId) {
        prepareNewTaskNaming(task.id);
      }
    } finally {
      creatingRootTask.current = false;
      setIsCreatingRootTask(false);
    }
  };
  const goalSession = useGoalCellSession();
  const sensors = useDragSensors();
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(() => new Set());
  const [collapsedColumns, setCollapsedColumns] = React.useState<Set<GoalColumnKey>>(() => new Set());
  const descriptionColumnCollapsed = collapsedColumns.has('description');
  const [activeHierarchyScopeId, setActiveHierarchyScopeId] = React.useState<string | null>(null);
  const [selectedCellKey, setSelectedCellKey] = React.useState<string | null>(null);
  // Task-purpose cells fit all text by default; an override entry collapses them.
  // Meeting history remains compact until its key is explicitly expanded.
  const [cellExpansionOverrides, setCellExpansionOverrides] = React.useState<Set<string>>(() => new Set());
  const [cellMenu, setCellMenu] = React.useState<{
    key: string;
    taskId: string;
    column: GoalCellColumn;
    x: number;
    y: number;
  } | null>(null);
  const [activeDragNode, setActiveDragNode] = React.useState<TaskNode | null>(null);
  const visibleHierarchyScopeId = activeDragNode ? null : activeHierarchyScopeId;
  const [goalDragPointer, setGoalDragPointer] = React.useState<{ x: number; y: number } | null>(null);
  const [goalDropPreview, setGoalDropPreview] = React.useState<GoalDropGeometry | null>(null);
  const [goalChildArmedId, setGoalChildArmedId] = React.useState<string | null>(null);
  const [goalChildIntent, setGoalChildIntent] = React.useState<TaskChildIntentSnapshot>(() => ({
    phase: 'none',
    targetId: null,
    candidateSince: null,
  }));
  const goalChildCandidateTargetId = goalChildIntent.phase === 'candidate'
    ? goalChildIntent.targetId
    : null;
  const goalChildTargetId = goalChildIntent.phase === 'candidate' || goalChildIntent.phase === 'armed'
    ? goalChildIntent.targetId
    : null;
  const goalDropPreviewRef = React.useRef<GoalDropGeometry | null>(null);
  const goalChildArmedIdRef = React.useRef<string | null>(null);
  const goalChildIntentRef = React.useRef<TaskChildIntentSnapshot>(goalChildIntent);
  const goalDragPointerRef = React.useRef<{ x: number; y: number } | null>(null);
  const updateGoalDropPreview = React.useCallback((next: GoalDropGeometry | null) => {
    goalDropPreviewRef.current = next;
    setGoalDropPreview(next);
  }, []);
  const updateGoalChildArmedId = React.useCallback((next: string | null) => {
    goalChildArmedIdRef.current = next;
    setGoalChildArmedId(next);
  }, []);
  const updateGoalChildIntent = React.useCallback((next: TaskChildIntentSnapshot) => {
    const current = goalChildIntentRef.current;
    if (current.phase === next.phase
      && current.targetId === next.targetId
      && current.candidateSince === next.candidateSince) return;
    goalChildIntentRef.current = next;
    setGoalChildIntent(next);
  }, []);
  const clearGoalChildIntent = React.useCallback(() => {
    updateGoalChildIntent(advanceTaskChildIntent({
      current: goalChildIntentRef.current,
      targetId: null,
      now: Date.now(),
    }));
    updateGoalChildArmedId(null);
  }, [updateGoalChildArmedId, updateGoalChildIntent]);
  React.useEffect(() => {
    let cancelled = false;
    setCollapsedColumns(new Set());
    void hydrateAccountLayoutPreferences(accountId).then(preferences => {
      if (cancelled) return;
      setCollapsedColumns(normalizeGoalCollapsedColumns(preferences.goalCollapsedColumns));
    });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const toggleGoalColumn = React.useCallback((column: GoalColumnKey) => {
    setCollapsedColumns(current => {
      const next = new Set(current);
      if (next.has(column)) next.delete(column); else next.add(column);
      persistAccountLayoutPreferences(accountId, { goalCollapsedColumns: Array.from(next) });
      return next;
    });
  }, [accountId]);
  React.useEffect(() => {
    setCollapsedIds(new Set());
    setActiveHierarchyScopeId(null);
    setSelectedCellKey(null);
    setCellExpansionOverrides(new Set());
    setCellMenu(null);
    goalDragPointerRef.current = null;
    setGoalDragPointer(null);
    updateGoalDropPreview(null);
    clearGoalChildIntent();
  }, [boardId, clearGoalChildIntent, updateGoalDropPreview]);

  const filterProjection = React.useMemo(
    () => projectTaskFilterResults(
      buildTaskFilterNodesWithTrackingReferences(Object.values(nodes), references, boardId),
      taskFilters,
      { boardId },
    ),
    [boardId, nodes, references, taskFilters],
  );
  const fullyExpandedHierarchy = React.useMemo(
    () => buildGoalTaskRows({
      nodes,
      parentNodesIndex,
      boardId,
      references,
      visibleTaskIds: filterProjection.visibleTaskIds,
      collapsedIds: EMPTY_COLLAPSED_IDS,
    }),
    [boardId, filterProjection.visibleTaskIds, nodes, parentNodesIndex, references],
  );
  const hierarchy = React.useMemo(
    () => collapsedIds.size === 0 ? fullyExpandedHierarchy : buildGoalTaskRows({
      nodes,
      parentNodesIndex,
      boardId,
      references,
      visibleTaskIds: filterProjection.visibleTaskIds,
      collapsedIds,
    }),
    [boardId, collapsedIds, fullyExpandedHierarchy, filterProjection.visibleTaskIds, nodes, parentNodesIndex, references],
  );
  const hierarchyDecorations = React.useMemo(
    () => buildGoalHierarchyDecorations({
      renderedItems: hierarchy.map(item => ({ id: item.rowId, parentId: item.rowParentId, level: item.level })),
      fullyExpandedItems: fullyExpandedHierarchy.map(item => ({ id: item.rowId, parentId: item.rowParentId, level: item.level })),
    }),
    [fullyExpandedHierarchy, hierarchy],
  );
  const recordScopeKey = activeWorkspaceId && boardId ? createRecordScopeKey(activeWorkspaceId, boardId) : null;
  const recordStateIsCurrent = Boolean(recordScopeKey && recordListLoad.scopeKey === recordScopeKey);
  const meetingIndex = React.useMemo(() => {
    if (!recordStateIsCurrent || recordListLoad.status !== 'ready' || !activeWorkspaceId) return { byTaskId: new Map<string, readonly MeetingTaskQuickNoteProjection[]>(), invalidRecordIds: [] as readonly string[] };
    return projectMeetingTaskQuickNotesByTask(records, { workspaceId: activeWorkspaceId, boardId });
  }, [activeWorkspaceId, boardId, recordListLoad.status, recordStateIsCurrent, records]);
  const meetingNotesByTaskId = meetingIndex.byTaskId;
  const meetingStatus: 'ready' | 'loading' | 'error' | 'partial' | 'empty' = recordStateIsCurrent && recordListLoad.status === 'loading'
    ? 'loading'
    : recordStateIsCurrent && recordListLoad.status === 'error' ? 'error'
      : meetingIndex.invalidRecordIds.length > 0 ? 'partial'
        : meetingNotesByTaskId.size > 0 ? 'ready' : 'empty';
  const projection = React.useMemo(() => buildGoalSparseProjection(
    hierarchy.map(row => ({
      taskId: row.rowId,
      level: row.level,
      description: row.reference ? null : goalSession.getDescriptionAnchor(row.id, getTaskPurposeText(row)),
      meeting: !row.reference && meetingNotesByTaskId.has(row.id) ? 'meeting-notes' : null,
    })),
  ), [goalSession, hierarchy, meetingNotesByTaskId]);
  const noteColumn = React.useMemo(() => {
    const titles = new Set<string>();
    const rows = hierarchy.map(task => {
      if (task.reference || !task.detailNotes?.length) return [];
      return getTaskDetailNotesWithCanonicalPurpose(task).slice(1).map(note => {
        const title = note.title.trim() || GOAL_COLUMN_LABELS.notes;
        titles.add(title);
        return { id: note.id, title, content: taskNoteToPlainText(note) };
      });
    });
    return {
      rows,
      label: titles.size === 1 ? [...titles][0] : GOAL_COLUMN_LABELS.notes,
      showTitles: titles.size > 1,
    };
  }, [hierarchy]);
  const activeContentScopes = React.useMemo(() => {
    const description = new Map<string, GoalContentScope>();
    const meeting = new Map<string, GoalContentScope>();
    if (!visibleHierarchyScopeId) return { description, meeting };
    const activeIndex = projection.rows.findIndex(row => row.taskId === visibleHierarchyScopeId);
    if (activeIndex < 0) return { description, meeting };
    const activeRow = projection.rows[activeIndex];
    for (let index = activeIndex; index < projection.rows.length; index += 1) {
      const row = projection.rows[index];
      if (index > activeIndex && row.level <= activeRow.level) break;
      const scope: GoalContentScope = index === activeIndex ? 'active' : 'descendant';
      // A shared rowSpan remains visible as the real owner's group context, but
      // it must not look like content belonging to a located descendant row.
      // Empty cells belong to their rendered task and need the same visual
      // positioning scope; covered cells have no independent DOM cell to tint.
      if (row.descriptionCell.kind !== 'covered') description.set(row.taskId, scope);
      if (row.meetingCell.kind !== 'covered') meeting.set(row.taskId, scope);
    }
    return { description, meeting };
  }, [visibleHierarchyScopeId, projection.rows]);
  const showMeetingColumn = projection.hasMeetingColumn || meetingStatus === 'loading' || meetingStatus === 'error' || meetingStatus === 'partial';
  const renderedCollapsedColumns = dependency.selection
    ? new Set([...collapsedColumns].filter(column => column !== 'start-date' && column !== 'end-date'))
    : collapsedColumns;
  const meetingColumnCollapsed = collapsedColumns.has('meeting');
  const ownerColumnCollapsed = collapsedColumns.has('owner');
  const statusColumnCollapsed = collapsedColumns.has('status');
  const startDateColumnCollapsed = renderedCollapsedColumns.has('start-date');
  const endDateColumnCollapsed = renderedCollapsedColumns.has('end-date');
  const durationColumnCollapsed = collapsedColumns.has('duration');
  const notesCollapsed = collapsedColumns.has('notes');
  const fixedWidth = (descriptionColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : 0)
    + (showMeetingColumn && meetingColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : 0)
    + (ownerColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.owner)
    + (statusColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.status)
    + (showStartDate ? (startDateColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.start) : 0)
    + (endDateColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.end)
    + (notesCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : 0)
    + (durationColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.duration);
  const expandedContentCount = Number(!descriptionColumnCollapsed)
    + Number(showMeetingColumn && !meetingColumnCollapsed) + Number(!notesCollapsed);
  const taskWidth = `var(--goal-task-width, ${GOAL_TASK_COLUMN_WIDTH_PX}px)`;
  const goalTableMinWidth = `calc(${taskWidth} + ${fixedWidth}px + ${expandedContentCount} * var(--goal-content-width, ${GOAL_CONTENT_COLUMN_MIN_WIDTH_PX}px))`;
  const assigneeOptions = React.useMemo<TaskAssignmentOption[]>(
    () => boardMembers.map(member => ({
      id: member.userId,
      label: member.profile?.displayName || member.profile?.email || member.userId,
      role: member.role,
    })),
    [boardMembers],
  );
  React.useEffect(() => {
    if (goalChildIntent.phase !== 'candidate' || !goalChildIntent.targetId) return undefined;
    const remaining = getTaskChildIntentRemainingMs(goalChildIntent);
    if (remaining === null) return undefined;
    const targetId = goalChildIntent.targetId;
    const timer = window.setTimeout(() => {
      const next = advanceTaskChildIntent({
        current: goalChildIntentRef.current,
        targetId,
        now: Date.now(),
      });
      if (next.targetId !== targetId) return;
      updateGoalChildIntent(next);
      const latestPreview = goalDropPreviewRef.current;
      updateGoalChildArmedId(next.phase === 'armed'
        && latestPreview?.feedbackKind !== 'origin'
        && latestPreview?.targetNodeId === targetId
        ? targetId
        : null);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [goalChildIntent, updateGoalChildArmedId, updateGoalChildIntent]);
  const handleGoalDragMove = React.useCallback((event: DragMoveEvent) => {
    if (event.active.data.current?.trackingReference || event.over?.data.current?.trackingReference) {
      clearGoalChildIntent();
      updateGoalDropPreview(null);
      return;
    }
    const activeItem = event.active.data.current?.item as TaskNode | undefined;
    const activeRect = event.active.rect.current.translated;
    if (!activeItem || !activeRect) return;
    const pointer = goalDragPointerRef.current || {
      x: activeRect.left + activeRect.width / 2,
      y: activeRect.top + activeRect.height / 2,
    };
    setGoalDragPointer(pointer);
    const root = document.querySelector<HTMLElement>('[data-goal-view="true"]');
    const lane = document.querySelector<HTMLElement>('#goal-column-task');
    if (!root || !lane) {
      clearGoalChildIntent();
      updateGoalDropPreview(null);
      return;
    }
    const laneRect = lane.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const rows: GoalTaskRect[] = Array.from(root.querySelectorAll<HTMLElement>('[data-goal-task-row-id][data-task-placement-kind="primary"]')).map(row => {
      const rect = row.getBoundingClientRect();
      const hierarchyRow = row.querySelector<HTMLElement>('[data-task-hierarchy-row="true"]');
      const title = hierarchyRow?.querySelector<HTMLElement>('[data-task-title-slot="true"]');
      const titleRect = title?.getBoundingClientRect();
      const hierarchyIndent = Number.parseFloat(
        hierarchyRow ? window.getComputedStyle(hierarchyRow).getPropertyValue('--task-hierarchy-indent') : '',
      );
      const hierarchyStyle = hierarchyRow ? window.getComputedStyle(hierarchyRow) : null;
      const hierarchyLaneStart = Number.parseFloat(hierarchyStyle?.getPropertyValue('--goal-hierarchy-lane-start') || '');
      const level = Number(row.dataset.goalLevel) || 0;
      const resolvedHierarchyIndent = Number.isFinite(hierarchyIndent) ? hierarchyIndent : 10.4;
      const titleAnchorLeft = titleRect?.left ?? (laneRect.left + 14 + level * resolvedHierarchyIndent);
      return {
        nodeId: row.dataset.goalTaskRowId || '',
        left: laneRect.left,
        right: laneRect.right,
        top: rect.top,
        bottom: rect.bottom,
        titleAnchorLeft,
        childAnchorLeft: titleAnchorLeft + resolvedHierarchyIndent,
        treeRailLeft: laneRect.left + (Number.isFinite(hierarchyLaneStart) ? hierarchyLaneStart : 20) + level * resolvedHierarchyIndent,
        visibleSubtreeBottom: rect.bottom,
        cellRight: laneRect.right,
      };
    }).filter(row => Boolean(row.nodeId));
    const geometry = resolveGoalTaskRowDropGeometry({
      sourceNodeId: activeItem.id,
      pointer,
      rows,
      taskLaneRect: { nodeId: 'task-lane', left: laneRect.left, right: laneRect.right, top: rootRect.top, bottom: rootRect.bottom },
      viewportRect: { nodeId: 'goal-viewport', left: rootRect.left, right: rootRect.right, top: rootRect.top, bottom: rootRect.bottom },
      nodesRecord: nodes,
    });
    if (!geometry) {
      clearGoalChildIntent();
      updateGoalDropPreview(null);
      return;
    }
    const targetRow = root.querySelector<HTMLElement>(`[data-goal-task-row-id="${CSS.escape(geometry.targetNodeId)}"]`);
    const primary = targetRow?.querySelector<HTMLElement>('[data-task-drag-surface-kind="goal-row"]');
    const primaryRect = primary?.getBoundingClientRect();
    const childEntryWindow = primaryRect ? resolveGoalChildEntryWindow(primaryRect) : null;
    const pointerTarget = document.elementFromPoint(pointer.x, pointer.y);
    const pointerOnControl = isTaskPrimaryActionTarget(pointerTarget);
    const targetHasHiddenChildren = (parentNodesIndex[geometry.targetNodeId] || []).length > 0
      && collapsedIds.has(geometry.targetNodeId);
    const childCandidate = Boolean(geometry.feedbackKind !== 'origin' && childEntryWindow
      && !targetHasHiddenChildren
      && !pointerOnControl
      && pointer.x >= childEntryWindow.left && pointer.x <= childEntryWindow.right
      && pointer.y >= childEntryWindow.top && pointer.y <= childEntryWindow.bottom);
    if (!childCandidate) {
      clearGoalChildIntent();
      updateGoalDropPreview(geometry);
      return;
    }
    const nextChildIntent = advanceTaskChildIntent({
      current: goalChildIntentRef.current,
      targetId: geometry.targetNodeId,
      now: Date.now(),
    });
    updateGoalChildIntent(nextChildIntent);
    updateGoalChildArmedId(nextChildIntent.phase === 'armed' ? geometry.targetNodeId : null);
    updateGoalDropPreview(geometry);
  }, [clearGoalChildIntent, collapsedIds, nodes, parentNodesIndex, updateGoalChildArmedId, updateGoalChildIntent, updateGoalDropPreview]);
  const handleDragEnd = React.useCallback((event: DragEndEvent) => {
    setActiveDragNode(null);
    goalDragPointerRef.current = null;
    setGoalDragPointer(null);
    const presentedPreview = goalDropPreviewRef.current;
    const presentedChildTargetId = goalChildArmedIdRef.current;
    clearGoalChildIntent();
    updateGoalDropPreview(null);
    if (!event.over || event.active.id === event.over.id) return;
    const reference = event.active.data.current?.trackingReference as TaskTrackingReference | undefined;
    const targetReference = event.over.data.current?.trackingReference as TaskTrackingReference | undefined;
    const activeItem = event.active.data.current?.item as TaskNode | undefined;
    const overItem = event.over.data.current?.item as TaskNode | undefined;
    if (reference) {
      if (!canManageTaskReference || !overItem) return;
      void moveTrackingReference({
        referenceId: reference.id,
        targetBoardId: boardId,
        targetParentPlacementId: targetReference
          ? targetReference.parentPlacementId
          : overItem.parentId && overItem.parentId !== boardId ? primaryPlacementId(overItem.parentId) : null,
        anchorPlacementId: targetReference?.id ?? primaryPlacementId(overItem.id),
        position: 'after',
      });
      return;
    }
    if (targetReference || !canMoveTask || !presentedPreview || presentedPreview.feedbackKind === 'origin') return;
    if (!activeItem || !overItem) return;
    const activeRect = event.active.rect.current.translated;
    const overRect = event.over.rect;
    const orderingPosition = resolveGoalDropPosition(
      activeRect ? { top: activeRect.top, height: activeRect.height } : null,
      { top: overRect.top, height: overRect.height },
    );
    const sourceSurfaceKind = activeItem.parentId ? 'checklist-row' : 'column-header';
    const isPresentedChild = presentedChildTargetId === overItem.id
      && presentedPreview?.targetNodeId === overItem.id;
    const targetSurfaceKind = isPresentedChild
      ? 'task-title-child'
      : overItem.parentId ? 'checklist-row' : 'column-header';
    const resolvedOrderingPosition = presentedPreview?.targetNodeId === overItem.id
      ? presentedPreview.orderingPosition
      : orderingPosition;
    commitPrimaryDesktopTaskDrag({
      source: { nodeId: activeItem.id, surfaceKind: sourceSurfaceKind },
      target: { nodeId: overItem.id, surfaceKind: targetSurfaceKind, orderingPosition: isPresentedChild ? undefined : resolvedOrderingPosition },
      dependencies: { canMoveTask, batchUpdateNodes, recalculateAncestorStatus },
    });
  }, [batchUpdateNodes, boardId, canManageTaskReference, canMoveTask, clearGoalChildIntent, moveTrackingReference, recalculateAncestorStatus, updateGoalDropPreview]);
  const retryMeeting = React.useCallback(() => {
    if (activeWorkspaceId && boardId) void loadRecords(activeWorkspaceId, boardId);
  }, [activeWorkspaceId, boardId, loadRecords]);

  const focusCell = React.useCallback((key: string) => {
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-goal-cell-key]'))
      .find(element => element.dataset.goalCellKey === key);
    target?.focus({ preventScroll: true });
  }, []);

  const closeCellMenu = React.useCallback(() => {
    const key = cellMenu?.key;
    setCellMenu(null);
    if (key) window.requestAnimationFrame(() => focusCell(key));
  }, [cellMenu?.key, focusCell]);

  const openCellMenu = React.useCallback((key: string, column: GoalCellColumn, taskId: string, event: React.MouseEvent<HTMLTableCellElement> | React.KeyboardEvent<HTMLTableCellElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setSelectedCellKey(key);
    setCellMenu({
      key,
      taskId,
      column,
      x: 'clientX' in event && event.clientX ? event.clientX : rect.left,
      y: 'clientY' in event && event.clientY ? event.clientY : rect.bottom,
    });
  }, []);

  const toggleCell = React.useCallback((key: string) => {
    setCellExpansionOverrides(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  const handleDependencyHover = React.useCallback((dependencyId: string | null) => {
    setHoveredDependencyId(dependencyId);
    if (dependencyId) setPinnedDependencyId(current => current === dependencyId ? current : null);
  }, []);

  const navigateToDependencyCounterpart = React.useCallback((dependencyId: string, role: 'active' | 'passive') => {
    setPinnedDependencyId(dependencyId);
    setHoveredDependencyId(dependencyId);
    const root = document.querySelector<HTMLElement>('[data-goal-view="true"][data-goal-record-state]');
    if (!root) return;
    const counterpart = Array.from(root.querySelectorAll<HTMLElement>('[data-goal-dependency-marker="true"]'))
      .find(marker => marker.dataset.goalDependencyMarkerId === dependencyId && marker.dataset.goalDependencyRole !== role);
    counterpart?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }, []);

  const clearPinnedDependencyOnOtherClick = React.useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element) || !event.target.closest('[data-goal-dependency-marker="true"]')) {
      setPinnedDependencyId(null);
    }
  }, []);

  const sourceIsVisible = Boolean(
    goalSession.session.taskId
    && hierarchy.some(item => item.rowId === goalSession.session.taskId)
    && projection.rows.some(row => row.taskId === goalSession.session.taskId && row.descriptionCell.kind !== 'covered'),
  );
  React.useEffect(() => {
    if (goalSession.session.taskId) goalSession.setSourceVisible(goalSession.session.taskId, sourceIsVisible);
  }, [goalSession, sourceIsVisible]);

  if (!boardId) {
    return <div className={`flex h-full items-center justify-center p-6 text-sm text-slate-500 ${taskViewFrameClassName}`} data-goal-view="true">請先選擇看板。</div>;
  }
  if (taskLoading) {
    return <div className={`flex h-full items-center justify-center gap-2 p-6 text-sm text-slate-500 ${taskViewFrameClassName}`} data-goal-view="true"><Loader2 size={16} className="animate-spin" />載入任務中...</div>;
  }
  if (taskError) {
    return <div role="alert" className="m-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 shadow-sm" data-goal-view="true">任務載入失敗：{taskError}</div>;
  }
  if (taskFilterResultError) {
    return <div role="alert" className={`flex h-full items-center justify-center p-6 text-sm text-slate-600 ${taskViewFrameClassName}`} data-goal-view="true">{taskFilterResultError}</div>;
  }

  const hasNoTasks = filterProjection.totalTaskCount === 0;
  const hasNoFilteredTasks = filterProjection.totalTaskCount > 0 && hierarchy.length === 0;
  const dependencyHint = dependency.selection
    ? `選擇「${dependency.selection.title}」的${dependency.selection.side === 'start' ? '開始日期' : '結束日期'}所依賴的日期。按 Esc 取消。`
    : null;
  const goalChildIsArmed = Boolean(goalDropPreview && goalChildArmedId === goalDropPreview.targetNodeId);
  const goalTreePreview = goalDropPreview && goalDropPreview.feedbackKind !== 'origin'
    ? (goalChildIsArmed ? goalDropPreview.childTreePreview : goalDropPreview.standardTreePreview)
    : null;
  return (
    <MobileTaskActionContext.Provider value={touch.contextValue}>
    <div ref={scrollSurfaceRef} className={`flex h-full min-h-0 flex-col overflow-auto bg-slate-50 ${taskViewFrameClassName}`} data-goal-view="true" data-goal-record-state={meetingStatus} onClickCapture={clearPinnedDependencyOnOtherClick}>
      {hasNoTasks ? (
        <div className="mx-3 flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-md border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500 sm:mx-5">
          <span>目前沒有任務</span>
          {canCreateTask ? (
            <button type="button" className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50" disabled={isCreatingRootTask} onClick={() => void createRootTask()}>
              新增根任務
            </button>
          ) : null}
        </div>
      ) : hasNoFilteredTasks ? (
        <div className="mx-3 flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-md border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500 sm:mx-5">
          <span>目前篩選沒有符合的任務</span>
        </div>
      ) : (
        <DesktopTaskDragHost
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={event => {
            const item = event.active.data.current?.item as TaskNode | undefined;
            if (item && (event.active.data.current?.trackingReference ? canManageTaskReference : canMoveTask)) {
              setActiveDragNode(item);
              const rect = event.active.rect.current.initial;
              if (rect) {
                const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
                goalDragPointerRef.current = point;
                setGoalDragPointer(point);
              }
            }
          }}
          onDragMove={handleGoalDragMove}
          onPointerMove={point => {
            goalDragPointerRef.current = point;
            setGoalDragPointer(point);
          }}
          onExternalInvalidate={() => {
            clearGoalChildIntent();
            updateGoalDropPreview(null);
          }}
          onDragCancel={() => {
            setActiveDragNode(null);
            goalDragPointerRef.current = null;
            setGoalDragPointer(null);
            clearGoalChildIntent();
            updateGoalDropPreview(null);
          }}
          onDragEnd={handleDragEnd}
          overlay={(
            <>
              {goalDropPreview && goalTreePreview ? (
                <GoalHierarchyGuides
                  variant="preview"
                  treePreview={goalTreePreview}
                  targetNodeId={goalDropPreview.targetNodeId}
                />
              ) : null}
              {goalDropPreview && goalDropPreview.feedbackKind !== 'origin' ? (
                <DesktopTaskInsertionIndicator
                  indicatorRect={goalChildIsArmed ? goalDropPreview.childIndicatorRect : goalDropPreview.indicatorRect}
                  targetNodeId={goalDropPreview.targetNodeId}
                  position={goalChildIsArmed ? 'child' : goalDropPreview.orderingPosition}
                  surfaceKind={goalChildIsArmed ? 'task-title-child' : goalDropPreview.targetSurfaceKind}
                  feedbackKind={goalChildIsArmed ? 'child' : 'standard'}
                  presentation="kanban-marker"
                  markerDataAttributes={{
                    'data-goal-drag-marker': 'true',
                    'data-goal-drag-position': goalChildIsArmed ? 'child' : goalDropPreview.orderingPosition,
                    'data-goal-drag-preview-anchor': goalChildIsArmed
                      ? goalDropPreview.targetNodeId
                      : goalDropPreview.standardPreviewAnchorNodeId,
                  }}
                />
              ) : null}
              {activeDragNode ? (
                <div
                  className="task-title-text pointer-events-none fixed z-50 max-w-[252px] -translate-x-1/2 -translate-y-1/2 rotate-1 scale-[0.5] truncate rounded-md border border-primary/30 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xl ring-2 ring-primary/20"
                  style={{ left: goalDragPointer?.x ?? 16, top: goalDragPointer?.y ?? 16 }}
                  data-task-drag-source-id={activeDragNode.id}
                  data-goal-drag-overlay="true"
                >
                  {activeDragNode.title || '未命名任務'}
                </div>
              ) : null}
            </>
          )}
        >
          <table
            className="mb-3 w-full table-fixed border-collapse sm:mb-5"
            style={{ width: goalTableMinWidth, minWidth: goalTableMinWidth }}
            data-goal-task-table="true"
            data-goal-collapsed-columns={Array.from(collapsedColumns).join(',')}
            data-goal-description-column-state={descriptionColumnCollapsed ? 'collapsed' : 'expanded'}
          >
            <caption className="sr-only">任務名稱、任務目的、會議紀錄、負責人、狀態、開始日期、結束日期、工期與{noteColumn.label}</caption>
            <colgroup>
              <col style={{ width: taskWidth }} />
              <col style={descriptionColumnCollapsed ? { width: GOAL_COLLAPSED_COLUMN_WIDTH_PX } : undefined} />
              {showMeetingColumn ? <col style={meetingColumnCollapsed ? { width: GOAL_COLLAPSED_COLUMN_WIDTH_PX } : undefined} /> : null}
              <col style={{ width: ownerColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.owner }} />
              <col style={{ width: statusColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.status }} />
              {showStartDate ? <col style={{ width: startDateColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.start }} /> : null}
              <col style={{ width: endDateColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.end }} />
              <col style={{ width: durationColumnCollapsed ? GOAL_COLLAPSED_COLUMN_WIDTH_PX : GOAL_PLANNING_WIDTHS.duration }} />
              <col style={notesCollapsed ? { width: GOAL_COLLAPSED_COLUMN_WIDTH_PX } : undefined} />
            </colgroup>
            <thead className="text-left text-[11px] font-semibold text-slate-600" data-goal-sticky-header="true">
              <tr>
                <th
                  id="goal-column-task"
                  scope="col"
                  className="sticky left-0 top-0 z-[8] border-b border-r border-slate-200 bg-surface-panel py-1.5 pl-[30px] pr-3"
                  data-goal-column-header="task"
                >
                  任務名稱
                  <GoalTaskWidthHandle key={accountId} accountId={accountId} />
                </th>
                <GoalColumnHeader
                  id="goal-column-description"
                  column="description"
                  collapsed={descriptionColumnCollapsed}
                  onToggle={() => toggleGoalColumn('description')}
                  className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-3 py-1.5"
                />
                {showMeetingColumn ? (
                  <GoalColumnHeader
                    id="goal-column-meeting"
                    column="meeting"
                    collapsed={meetingColumnCollapsed}
                    onToggle={() => toggleGoalColumn('meeting')}
                    hint={meetingStatus === 'error' ? '會議紀錄載入失敗' : meetingStatus === 'partial' ? '部分會議紀錄無法辨識，已略過。' : undefined}
                    className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-3 py-1.5"
                  />
                ) : null}
                <GoalColumnHeader id="goal-column-owner" column="owner" collapsed={ownerColumnCollapsed} onToggle={() => toggleGoalColumn('owner')} className="sticky top-0 z-[7] border-b border-l border-r border-slate-200 bg-surface-panel px-1 py-1.5" />
                <GoalColumnHeader id="goal-column-status" column="status" collapsed={statusColumnCollapsed} onToggle={() => toggleGoalColumn('status')} className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-1 py-1.5" />
                {showStartDate ? <GoalColumnHeader id="goal-column-start-date" column="start-date" collapsed={startDateColumnCollapsed} onToggle={() => toggleGoalColumn('start-date')} className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-1 py-1.5" /> : null}
                <GoalColumnHeader
                  id="goal-column-end-date"
                  column="end-date"
                  collapsed={endDateColumnCollapsed}
                  onToggle={() => toggleGoalColumn('end-date')}
                  className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-1 py-1.5"
                  override={dependencyHint ? {
                    label: '選擇依賴日期',
                    hint: dependencyHint,
                    control: <button type="button" className="inline-grid size-6 shrink-0 place-items-center rounded text-amber-200 hover:bg-white/15 focus-visible:outline focus-visible:outline-amber-200" aria-label="取消設定依賴" title="取消設定（Esc）" onClick={dependency.close}><X size={14} /></button>,
                  } : undefined}
                />
                <GoalColumnHeader id="goal-column-duration" column="duration" collapsed={durationColumnCollapsed} onToggle={() => toggleGoalColumn('duration')} className="sticky top-0 z-[7] border-b border-r border-slate-200 bg-surface-panel px-1 py-1.5" />
                <GoalColumnHeader id="goal-column-notes" column="notes" label={noteColumn.label} hint={noteColumn.label}
                  collapsed={notesCollapsed} onToggle={() => toggleGoalColumn('notes')}
                  className="sticky top-0 z-[7] border-b border-l border-slate-200 bg-surface-panel px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              <SortableContext items={hierarchy.map(node => node.reference?.id ?? primaryPlacementId(node.id))} strategy={verticalListSortingStrategy}>
                {projection.rows.map((row, index) => {
                  const node = hierarchy[index];
                  return (
                    <GoalRow
                      key={node.rowId}
                      row={row}
                      notes={noteColumn.rows[index]}
                      showNoteTitles={noteColumn.showTitles}
                      node={node}
                      hasChildren={node.hasChildren}
                      dependency={dependency}
                      activeDependencyId={activeDependencyId}
                      onDependencyHover={handleDependencyHover}
                      onNavigateDependency={navigateToDependencyCounterpart}
                      collapsed={collapsedIds.has(node.rowId)}
                      onToggle={() => setCollapsedIds(previous => {
                        const next = new Set(previous);
                        if (next.has(node.rowId)) next.delete(node.rowId); else next.add(node.rowId);
                        return next;
                      })}
                      collapsedColumns={renderedCollapsedColumns}
                      showMeetingColumn={showMeetingColumn}
                      meetingStatus={meetingStatus}
                      isFirstRow={index === 0}
                      onRetryMeeting={retryMeeting}
                      meetingEntries={meetingNotesByTaskId.get(node.id) ?? []}
                      assigneeOptions={assigneeOptions}
                      membersLoading={membersLoading}
                      showStartDate={showStartDate}
                      showTags={showTags}
                      hierarchyDecoration={hierarchyDecorations.get(node.rowId) ?? EMPTY_GOAL_HIERARCHY_DECORATION}
                      activeHierarchyScopeId={visibleHierarchyScopeId}
                      childDropCandidate={goalChildCandidateTargetId === node.rowId}
                      childDropTarget={goalChildTargetId === node.rowId}
                      activeDescriptionScope={activeContentScopes.description.get(node.rowId)}
                      activeMeetingScope={activeContentScopes.meeting.get(node.rowId)}
                      onHierarchyScopeChange={setActiveHierarchyScopeId}
                      selectedCellKey={selectedCellKey}
                      cellExpansionOverrides={cellExpansionOverrides}
                      onSelectCell={key => setSelectedCellKey(key)}
                      onToggleCell={toggleCell}
                      onOpenCellMenu={openCellMenu}
                    />
                  );
                })}
              </SortableContext>
            </tbody>
          </table>
        </DesktopTaskDragHost>
      )}
      {cellMenu ? (
        <GoalCellActionMenu
          taskId={cellMenu.taskId}
          column={cellMenu.column}
          expanded={cellMenu.column === 'description' ? !cellExpansionOverrides.has(cellMenu.key) : cellExpansionOverrides.has(cellMenu.key)}
          canEdit={cellMenu.column === 'description' && canEditTask && useBoardStore.getState().activeBoardId === boardId}
          x={cellMenu.x}
          y={cellMenu.y}
          onEdit={() => {
            const node = useWbsStore.getState().nodes[cellMenu.taskId];
            if (node) goalSession.beginEditing(node);
          }}
          onToggleExpanded={() => toggleCell(cellMenu.key)}
          onClose={closeCellMenu}
        />
      ) : null}
    </div>
    <TaskDragPresenter state={touch.state} onAction={touch.activateAction}
      canEditTask={touch.state?.source.canEditCanonicalTask ?? canEditTask}
      canCreateTask={touch.state?.source.canCreateCanonicalTask ?? canCreateTask}
      canDeleteTask={touch.state?.source.canDeleteCanonicalTask ?? canDeleteTask} />
    </MobileTaskActionContext.Provider>
  );
};

export default GoalView;
