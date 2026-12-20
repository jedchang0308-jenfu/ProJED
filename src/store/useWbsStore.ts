import { checkpointInlineEdit } from '../services/taskDetailsLocalDraft';
import { toast } from './useToastStore';
import { describeTaskDetailsSaveFailure, taskDetailsSaveFailure, taskDetailsWriteOutcomeUnknown } from '../components/taskDetailsSaveFailure';
import { create } from 'zustand';
import dayjs from 'dayjs';
import type { ActivityEventType, Dependency, KanbanViewConfig, TaskNode, TaskNoteCompareAndSetResult, TaskNotePersistenceSnapshot, TaskStatus } from '../types';
import { isHttpBackend, isLocalTestBackend, isSupabaseBackend, nodeService, dependencyService, tagService, eventLogService, memberService } from '../services/dataBackend';
import useUndoStore from './useUndoStore';
import useBoardStore from './useBoardStore';
import useRecordStore from './useRecordStore';
import useAuthStore from './useAuthStore';
import { useMemberStore } from './useMemberStore';
import { useTagStore } from './useTagStore';
import {
  isTaskWorkbenchUnplacedTask,
  persistRemoveTaskWorkbenchUnplacedTask,
  persistTaskWorkbenchUnplacedTask,
  readTaskWorkbenchUnplacedTasks,
} from '../features/taskWorkbench/placement';
import { persistTaskWorkbenchPlacementCommand } from '../features/taskWorkbench/placementTransaction';
import {
  assertMoveTaskSubtreeCommand,
  buildRestoreDestination,
  withNewTaskPlacementOperation,
  type MoveTaskSubtreeCommand,
} from '../features/taskWorkbench/taskPlacementCommand';
import {
  getTaskAssigneeIds,
  normalizeTaskAssignmentNode,
  normalizeTaskAssignmentUpdates,
} from '../utils/taskAssignments';
import { persistTaskCreationBeforeActivity } from '../utils/taskCreationPersistence';
import { normalizeManualTaskStatus } from '../utils/taskStatus';
import {
  getDeferredTaskStatusForFilters,
  useDeferredTaskFilterRefreshStore,
} from '../features/taskFilters/deferredRefresh';
import { matchesTaskFiltersWithStatus } from '../features/taskFilters/predicates';
import { useTaskFilterStore } from './useTaskFilterStore';
import { getTaskTrackingReferenceService } from '../services/dataBackend';
import { TaskTrackingError } from '../features/taskTracking/errors';
import { buildProjectionNodes, getReferenceSubtree, primaryPlacementId } from '../features/taskTracking/model';
import type {
  StagedTaskTrackingReference,
  TaskProjectionNode,
  TaskTrackingReference,
  TaskTrackingReferenceCapability,
} from '../features/taskTracking/types';
import { buildTaskTreeClonePlan } from '../features/taskClonePlan';
import { compareBoardTaskOrder, type BoardTaskOrderDestination, type BoardTaskOrderIntent } from '../features/taskCreation/boardTaskOrder';
import { areTaskNoteSnapshotsEqual, taskNoteSnapshotFromNode } from '../utils/taskNotePersistence';
import { dependencyScheduleRecovery, configureDependencyScheduleConfirmation } from '../features/dependencySchedule/runtime';
import { sameScheduleSnapshot, scheduleSnapshot } from '../../shared/dependencySchedule';

/**
 * WbsStore 狀態定義
 */
export interface WbsBoardState {
  // 核心！所有節點扁平化儲存，方便快取與 O(1) 更新
  nodes: Record<string, TaskNode>; 
  
  // 建立輔助索引，加速渲染特定 Board 或特定 Parent 的子節點
  boardNodesIndex: Record<string, string[]>; // boardId -> TaskNode IDs
  parentNodesIndex: Record<string, string[]>; // parentId -> TaskNode IDs

  // 任務依賴關係圖
  dependencies: Dependency[];

  // Kanban 視圖設定快取
  kanbanConfigs: Record<string, KanbanViewConfig>;

  // 選項與過濾狀態
  loading: boolean;
  error: string | null;
  loadedBoardIds: string[];
  pendingPlacementNodeIds: Record<string, string>;
  /** Non-owning placements; task content remains in `nodes` only. */
  trackingReferences: TaskTrackingReference[];
  /** Account-owned reference roots temporarily held outside every Board. */
  stagedTrackingReferences: StagedTaskTrackingReference[];
  trackingReferenceCapability: TaskTrackingReferenceCapability;
}

export type SetNodesOptions = {
  scopeBoardIds?: string[];
  preserveOutOfScope?: boolean;
};

export type BatchNodeUpdates = Record<string, Partial<TaskNode>>;

export type UpdateNodeOptions = {
  onPersistSuccess?: () => void;
  onPersistError?: (error: unknown) => void;
  /** Re-send the current canonical values after a prior persistence failure. */
  forcePersistence?: boolean;
  skipPersistence?: boolean;
  skipActivity?: boolean;
};

export type UpdateNodeDispatchResult =
  | {
      accepted: false;
      reason: 'missing_node' | 'no_changes';
    }
  | {
      accepted: true;
      operationId: string;
      confirmReadback?: () => void;
      completion: Promise<'persisted' | 'failed'>;
    };

export type BatchUpdateNodesOptions = {
  label?: string;
  mergeKey?: string;
  persistenceOrder?: 'parallel' | 'root-first' | 'leaves-first';
};

export type NodeBatchCommitStatus = 'committed' | 'rejected' | 'compensated' | 'reconciled' | 'indeterminate';

export type NodeBatchCommitOutcome = Readonly<{
  status: NodeBatchCommitStatus;
  operationId: string;
  affectedTaskIds: readonly string[];
  error?: string;
  retryable?: boolean;
}>;

export type CommitNodeBatchOptions = {
  label?: string;
  mergeKey?: string;
  timeoutMs?: number;
  recoveryKind?: 'copy-paste' | 'cut-paste' | 'move' | 'assign' | 'archive' | 'undo' | 'redo';
  presentation?: Readonly<{
    commit: () => Promise<void>;
    compensate: () => Promise<void>;
    beforeFingerprint?: string;
    afterFingerprint?: string;
    onCommitted?: () => void;
    onCompensated?: () => void;
  }>;
};

export type CommitNodeForestCreateInput = Readonly<{
  nodes: readonly TaskNode[];
  dependencies?: readonly Dependency[];
  existingUpdatesById?: BatchNodeUpdates;
  label?: string;
  timeoutMs?: number;
  presentation?: CommitNodeBatchOptions['presentation'];
}>;

export type TaskPlacementCommandOptions = {
  label?: string;
  mergeKey?: string;
};

type CommitTaskNotesOptions = {
  skipUndo?: boolean;
};

export interface WbsBoardActions {
  // ===== 基礎資料操作 (CRUD) =====
  
  /** 
   * 初始化/覆蓋整個節點映射表 (通常用於載入專案時)
   * 需同時重建索引
   */
  setNodes: (nodes: TaskNode[], options?: SetNodesOptions) => void;

  /** Merge remotely hydrated unplaced tasks without writing them back during hydration. */
  hydrateUnplacedTasks: (tasks: TaskNode[]) => void;

  /**
   * 新增單一任務節點
   */
  addNode: (node: TaskNode) => void;
  commitBoardTaskOrder: (intent: BoardTaskOrderIntent) => Promise<TaskNode>;

  /**
   * 更新任務節點 (部分欄位)
   */
  updateNode: (
    id: string,
    updates: Partial<TaskNode>,
    options?: UpdateNodeOptions,
  ) => UpdateNodeDispatchResult;

  /** Atomically persist task notes only when the provider snapshot is unchanged. */
  commitTaskNotes: (
    id: string,
    expected: TaskNotePersistenceSnapshot,
    next: TaskNotePersistenceSnapshot,
    options?: CommitTaskNotesOptions,
  ) => Promise<TaskNoteCompareAndSetResult>;

  /**
   * 以單一 undo command 套用多筆任務更新，用於拖曳、重排與跨視圖歸位。
   */
  batchUpdateNodes: (updatesById: BatchNodeUpdates, options?: BatchUpdateNodesOptions) => void;

  /** Await a durable same-board batch and expose compensation/uncertainty to callers. */
  commitNodeBatch: (
    updatesById: BatchNodeUpdates,
    options?: CommitNodeBatchOptions,
  ) => Promise<NodeBatchCommitOutcome>;

  /** Resolve a reload-surviving batch descriptor before accepting another mutation. */
  recoverNodeBatch: (boardId: string) => Promise<NodeBatchCommitOutcome | null>;

  /** Persist a preplanned cloned forest, compensating every created row on failure. */
  commitNodeForestCreate: (input: CommitNodeForestCreateInput) => Promise<NodeBatchCommitOutcome>;

  /** Execute a scope-safe cross-ownership move and apply only the canonical result. */
  commitTaskPlacementCommand: (
    command: MoveTaskSubtreeCommand,
    options?: TaskPlacementCommandOptions,
  ) => Promise<void>;

  /**
   * 封存任務節點；只標記 isArchived，保留依賴供還原後繼續使用。
   */
  archiveNode: (id: string) => void;
  /**
   * 從回收桶永久刪除已封存任務與其子樹；不可由一般 undo 復原。
   */
  permanentlyDeleteNodes: (rootIds: string[]) => Promise<number>;
  duplicateNodeTree: (
    id: string,
    options?: { includeInternalDependencies?: boolean; canCreateDependency?: boolean }
  ) => Promise<{ rootId: string; nodeCount: number; dependencyCount: number } | null>;

  loadTrackingReferences: (workspaceId: string) => Promise<void>;
  createTrackingReference: (taskId: string) => Promise<TaskTrackingReference | null>;
  moveTrackingReference: (input: { referenceId: string; targetBoardId: string; targetParentPlacementId: string | null; anchorPlacementId?: string | null; position?: 'before' | 'after' | 'append' }) => Promise<TaskTrackingReference | null>;
  stageTrackingReference: (referenceId: string) => Promise<StagedTaskTrackingReference | null>;
  placeStagedTrackingReference: (input: { referenceId: string; targetBoardId: string; targetParentPlacementId: string | null; anchorPlacementId?: string | null; position?: 'before' | 'after' | 'append' }) => Promise<TaskTrackingReference | null>;
  removeTrackingReference: (referenceId: string) => Promise<void>;
  restoreTrackingReference: (referenceId: string) => Promise<TaskTrackingReference | null>;
  getProjectionNodesForBoard: (workspaceId: string, boardId: string, access?: { canEditCanonicalTask?: boolean; canManageReferenceHere?: boolean }) => TaskProjectionNode[];

  /**
   * 變更節點的階層關係 (拖曳到另一個父節點下)
   */
  moveNode: (id: string, newParentId: string | null) => void;

  // ===== 索引更新內部輔助 (不應導出給 UI 直接呼叫) =====
  _buildIndices: (nodesRecord: Record<string, TaskNode>) => void;

  // ===== 衍生狀態取得 (Derived State Getters) =====
  
  /** 取得某專案底下的最上層節點 (parentId 為 null 或 等於 boardId) */
  getRootNodesForBoard: (boardId: string) => TaskNode[];

  /** 取得某節點底下的所有直接子節點 */
  getChildNodes: (parentId: string) => TaskNode[];

  /**
   * 動態計算節點進度 (0~100)
   * 如果是 Task，返回狀態對應的進度；如果是 Group，遞迴計算所有子節點的平均進度。
   */
  getNodeProgress: (id: string) => number;

  // ===== 進度向上彙總 (Roll-up) 邏輯 =====
  
  /** 
   * 被動觸發：重新計算指定節點及其所有祖先節點的狀態
   * (當某個子節點狀態改變時呼叫此方法)
   */
  recalculateAncestorStatus: (nodeId: string) => void;

  // ===== 依賴關係排程 =====
  addDependency: (dep: Dependency) => void;
  removeDependency: (depId: string) => void;
  updateDependency: (depId: string, updates: Partial<Dependency>) => void;
  _hasCycle: (newDependency: Dependency, ignoreDepId?: string) => boolean;
  _applyDependencySchedule: (changedNodeId: string, source?: 'node' | 'dependency') => void;

  /**
   * 計算所有依賴的標籤 Map（排序穩定）
   * 設計意圖：統一標籤算法，確保 ListView 與 GanttView 顯示一致的字母標籤
   */
  getDependencyMarkers: (dependencies?: readonly Dependency[]) => Record<string, Array<{ id: string; label: string; role: 'active' | 'passive'; isSelf?: boolean; offset?: number }>>;

  /**
   * 取得節點的日期鎖定狀態（是否被依賴關係鎖定）
   * 設計意圖：只有「被動跟隨端」(toId) 的日期才被鎖定，主動驅動端不鎖定
   */
  getNodeLockStatus: (nodeId: string, customDeps?: Dependency[]) => { startLocked: boolean; endLocked: boolean; moveLocked: boolean };

  // ===== Import / Export =====
  exportData: () => void;
  importData: (jsonData: string) => void;
}

export type WbsStore = WbsBoardState & WbsBoardActions;

const mergeLocalUnplacedTasksForSetNodes = (
  incomingNodes: TaskNode[],
  currentNodes: Record<string, TaskNode>,
  options: SetNodesOptions = {},
  pendingPlacementNodeIds: Record<string, string> = {},
) => {
  const mergedNodes = new Map<string, TaskNode>();
  incomingNodes.forEach(node => mergedNodes.set(node.id, node));
  const scopedBoardIds = new Set(options.scopeBoardIds || []);

  if (options.preserveOutOfScope) {
    const hasScopedBoards = scopedBoardIds.size > 0;
    Object.values(currentNodes).forEach(task => {
      if (pendingPlacementNodeIds[task.id]) {
        mergedNodes.set(task.id, task);
        return;
      }
      if (
        isTaskWorkbenchUnplacedTask(task) ||
        (hasScopedBoards && scopedBoardIds.has(task.boardId)) ||
        mergedNodes.has(task.id)
      ) return;
      mergedNodes.set(task.id, task);
    });
  }

  [
    ...Object.values(currentNodes).filter(isTaskWorkbenchUnplacedTask),
    ...(isSupabaseBackend || isHttpBackend ? [] : readTaskWorkbenchUnplacedTasks()),
  ].forEach(task => {
    if (task.isArchived || mergedNodes.has(task.id)) return;
    mergedNodes.set(task.id, task);
  });

  return Array.from(mergedNodes.values());
};

// 進度計算輔助函數
const getStatusProgress = (status: TaskStatus): number => {
  switch (status) {
    case 'completed': return 100;
    case 'in_progress': return 50;
    case 'todo':
    case 'delayed':
    case 'onhold':
    case 'unsure':
    default: return 0;
  }
};


const normalizeTaskStatusNode = (node: TaskNode): TaskNode => {
  const status = normalizeManualTaskStatus(node.status);
  return status === node.status ? node : { ...node, status };
};

const normalizeTaskStatusUpdates = (updates: Partial<TaskNode>): Partial<TaskNode> => {
  if (updates.status === undefined) return updates;
  const status = normalizeManualTaskStatus(updates.status);
  return status === updates.status ? updates : { ...updates, status };
};

const getTaskAndAncestorIds = (
  taskId: string,
  nodes: Record<string, TaskNode>,
) => {
  const ids: string[] = [];
  const visited = new Set<string>();
  let currentId: string | null | undefined = taskId;

  while (currentId && currentId !== 'root' && nodes[currentId] && !visited.has(currentId)) {
    visited.add(currentId);
    ids.push(currentId);
    currentId = nodes[currentId].parentId;
  }

  return ids;
};

const getCurrentTaskFilters = () => useTaskFilterStore.getState().filters;

const buildChangedNodePatch = (
  oldNode: TaskNode,
  updates: Partial<TaskNode>
): { before: Partial<TaskNode>; after: Partial<TaskNode> } | null => {
  const normalizedUpdates = normalizeTaskStatusUpdates(updates);
  const before: Partial<TaskNode> = {};
  const after: Partial<TaskNode> = {};

  for (const key of Object.keys(normalizedUpdates) as Array<keyof TaskNode>) {
    if (normalizedUpdates[key] !== oldNode[key]) {
      (before as any)[key] = oldNode[key];
      (after as any)[key] = normalizedUpdates[key];
    }
  }

  return Object.keys(after).length > 0 ? { before, after } : null;
};

const persistNodeTransition = async (
  id: string,
  oldNode: TaskNode,
  newNode: TaskNode,
  updates: Partial<TaskNode>,
) => {
  const oldWasUnplaced = isTaskWorkbenchUnplacedTask(oldNode);
  const newIsUnplaced = isTaskWorkbenchUnplacedTask(newNode);

  if (newIsUnplaced) {
    await (newNode.isArchived
      ? persistRemoveTaskWorkbenchUnplacedTask(id, useAuthStore.getState().user?.uid)
      : persistTaskWorkbenchUnplacedTask(newNode, useAuthStore.getState().user?.uid, oldWasUnplaced ? oldNode : null));
    if (!oldWasUnplaced && oldNode.workspaceId && oldNode.boardId) {
      await nodeService.delete(oldNode.workspaceId, oldNode.boardId, id);
    }
    return;
  }

  if (newNode.workspaceId && newNode.boardId) {
    if (oldWasUnplaced) {
      await nodeService.create(newNode.workspaceId, newNode.boardId, newNode);
      await persistRemoveTaskWorkbenchUnplacedTask(id, useAuthStore.getState().user?.uid);
    } else if (oldNode.workspaceId !== newNode.workspaceId || oldNode.boardId !== newNode.boardId) {
      await nodeService.create(newNode.workspaceId, newNode.boardId, newNode);
      if (oldNode.workspaceId && oldNode.boardId) {
        await nodeService.delete(oldNode.workspaceId, oldNode.boardId, id);
      }
    } else {
      await nodeService.update(newNode.workspaceId, newNode.boardId, id, updates);
    }
  }
};

const createUpdateNodeOperationId = () => (
  `task-update-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
);

const getNodeHierarchyDepth = (nodeId: string, nodes: Record<string, TaskNode>) => {
  let depth = 0;
  let parentId = nodes[nodeId]?.parentId || null;
  const visited = new Set<string>([nodeId]);

  while (parentId && nodes[parentId] && !visited.has(parentId)) {
    visited.add(parentId);
    depth += 1;
    parentId = nodes[parentId].parentId || null;
  }

  return depth;
};

const createDependencyId = () =>
  `dep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const normalizeImportedDependencies = (
  dependencies: unknown,
  importedNodeIds: Set<string>
): Dependency[] => {
  if (!Array.isArray(dependencies)) return [];
  return dependencies
    .filter((dependency): dependency is Partial<Dependency> & { fromId: string; toId: string } =>
      Boolean(
        dependency
        && typeof dependency === 'object'
        && 'fromId' in dependency
        && 'toId' in dependency
        && typeof dependency.fromId === 'string'
        && typeof dependency.toId === 'string'
        && importedNodeIds.has(dependency.fromId)
        && importedNodeIds.has(dependency.toId)
      )
    )
    .map((dependency) => ({
      id: typeof dependency.id === 'string' && dependency.id.trim()
        ? dependency.id
        : createDependencyId(),
      fromId: dependency.fromId,
      fromSide: dependency.fromSide === 'end' ? 'end' : 'start',
      toId: dependency.toId,
      toSide: dependency.toSide === 'start' ? 'start' : 'end',
      offset: typeof dependency.offset === 'number' ? dependency.offset : 0,
    }));
};

const createNodeId = () =>
  `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const createNoteId = () =>
  `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

/**
 * 依賴標籤生成器（a, b, c, ..., aa, ab...）
 * 設計意圖：提供穩定、一致的字母標籤，作為模組級共用函式
 */
const getDependencyLabelHelper = (index: number): string => {
  let label = '';
  let i = index;
  while (i >= 0) {
    label = String.fromCharCode(97 + (i % 26)) + label;
    i = Math.floor(i / 26) - 1;
  }
  return label;
};

const getNodeDate = (node: TaskNode | undefined, side: Dependency['fromSide']) =>
  side === 'start' ? node?.startDate : node?.endDate;

const getDateShift = (fromDate: string | undefined, toDate: string | undefined) => {
  if (!fromDate || !toDate || !dayjs(fromDate).isValid() || !dayjs(toDate).isValid()) return 0;
  return dayjs(toDate).diff(dayjs(fromDate), 'day');
};

type TaskActivityDescriptor = {
  eventType: ActivityEventType;
  payload: Record<string, unknown>;
};

const logActivityBestEffort = (event: Parameters<typeof eventLogService.logActivity>[0]) => {
  eventLogService.logActivity(event).catch(error => {
    console.warn('[activityLog] Failed to write collaboration activity event:', error);
  });
};

const deleteCalendarEventBestEffort = (nodeId: string) => {
  import('../services/googleCalendarService')
    .then(({ googleCalendarService }) => googleCalendarService.deleteItem(nodeId))
    .catch(error => {
      console.warn('[calendarSync] Failed to delete synced task event:', error);
    });
};

const logTaskActivity = (
  node: TaskNode,
  eventType: ActivityEventType,
  payload: Record<string, unknown>
) => {
  if (!node.workspaceId || !node.boardId) return;
  logActivityBestEffort({
    workspaceId: node.workspaceId,
    boardId: node.boardId,
    eventType,
    entityTable: 'wbs_items',
    entityId: node.id,
    payload: {
      taskId: node.id,
      taskTitle: node.title,
      ...payload,
    },
  });
};

const commitMeetingTaskMutation = (
  beforeNode: TaskNode | null,
  afterNode: TaskNode,
  changedKeys: Array<keyof TaskNode>,
  mutationId: string,
) => useRecordStore.getState().commitMeetingTaskMutation({
  mutationId,
  beforeNode,
  afterNode,
  changedKeys,
}).catch(error => {
  console.error('[meetingLiveCapture] Failed to commit confirmed task mutation:', error);
  return 'failed' as const;
});

const logDependencyActivity = (
  boardNode: TaskNode | undefined,
  dependency: Dependency,
  eventType: ActivityEventType,
  payload: Record<string, unknown>
) => {
  if (!boardNode?.workspaceId || !boardNode.boardId) return;
  logActivityBestEffort({
    workspaceId: boardNode.workspaceId,
    boardId: boardNode.boardId,
    eventType,
    entityTable: 'wbs_dependencies',
    entityId: dependency.id,
    payload: {
      dependencyId: dependency.id,
      fromId: dependency.fromId,
      fromSide: dependency.fromSide,
      toId: dependency.toId,
      toSide: dependency.toSide,
      offset: dependency.offset ?? 0,
      ...payload,
    },
  });
};

const buildTaskUpdateActivities = (
  oldNode: TaskNode,
  newNode: TaskNode,
  updates: Partial<TaskNode>
): TaskActivityDescriptor[] => {
  const events: TaskActivityDescriptor[] = [];
  const sameIds = (left: string[], right: string[]) =>
    left.length === right.length && left.every((id, index) => id === right[index]);
  const oldPrimaryIds = getTaskAssigneeIds(oldNode);
  const newPrimaryIds = getTaskAssigneeIds(newNode);
  const getMemberName = (id: string) => {
    const member = useMemberStore.getState().boardMembers.find(item => item.userId === id);
    return member?.profile?.displayName || member?.profile?.email || null;
  };
  const getTagName = (id: string) => useTagStore.getState().tags.find(tag => tag.id === id)?.name || null;

  if (('assigneeIds' in updates || 'assigneeId' in updates) && !sameIds(oldPrimaryIds, newPrimaryIds)) {
    events.push({
      eventType: 'task_assigned',
      payload: {
        before: {
          assigneeIds: oldPrimaryIds,
          assigneeId: oldPrimaryIds[0] ?? null,
          assigneeNames: oldPrimaryIds.map(getMemberName),
        },
        after: {
          assigneeIds: newPrimaryIds,
          assigneeId: newPrimaryIds[0] ?? null,
          assigneeNames: newPrimaryIds.map(getMemberName),
        },
      },
    });
  }

  const oldCollaboratorIds = oldNode.collaboratorIds ?? [];
  const newCollaboratorIds = newNode.collaboratorIds ?? [];
  if ('collaboratorIds' in updates && !sameIds(oldCollaboratorIds, newCollaboratorIds)) {
    events.push({
      eventType: 'task_collaborators_changed',
      payload: {
        before: {
          collaboratorIds: oldCollaboratorIds,
          collaboratorNames: oldCollaboratorIds.map(getMemberName),
        },
        after: {
          collaboratorIds: newCollaboratorIds,
          collaboratorNames: newCollaboratorIds.map(getMemberName),
        },
      },
    });
  }

  if ('status' in updates) {
    events.push({
      eventType: 'task_status_changed',
      payload: {
        before: { status: oldNode.status },
        after: { status: newNode.status },
      },
    });
  }

  if ('parentId' in updates || 'order' in updates || 'kanbanStageId' in updates) {
    events.push({
      eventType: 'task_moved',
      payload: {
        before: {
          parentId: oldNode.parentId,
          order: oldNode.order,
          kanbanStageId: oldNode.kanbanStageId ?? null,
        },
        after: {
          parentId: newNode.parentId,
          order: newNode.order,
          kanbanStageId: newNode.kanbanStageId ?? null,
        },
      },
    });
  }

  if ('startDate' in updates || 'endDate' in updates || 'isDurationLocked' in updates) {
    events.push({
      eventType: 'task_dates_changed',
      payload: {
        before: {
          startDate: oldNode.startDate ?? null,
          endDate: oldNode.endDate ?? null,
          isDurationLocked: oldNode.isDurationLocked ?? false,
        },
        after: {
          startDate: newNode.startDate ?? null,
          endDate: newNode.endDate ?? null,
          isDurationLocked: newNode.isDurationLocked ?? false,
        },
      },
    });
  }

  if ('isArchived' in updates) {
    events.push({
      eventType: newNode.isArchived ? 'task_archived' : 'task_restored',
      payload: {
        before: { isArchived: oldNode.isArchived ?? false },
        after: { isArchived: newNode.isArchived ?? false },
      },
    });
  }

  if ('tagIds' in updates) {
    events.push({
      eventType: 'task_tags_changed',
      payload: {
        before: {
          tagIds: oldNode.tagIds ?? [],
          tagNames: (oldNode.tagIds ?? []).map(getTagName),
        },
        after: {
          tagIds: newNode.tagIds ?? [],
          tagNames: (newNode.tagIds ?? []).map(getTagName),
        },
      },
    });
  }

  return events;
};

type NodeBatchRecoveryDescriptor = Readonly<{
  version: 1;
  operationId: string;
  workspaceId: string;
  boardId: string;
  kind: NonNullable<CommitNodeBatchOptions['recoveryKind']>;
  createdAt: number;
  targetIds: readonly string[];
  expectedBeforeFingerprint: string;
  expectedAfterFingerprint: string;
  expectedPresentationBeforeFingerprint?: string;
  expectedPresentationAfterFingerprint?: string;
  phase: 'persisting' | 'compensating' | 'indeterminate';
  archiveTaskId?: string;
  archiveStateOnly?: boolean;
}>;

const pendingBatchOperations = new Set<string>();
const pendingBatchWrites = new Set<string>();
// After a reload we no longer have the old request handle. Give a recent
// journal time to settle before accepting a mixed database snapshot.
const mixedRecoveryGraceMs = 60_000;
const undatedRecoveryObservedAt = new Map<string, number>();

const withPendingBatchWork = async <T>(
  pending: Set<string>,
  operationId: string,
  run: () => Promise<T>,
): Promise<T> => {
  pending.add(operationId);
  try {
    return await run();
  } finally {
    pending.delete(operationId);
  }
};

const trackBatchOperation = <Args extends unknown[]>(
  prefix: string,
  run: (operationId: string, ...args: Args) => Promise<NodeBatchCommitOutcome>,
) => (...args: Args) => {
  const operationId = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return withPendingBatchWork(pendingBatchOperations, operationId, () => run(operationId, ...args));
};
const pendingBoardTaskOrders = new Set<string>();
const getArchiveRecoveryPrefix = (boardId: string) => `projed.mindmap.archive-recovery.v1.${encodeURIComponent(boardId)}:`;
const getNodeBatchRecoveryKey = (boardId: string, archiveTaskId?: string) => archiveTaskId
  ? getArchiveRecoveryPrefix(boardId) + archiveTaskId
  : `projed.mindmap.batch-recovery.v1.${boardId}`;

const listArchiveRecoveryIds = (boardId: string): string[] => {
  if (typeof window === 'undefined') return [];
  const prefix = getArchiveRecoveryPrefix(boardId);
  return Object.keys(window.sessionStorage)
    .filter(key => key.startsWith(prefix) && key.length > prefix.length)
    .map(key => key.slice(prefix.length));
};

const readNodeBatchRecovery = (boardId: string, archiveTaskId?: string): NodeBatchRecoveryDescriptor | null => {
  if (!boardId || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(getNodeBatchRecoveryKey(boardId, archiveTaskId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NodeBatchRecoveryDescriptor;
    return parsed?.version === 1
      && parsed.boardId === boardId
      && parsed.archiveTaskId === archiveTaskId
      && typeof parsed.operationId === 'string'
      && typeof parsed.workspaceId === 'string'
      && Array.isArray(parsed.targetIds)
      && parsed.targetIds.length > 0
      && parsed.targetIds.every(id => typeof id === 'string' && id.length > 0)
      && (!archiveTaskId || (parsed.targetIds.length === 1 && parsed.targetIds[0] === archiveTaskId))
      && typeof parsed.expectedBeforeFingerprint === 'string'
      && typeof parsed.expectedAfterFingerprint === 'string'
      ? parsed
      : null;
  } catch {
    return null;
  }
};

const hasCorruptNodeBatchRecovery = (boardId: string, archiveTaskId?: string) => {
  if (!boardId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getNodeBatchRecoveryKey(boardId, archiveTaskId)) !== null
      && readNodeBatchRecovery(boardId, archiveTaskId) === null;
  } catch {
    return true;
  }
};

const getBlockingBatchRecovery = (boardId: string, archiveTaskId?: string) => {
  if (hasCorruptNodeBatchRecovery(boardId)) return 'corrupt';
  const batch = readNodeBatchRecovery(boardId);
  if (batch && (!archiveTaskId || batch.targetIds.includes(archiveTaskId))) return 'pending';

  try {
    const ids = archiveTaskId ? [archiveTaskId] : listArchiveRecoveryIds(boardId);
    if (ids.some(id => hasCorruptNodeBatchRecovery(boardId, id))) return 'corrupt';
    if (ids.some(id => readNodeBatchRecovery(boardId, id))) return 'pending';
  } catch {
    return 'corrupt';
  }
  return null;
};

const listBoardOrderProtectedTasks = (boardId: string) => {
  try {
    const scopes = [undefined, ...listArchiveRecoveryIds(boardId)];
    if (scopes.some(id => hasCorruptNodeBatchRecovery(boardId, id))) return ['*'];
    return scopes.flatMap(id => [...(readNodeBatchRecovery(boardId, id)?.targetIds || [])]);
  } catch {
    return ['*'];
  }
};

const getBoardOrderUndoDestination = (
  node: TaskNode, destination: BoardTaskOrderDestination, nodes: Record<string, TaskNode>,
): BoardTaskOrderDestination => {
  if (destination.position === 'swap') return destination;
  const siblings = Object.values(nodes).filter(other => !other.isArchived && other.workspaceId === node.workspaceId
    && other.boardId === node.boardId && other.parentId === node.parentId).sort(compareBoardTaskOrder);
  const next = siblings[siblings.findIndex(other => other.id === node.id) + 1];
  return next
    ? { parentId: node.parentId, position: 'before', anchorId: next.id }
    : { parentId: node.parentId, position: 'append' };
};

const writeNodeBatchRecovery = (descriptor: NodeBatchRecoveryDescriptor) => {
  if (typeof window === 'undefined') return true;
  const key = getNodeBatchRecoveryKey(descriptor.boardId, descriptor.archiveTaskId);
  const serialized = JSON.stringify(descriptor);
  window.sessionStorage.setItem(key, serialized);
  return window.sessionStorage.getItem(key) === serialized;
};

const writeNodeBatchRecoveryPhase = (
  descriptor: NodeBatchRecoveryDescriptor,
  phase: NodeBatchRecoveryDescriptor['phase'],
) => {
  const next = { ...descriptor, phase };
  if (!writeNodeBatchRecovery(next)) throw new Error('無法更新批次復原階段。');
  return next;
};

const clearNodeBatchRecovery = (boardId: string, operationId: string, archiveTaskId?: string) => {
  if (typeof window === 'undefined') return;
  const current = readNodeBatchRecovery(boardId, archiveTaskId);
  if (current?.operationId === operationId) {
    window.sessionStorage.removeItem(getNodeBatchRecoveryKey(boardId, archiveTaskId));
    undatedRecoveryObservedAt.delete(operationId);
  }
};

const getRecoveryTaskShape = (node: TaskNode | undefined) => {
  if (!node) return null;
  const excluded = new Set([
    'storageId',
    'updatedAt',
    'isTrackingReference',
    'trackingReferenceId',
    'trackingReferenceParentPlacementId',
    'canonicalTaskId',
  ]);
  return Object.fromEntries(Object.entries(node).filter(([key, value]) => !excluded.has(key) && value !== undefined));
};

const canonicalizeRecoveryValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalizeRecoveryValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonicalizeRecoveryValue(nested)]),
    );
  }
  return value ?? null;
};

const hashRecoveryValue = (value: unknown) => {
  const serialized = JSON.stringify(canonicalizeRecoveryValue(value));
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a32:${(hash >>> 0).toString(16).padStart(8, '0')}`;
};

const getNodeBatchRecoveryFingerprint = (
  nodes: Readonly<Record<string, TaskNode>>,
  targetIds: readonly string[],
  archiveStateOnly?: boolean,
) => hashRecoveryValue(
  [...targetIds]
    .sort((left, right) => left.localeCompare(right))
    .map(id => [id, archiveStateOnly && nodes[id] ? { isArchived: Boolean(nodes[id].isArchived) } : getRecoveryTaskShape(nodes[id])]),
);

const applyBatchPatchesToSnapshot = (
  nodes: Readonly<Record<string, TaskNode>>,
  patches: BatchNodeUpdates,
) => {
  const next = { ...nodes };
  Object.entries(patches).forEach(([id, patch]) => {
    if (next[id]) next[id] = { ...next[id], ...patch };
  });
  return next;
};

const getBatchConvergence = (
  nodes: Record<string, TaskNode>,
  descriptor: NodeBatchRecoveryDescriptor,
) => {
  const fingerprint = getNodeBatchRecoveryFingerprint(nodes, descriptor.targetIds, descriptor.archiveStateOnly || Boolean(descriptor.archiveTaskId));
  // A legacy archive batch sets the flag on every target. Other task fields
  // can change independently before recovery reads the board again.
  if (descriptor.kind === 'archive'
    && descriptor.expectedPresentationBeforeFingerprint === undefined
    && descriptor.expectedPresentationAfterFingerprint === undefined
    && descriptor.targetIds.every(id => nodes[id]?.isArchived === true)) return 'after' as const;
  let presentationFingerprint: string | undefined;
  if (descriptor.expectedPresentationBeforeFingerprint !== undefined || descriptor.expectedPresentationAfterFingerprint !== undefined) {
    try {
      presentationFingerprint = typeof window === 'undefined'
        ? undefined
        : window.localStorage.getItem(`projed.mindmap.rootSides.${descriptor.boardId}`) || '{}';
    } catch {
      return 'mixed' as const;
    }
  }
  if (
    fingerprint === descriptor.expectedAfterFingerprint
    && (descriptor.expectedPresentationAfterFingerprint === undefined
      || presentationFingerprint === descriptor.expectedPresentationAfterFingerprint)
  ) return 'after' as const;
  if (
    fingerprint === descriptor.expectedBeforeFingerprint
    && (descriptor.expectedPresentationBeforeFingerprint === undefined
      || presentationFingerprint === descriptor.expectedPresentationBeforeFingerprint)
  ) return 'before' as const;
  return 'mixed' as const;
};

const withNodeBatchTimeout = async (promise: Promise<void>, timeoutMs: number) => {
  let timeoutId: number | undefined;
  try {
    return await Promise.race([
      promise.then(() => 'resolved' as const),
      new Promise<'timeout'>(resolve => {
        timeoutId = window.setTimeout(() => resolve('timeout'), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
};

const readBatchBoard = async (workspaceId: string, boardId: string): Promise<TaskNode[]> => {
  const controller = new AbortController();
  let timer: number | undefined;
  try {
    return await Promise.race([
      nodeService.listByProject(workspaceId, boardId, controller.signal),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          controller.abort();
          reject(new Error('確認操作結果逾時。'));
        }, 8_000);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
};

// Stable values keep memoized task rows unchanged when other tasks are edited.
const dateLocks = [false, true].flatMap(startLocked => [false, true].map(endLocked =>
  Object.freeze({ startLocked, endLocked, moveLocked: startLocked || endLocked })));

// Store writes replace the dependency array, so each snapshot owns its adjacency lists.
const dependencyIndexes = new WeakMap<Dependency[], {
  incoming: Map<string, Dependency[]>; outgoing: Map<string, Set<Dependency>>;
}>();
function dependencyIndex(dependencies: Dependency[]) {
  const cached = dependencyIndexes.get(dependencies);
  if (cached) return cached;
  const outgoing = new Map<string, Set<Dependency>>();
  const incoming = new Map<string, Dependency[]>();
  for (const dep of dependencies) {
    if (!outgoing.has(dep.fromId)) outgoing.set(dep.fromId, new Set());
    outgoing.get(dep.fromId)!.add(dep);
    if (!incoming.has(dep.toId)) incoming.set(dep.toId, []);
    incoming.get(dep.toId)!.push(dep);
  }
  const index = { incoming, outgoing };
  dependencyIndexes.set(dependencies, index);
  return index;
}

export const useWbsStore = create<WbsStore>((set, get) => ({
  nodes: {},
  boardNodesIndex: {},
  parentNodesIndex: {},
  dependencies: [],
  kanbanConfigs: {},
  loading: false,
  error: null,
  loadedBoardIds: [],
  pendingPlacementNodeIds: {},
  trackingReferences: [],
  stagedTrackingReferences: [],
  trackingReferenceCapability: { supported: false, reason: 'schema_not_ready' },

  _buildIndices: (nodesRecord) => {
    const boardIndex: Record<string, string[]> = {};
    const parentIndex: Record<string, string[]> = {};

    Object.values(nodesRecord).forEach(node => {
      if (node.isArchived) return; // 略過已封存刪除的節點

      // 構建 board 索引
      if (!boardIndex[node.boardId]) boardIndex[node.boardId] = [];
      boardIndex[node.boardId].push(node.id);

      // 構建 parent 索引 (根節點的 parentId 可能為 null，我們用字串 'root' 來代表，或者依賴板塊 ID)
      const pIdKey = node.parentId || 'root';
      if (!parentIndex[pIdKey]) parentIndex[pIdKey] = [];
      parentIndex[pIdKey].push(node.id);
    });

    set({ 
        boardNodesIndex: boardIndex, 
        parentNodesIndex: parentIndex 
    });
  },

  setNodes: (nodes, options = {}) => {
    const currentState = get();
    const nodesWithLocalUnplacedTasks = mergeLocalUnplacedTasksForSetNodes(
      nodes,
      currentState.nodes,
      options,
      currentState.pendingPlacementNodeIds,
    );
    const nodesRecord = nodesWithLocalUnplacedTasks.reduce((acc, node) => {
      const normalizedNode = normalizeTaskStatusNode(normalizeTaskAssignmentNode(node));
      acc[normalizedNode.id] = normalizedNode;

      return acc;
    }, {} as Record<string, TaskNode>);

    const loadedBoardIds = options.scopeBoardIds
      ? Array.from(new Set(options.preserveOutOfScope
        ? [...currentState.loadedBoardIds, ...options.scopeBoardIds]
        : options.scopeBoardIds))
      : Array.from(new Set(nodesWithLocalUnplacedTasks.map(node => node.boardId).filter(Boolean)));
    set({ nodes: nodesRecord, loadedBoardIds });
    get()._buildIndices(nodesRecord);
  },

  loadTrackingReferences: async (workspaceId) => {
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    try {
      const capability = await service.getCapability();
      if (!capability.supported) {
        set({ trackingReferences: [], stagedTrackingReferences: [], trackingReferenceCapability: capability });
        return;
      }
      const [references, stagedReferences] = await Promise.all([
        service.listByWorkspace(workspaceId),
        service.listStagedByWorkspace(workspaceId),
      ]);
      set({
        trackingReferences: references,
        stagedTrackingReferences: stagedReferences,
        trackingReferenceCapability: capability,
      });
      // A Supabase board load is intentionally scoped to the active board. A
      // cross-board reference still needs its canonical source task hydrated,
      // but that read must follow the derived-reference permission path rather
      // than failing just because the source Board itself is private.
      const missingTaskIds = Array.from(new Set(
        [...references, ...stagedReferences]
          .filter(reference => !get().nodes[reference.taskId])
          .map(reference => reference.taskId),
      ));
      if (missingTaskIds.length > 0 && service.listCanonicalTasksByIds) {
        try {
          const canonicalTasks = await service.listCanonicalTasksByIds(workspaceId, missingTaskIds);
          if (canonicalTasks.length > 0) get().setNodes(canonicalTasks, { preserveOutOfScope: true });
        } catch (error) {
          // Keep the reference list usable even if canonical hydration is
          // temporarily unavailable; the next sync/focus refresh retries it.
          console.warn('[taskTracking] Canonical derived-read hydration failed:', error);
        }
      }

      // Local-test and legacy providers may not implement the derived-read
      // helper. Fall back per source Board so one unreadable Board never hides
      // references that were already returned for a readable target Board.
      const missingSourceBoards = Array.from(new Set(
        [...references, ...stagedReferences]
          .filter(reference => !get().nodes[reference.taskId])
          .map(reference => reference.sourceBoardId || ('boardId' in reference ? reference.boardId : reference.originalBoardId))
          .filter(Boolean),
      ));
      if (missingSourceBoards.length > 0) {
        const sourceResults = await Promise.all(missingSourceBoards.map(async boardId => {
          try {
            return await nodeService.listByProject(workspaceId, boardId);
          } catch (error) {
            console.warn('[taskTracking] Source Board hydration skipped:', { workspaceId, boardId, error });
            return [];
          }
        }));
        const sourceNodes = sourceResults.flat();
        if (sourceNodes.length > 0) get().setNodes(sourceNodes, { preserveOutOfScope: true });
      }
    } catch (error) {
      console.warn('[taskTracking] Failed to hydrate references:', error);
      set({ trackingReferenceCapability: { supported: false, reason: 'schema_not_ready' } });
    }
  },

  createTrackingReference: async (taskId) => {
    const task = get().nodes[taskId];
    if (!task || task.isArchived || !task.workspaceId || !task.boardId) return null;
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    const createdReference = await service.create(task.workspaceId, {
      sourcePlacementId: primaryPlacementId(taskId),
      clientPlatform: 'web',
    });
    const reference = { ...createdReference, taskId: task.id, workspaceId: task.workspaceId, boardId: task.boardId };
    set(state => ({ trackingReferences: [...state.trackingReferences.filter(item => item.id !== reference.id), reference] }));
    useUndoStore.getState().pushUndo({
      label: '建立追蹤副本',
      undo: () => get().removeTrackingReference(reference.id),
      redo: () => get().restoreTrackingReference(reference.id).then(() => undefined),
    });
    return reference;
  },

  moveTrackingReference: async ({ referenceId, targetBoardId, targetParentPlacementId, anchorPlacementId, position }) => {
    const reference = get().trackingReferences.find(item => item.id === referenceId && !item.removedAt);
    if (!reference) return null;
    const originalSibling = get().trackingReferences
      .filter(item => !item.removedAt
        && item.id !== reference.id
        && item.boardId === reference.boardId
        && item.parentPlacementId === reference.parentPlacementId
        && item.order > reference.order)
      .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))[0];
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    const movedResult = await service.move(reference.workspaceId, {
      sourcePlacementId: referenceId,
      expectedRevision: reference.revision,
      targetBoardId,
      targetParentPlacementId,
      anchorPlacementId,
      position,
      clientPlatform: 'web',
    });
    const moved = { ...movedResult, taskId: reference.taskId, workspaceId: reference.workspaceId, boardId: targetBoardId, sourceBoardId: reference.sourceBoardId };
    // A move RPC updates the complete tracking subtree and may normalize the
    // destination siblings.  Re-read the workspace scope so the normalized
    // placement state (including child board IDs and sibling order) cannot
    // drift from the provider.  Preserve local tombstones used by undo.
    let fresh: TaskTrackingReference[] | null = null;
    try {
      fresh = await service.listByWorkspace(reference.workspaceId);
    } catch (error) {
      // The command already committed; a recovery read must not surface as a
      // false mutation failure.  Keep the root result and let the next reload
      // reconcile the complete scope.
      console.warn('[taskTracking] Move committed but refresh failed:', error);
    }
    if (!fresh) {
      set(state => ({ trackingReferences: state.trackingReferences.map(item => item.id === moved.id ? moved : item) }));
      useUndoStore.getState().pushUndo({
        label: '移動追蹤副本',
        undo: () => get().moveTrackingReference({ referenceId, targetBoardId: reference.boardId, targetParentPlacementId: reference.parentPlacementId, anchorPlacementId: originalSibling?.id ?? null, position: originalSibling ? 'before' : 'append' }).then(() => undefined),
        redo: () => get().moveTrackingReference({ referenceId, targetBoardId, targetParentPlacementId, anchorPlacementId: anchorPlacementId ?? null, position }).then(() => undefined),
      });
      return moved;
    }
    set(state => {
      const freshById = new Map(fresh.map(item => [item.id, item]));
      const retained = state.trackingReferences.filter(item =>
        item.workspaceId !== reference.workspaceId || (!freshById.has(item.id) && Boolean(item.removedAt)),
      );
      return { trackingReferences: [...retained, ...fresh] };
    });
    useUndoStore.getState().pushUndo({
      label: '移動追蹤副本',
      undo: () => get().moveTrackingReference({
          referenceId,
          targetBoardId: reference.boardId,
          targetParentPlacementId: reference.parentPlacementId,
          anchorPlacementId: originalSibling?.id ?? null,
          position: originalSibling ? 'before' : 'append',
        }).then(() => undefined),
      redo: () => get().moveTrackingReference({
          referenceId,
          targetBoardId,
          targetParentPlacementId,
          anchorPlacementId: anchorPlacementId ?? null,
          position,
        }).then(() => undefined),
    });
    return moved;
  },

  stageTrackingReference: async (referenceId) => {
    const reference = get().trackingReferences.find(item => item.id === referenceId && !item.removedAt);
    if (!reference) return null;
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    const staged = await service.stage(reference.workspaceId, {
      sourcePlacementId: referenceId,
      expectedRevision: reference.revision,
      clientPlatform: 'web',
    });
    try {
      const [freshReferences, freshStaged] = await Promise.all([
        service.listByWorkspace(reference.workspaceId),
        service.listStagedByWorkspace(reference.workspaceId),
      ]);
      set(state => ({
        trackingReferences: [
          ...state.trackingReferences.filter(item => item.workspaceId !== reference.workspaceId || Boolean(item.removedAt)),
          ...freshReferences,
        ],
        stagedTrackingReferences: [
          ...state.stagedTrackingReferences.filter(item => item.workspaceId !== reference.workspaceId),
          ...freshStaged,
        ],
      }));
    } catch (error) {
      console.warn('[taskTracking] Stage committed but refresh failed:', error);
      const stagedIds = new Set(getReferenceSubtree(get().trackingReferences, referenceId).map(item => item.id));
      set(state => ({
        trackingReferences: state.trackingReferences.filter(item => !stagedIds.has(item.id)),
        stagedTrackingReferences: [
          ...state.stagedTrackingReferences.filter(item => item.referenceId !== staged.referenceId),
          { ...staged, taskId: reference.taskId, workspaceId: reference.workspaceId, sourceBoardId: reference.sourceBoardId, originalBoardId: reference.boardId },
        ],
      }));
    }
    return staged;
  },

  placeStagedTrackingReference: async ({ referenceId, targetBoardId, targetParentPlacementId, anchorPlacementId, position }) => {
    const staged = get().stagedTrackingReferences.find(item => item.referenceId === referenceId);
    if (!staged) return null;
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    const placedResult = await service.placeStaged(staged.workspaceId, {
      sourcePlacementId: referenceId,
      expectedRevision: staged.revision,
      targetBoardId,
      targetParentPlacementId,
      anchorPlacementId,
      position,
      clientPlatform: 'web',
    });
    const placed = {
      ...placedResult,
      taskId: staged.taskId,
      workspaceId: staged.workspaceId,
      boardId: targetBoardId,
      sourceBoardId: staged.sourceBoardId,
    };
    try {
      const [freshReferences, freshStaged] = await Promise.all([
        service.listByWorkspace(staged.workspaceId),
        service.listStagedByWorkspace(staged.workspaceId),
      ]);
      set(state => ({
        trackingReferences: [
          ...state.trackingReferences.filter(item => item.workspaceId !== staged.workspaceId || Boolean(item.removedAt)),
          ...freshReferences,
        ],
        stagedTrackingReferences: [
          ...state.stagedTrackingReferences.filter(item => item.workspaceId !== staged.workspaceId),
          ...freshStaged,
        ],
      }));
    } catch (error) {
      console.warn('[taskTracking] Staged placement committed but refresh failed:', error);
      set(state => ({
        trackingReferences: [...state.trackingReferences.filter(item => item.id !== placed.id), placed],
        stagedTrackingReferences: state.stagedTrackingReferences.filter(item => item.referenceId !== referenceId),
      }));
    }
    return placed;
  },

  removeTrackingReference: async (referenceId) => {
    const reference = get().trackingReferences.find(item => item.id === referenceId && !item.removedAt);
    if (!reference) return;
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    await service.remove(reference.workspaceId, { sourcePlacementId: referenceId, expectedRevision: reference.revision, clientPlatform: 'web' });
    const removedIds = new Set(getReferenceSubtree(get().trackingReferences, referenceId).map(item => item.id));
    set(state => ({ trackingReferences: state.trackingReferences.map(item => removedIds.has(item.id) ? { ...item, removedAt: Date.now(), revision: item.revision + 1 } : item) }));
    useUndoStore.getState().pushUndo({
      label: '移除此處追蹤',
      undo: () => get().restoreTrackingReference(referenceId).then(() => undefined),
      redo: () => get().removeTrackingReference(referenceId),
    });
  },

  restoreTrackingReference: async (referenceId) => {
    const reference = get().trackingReferences.find(item => item.id === referenceId && item.removedAt);
    if (!reference) return null;
    const service = getTaskTrackingReferenceService(() => Object.values(get().nodes));
    const restored = await service.restore(reference.workspaceId, { sourcePlacementId: referenceId, expectedRevision: reference.revision, clientPlatform: 'web' });
    const normalizedRestored = { ...restored, taskId: reference.taskId, workspaceId: reference.workspaceId, boardId: reference.boardId, sourceBoardId: reference.sourceBoardId };
    // Restore RPC restores the entire reference subtree.  Refresh the active
    // workspace scope so nested placements become visible together; retain
    // unrelated tombstones for ordinary undo history.
    let fresh: TaskTrackingReference[] | null = null;
    try {
      fresh = await service.listByWorkspace(reference.workspaceId);
    } catch (error) {
      console.warn('[taskTracking] Restore committed but refresh failed:', error);
    }
    if (!fresh) {
      set(state => ({ trackingReferences: state.trackingReferences.map(item => item.id === normalizedRestored.id ? normalizedRestored : item) }));
      return normalizedRestored;
    }
    set(state => {
      const freshById = new Map(fresh.map(item => [item.id, item]));
      const retained = state.trackingReferences.filter(item =>
        item.workspaceId !== reference.workspaceId || (!freshById.has(item.id) && Boolean(item.removedAt)),
      );
      return { trackingReferences: [...retained, ...fresh] };
    });
    return normalizedRestored;
  },

  getProjectionNodesForBoard: (workspaceId, boardId, access = {}) => buildProjectionNodes(
    Object.values(get().nodes).filter(node => node.workspaceId === workspaceId),
    get().trackingReferences,
    boardId,
    { canEditCanonicalTask: access.canEditCanonicalTask ?? false, canManageReferenceHere: access.canManageReferenceHere ?? false },
  ),

  hydrateUnplacedTasks: (tasks) => {
    if (tasks.length === 0) return;
    const currentNodes = get().nodes;
    const nextNodes = { ...currentNodes };
    tasks.forEach(task => {
      const normalizedNode = normalizeTaskStatusNode(normalizeTaskAssignmentNode(task));
      if (!normalizedNode.isArchived && isTaskWorkbenchUnplacedTask(normalizedNode)) {
        nextNodes[normalizedNode.id] = normalizedNode;
      }
    });
    set({ nodes: nextNodes });
    get()._buildIndices(nextNodes);
  },

  addNode: (node) => {
    const normalizedNode = normalizeTaskStatusNode(normalizeTaskAssignmentNode(node));
    const publishNode = () => {
      const updatedNodes = { ...get().nodes, [normalizedNode.id]: normalizedNode };
      set({ nodes: updatedNodes });
      get()._buildIndices(updatedNodes);
      useUndoStore.getState().pushUndo({
        label: '新增任務',
        undo: () => get().archiveNode(normalizedNode.id),
        redo: () => get().addNode(normalizedNode),
      });
    };

    const isUnplacedTask = isTaskWorkbenchUnplacedTask(normalizedNode);
    const creationActivityPayload = {
      after: {
        parentId: normalizedNode.parentId,
        status: normalizedNode.status,
        assigneeIds: getTaskAssigneeIds(normalizedNode),
        assigneeId: normalizedNode.assigneeId ?? null,
        collaboratorIds: normalizedNode.collaboratorIds ?? [],
        startDate: normalizedNode.startDate ?? null,
        endDate: normalizedNode.endDate ?? null,
        order: normalizedNode.order,
      },
    };
    const recordCreation = async () => {
      logTaskActivity(normalizedNode, 'task_created', creationActivityPayload);
      await commitMeetingTaskMutation(null, normalizedNode, ['title', 'status', 'description', 'detailNotes', 'startDate', 'endDate', 'isDurationLocked', 'assigneeIds', 'assigneeId', 'collaboratorIds', 'tagIds', 'isArchived'], `task-create-${normalizedNode.id}-${Date.now().toString(36)}`);
    };

    publishNode();

    // 同步寫入資料來源；未歸位任務是工作台本機位置，不寫入假看板路徑。
    if (isUnplacedTask) {
        void persistTaskWorkbenchUnplacedTask(normalizedNode, useAuthStore.getState().user?.uid)
          .then(() => commitMeetingTaskMutation(null, normalizedNode, ['title'], `task-create-${normalizedNode.id}-${Date.now().toString(36)}`))
          .catch(error => console.warn('[WbsStore] Unplaced creation remains local; cloud persistence failed.', error));
    } else if (normalizedNode.workspaceId && normalizedNode.boardId) {
        const workspaceId = normalizedNode.workspaceId;
        const boardId = normalizedNode.boardId;
         void persistTaskCreationBeforeActivity(
           () => nodeService.create(workspaceId, boardId, normalizedNode),
           recordCreation,
         ).catch(error => {
          console.error('[wbsStore] Failed to persist created task before activity logging:', error);
        });
    }
  },

  commitBoardTaskOrder: async (intent) => {
    const { workspaceId, boardId } = intent;
    const userId = useAuthStore.getState().user?.uid;
    if (!workspaceId || !boardId || !userId) throw new Error('無法確認任務看板或登入狀態。');
    const id = intent.kind === 'create' ? intent.node.id : intent.taskId;
    const scope = JSON.stringify([userId, workspaceId, boardId]);
    if (pendingBoardTaskOrders.has(scope)) throw new Error('看板排序正在儲存。');
    pendingBoardTaskOrders.add(scope);
    try {
      const beforeNodes = get().nodes;
      const previous = beforeNodes[id];
      const undoDestination = intent.kind === 'move' && previous
        ? getBoardOrderUndoDestination(previous, intent.destination, beforeNodes) : null;
      const activeAccess = useMemberStore.getState().currentBoardAccess;
      const cachedAccess = activeAccess?.workspaceId === workspaceId && activeAccess.boardId === boardId ? activeAccess : null;
      const access = isSupabaseBackend ? cachedAccess : await memberService.getCurrentBoardAccess(workspaceId, boardId, userId);
      if (!isSupabaseBackend && !access?.capabilities.includes(intent.kind === 'create' ? 'create_task' : 'move_task')) {
        throw new Error('沒有權限變更此看板的任務。');
      }
      if (useAuthStore.getState().user?.uid !== userId) throw new Error('登入狀態已變更。');
      const result = await nodeService.commitBoardOrder({
        ...intent,
        protectedTaskIds: listBoardOrderProtectedTasks(boardId),
      }, Boolean(access?.capabilities.includes('edit_task')));
      const canonical = result.nodes.find(node => node.id === id);
      if (!canonical) throw new Error('資料庫未回傳已確認的任務。');
      if (useAuthStore.getState().user?.uid !== userId) throw new Error('登入狀態已變更。');
      const nextNodes = { ...get().nodes };
      for (const patch of result.nodes) {
        const node = intent.kind === 'create' && patch.id === id ? intent.node : nextNodes[patch.id];
        if (!node || node.workspaceId !== workspaceId || node.boardId !== boardId) continue;
        nextNodes[patch.id] = { ...node, ...patch };
      }
      const task = nextNodes[id];
      if (!task || task.workspaceId !== workspaceId || task.boardId !== boardId) {
        throw new Error('任務已儲存，請重新載入看板。');
      }
      set({ nodes: nextNodes });
      get()._buildIndices(nextNodes);

      const operationId = createUpdateNodeOperationId();
      if (intent.kind === 'create') {
        logTaskActivity(task, 'task_created', { after: { parentId: task.parentId, order: task.order, status: task.status } });
        void commitMeetingTaskMutation(null, task, ['title', 'status', 'detailNotes'], operationId);
      } else if (previous) {
        buildTaskUpdateActivities(previous, task, { parentId: task.parentId, order: task.order }).forEach(event => {
          logTaskActivity(task, event.eventType, event.payload);
        });
        void commitMeetingTaskMutation(previous, task, ['parentId', 'order'], operationId);
      }
      if (result.reopenedParent && task.parentId) {
        const parent = nextNodes[task.parentId];
        const priorParent = beforeNodes[task.parentId];
        if (parent && priorParent) {
          buildTaskUpdateActivities(priorParent, parent, { status: parent.status }).forEach(event => logTaskActivity(parent, event.eventType, event.payload));
          void commitMeetingTaskMutation(priorParent, parent, ['status'], `${operationId}:parent`);
        }
      }
      if (intent.kind === 'create' && access?.capabilities.includes('delete_task')) {
        const setArchiveState = async (isArchived: boolean) => {
          const outcome = await get().commitNodeBatch({ [id]: { isArchived } }, { recoveryKind: isArchived ? 'archive' : 'undo' });
          if (outcome.status !== 'committed') throw new Error(outcome.error || '無法復原新增任務。');
        };
        useUndoStore.getState().pushUndo({
          label: '新增任務', entityIds: [id],
          undo: () => setArchiveState(true), redo: () => setArchiveState(false),
        });
      } else if (intent.kind === 'move' && previous && undoDestination) {
        useUndoStore.getState().pushUndo({
          label: '移動任務位置', entityIds: [id],
          undo: async () => { await get().commitBoardTaskOrder({ ...intent, destination: undoDestination, sourceParentId: task.parentId }); },
          redo: async () => { await get().commitBoardTaskOrder(intent); },
        });
      }
      return task;
    } finally {
      pendingBoardTaskOrders.delete(scope);
    }
  },

  duplicateNodeTree: async (id, options = {}) => {
    const state = get();
    const sourceNode = state.nodes[id];
    if (!sourceNode || sourceNode.isArchived) return null;

    const includeInternalDependencies = options.includeInternalDependencies ?? true;
    if (includeInternalDependencies && options.canCreateDependency === false) {
      const sourceIds = new Set<string>();
      const pending = [id];
      while (pending.length) {
        const taskId = pending.pop()!;
        const node = state.nodes[taskId];
        if (!node || node.isArchived || sourceIds.has(taskId)) continue;
        sourceIds.add(taskId);
        for (const childId of state.parentNodesIndex[taskId] || []) pending.push(childId);
      }
      if (state.dependencies.some(dep => sourceIds.has(dep.fromId) && sourceIds.has(dep.toId))) {
        throw new Error('複製此任務需要建立依賴關係權限，否則無法完整複製子樹內部依賴。');
      }
    }

    const now = Date.now();
    const parentKey = sourceNode.parentId || 'root';
    const siblings = (state.parentNodesIndex[parentKey] || [])
      .map(siblingId => state.nodes[siblingId])
      .filter((sibling): sibling is TaskNode => Boolean(sibling) && sibling.boardId === sourceNode.boardId && !sibling.isArchived)
      .sort((a, b) => a.order - b.order);
    const currentIndex = siblings.findIndex(sibling => sibling.id === sourceNode.id);
    const copiedRootOrder = currentIndex >= 0 ? currentIndex + 1 : siblings.length;
    const siblingOrderAfter = Object.fromEntries(siblings.map((sibling, index) => [
      sibling.id,
      index <= currentIndex ? index : index + 1,
    ]));
    const changedSiblingOrders = siblings
      .filter(sibling => sibling.order !== siblingOrderAfter[sibling.id])
      .map(sibling => ({ id: sibling.id, data: { order: siblingOrderAfter[sibling.id] } }));

    const clonePlan = buildTaskTreeClonePlan({
      sourceRootIds: [sourceNode.id],
      sourceNodes: state.nodes,
      dependencies: state.dependencies,
      destinationParentId: sourceNode.parentId || null,
      rootOrders: { [sourceNode.id]: copiedRootOrder },
      now,
      createTaskId: createNodeId,
      createNoteId,
      createDependencyId,
      includeInternalDependencies,
    });
    const copiedNodes = clonePlan.nodes.map(node => normalizeTaskStatusNode(normalizeTaskAssignmentNode(node)));
    const copiedDependencies = [...clonePlan.dependencies];

    const outcome = await get().commitNodeForestCreate({
      nodes: copiedNodes,
      dependencies: copiedDependencies,
      existingUpdatesById: Object.fromEntries(changedSiblingOrders.map(({ id, data }) => [id, data])),
      label: '複製任務',
    });
    if (outcome.status !== 'committed') {
      throw new Error(outcome.error || `複製任務失敗：${outcome.status}`);
    }

    return {
      rootId: clonePlan.rootIds[0] || copiedNodes[0].id,
      nodeCount: copiedNodes.length,
      dependencyCount: copiedDependencies.length,
    };
  },

  commitTaskNotes: async (id, expected, next, options = {}) => {
    const oldNode = get().nodes[id];
    if (!oldNode) throw new Error('Task note compare-and-set target does not exist.');
    if (oldNode.isArchived) throw new Error('Task note compare-and-set target is archived.');
    const operationAccountId = useAuthStore.getState().user?.uid;
    const ownsCurrentTask = () => {
      const current = get().nodes[id];
      return useAuthStore.getState().user?.uid === operationAccountId
        && Boolean(current && !current.isArchived
          && current.workspaceId === oldNode.workspaceId && current.boardId === oldNode.boardId);
    };

    let outcome: TaskNoteCompareAndSetResult;
    if (isTaskWorkbenchUnplacedTask(oldNode)) {
      const current = taskNoteSnapshotFromNode(oldNode);
      if (!areTaskNoteSnapshotsEqual(current, expected)) {
        outcome = { status: 'conflict', snapshot: current };
      } else {
        const persisted: TaskNotePersistenceSnapshot = {
          detailNotes: next.detailNotes,
          description: next.description,
          updatedAt: Date.now(),
        };
        await persistTaskWorkbenchUnplacedTask({
          ...oldNode,
          detailNotes: persisted.detailNotes,
          description: persisted.description ?? undefined,
          updatedAt: persisted.updatedAt,
        }, operationAccountId, oldNode);
        outcome = { status: 'persisted', snapshot: persisted };
      }
    } else {
      outcome = await nodeService.compareAndSetNotes(
        oldNode.workspaceId,
        oldNode.boardId,
        id,
        expected,
        next,
      );
    }

    // A previous request can commit at the provider but lose its response.
    // Retrying the same desired snapshot is therefore an idempotent success,
    // not a user-visible conflict.
    if (outcome.status === 'conflict' && areTaskNoteSnapshotsEqual(outcome.snapshot, next)) {
      outcome = { status: 'persisted', snapshot: outcome.snapshot };
    }

    // Provider completion can arrive after logout, board moves or deletion.
    // It must never reconcile into a different account/task ownership session.
    if (!ownsCurrentTask()) throw new Error('Task note editing session changed before completion.');

    const currentNode = get().nodes[id];
    if (!currentNode) return outcome;
    const reconciledNode: TaskNode = {
      ...currentNode,
      detailNotes: outcome.snapshot.detailNotes,
      description: outcome.snapshot.description ?? undefined,
      updatedAt: outcome.snapshot.updatedAt ?? currentNode.updatedAt,
    };
    set(state => ({ nodes: { ...state.nodes, [id]: reconciledNode } }));
    if (outcome.status === 'conflict') return outcome;

    const beforeNode: TaskNode = {
      ...oldNode,
      detailNotes: expected.detailNotes,
      description: expected.description ?? undefined,
    };
    const operationId = createUpdateNodeOperationId();
    await commitMeetingTaskMutation(beforeNode, reconciledNode, ['detailNotes', 'description'], operationId);

    if (!ownsCurrentTask()) throw new Error('Task note editing session changed before completion.');

    if (!options.skipUndo) {
      const persisted = outcome.snapshot;
      const commitOrThrow = async (
        from: TaskNotePersistenceSnapshot,
        to: TaskNotePersistenceSnapshot,
      ) => {
        const result = await get().commitTaskNotes(id, from, to, { skipUndo: true });
        if (result.status === 'conflict') {
          throw new Error('備註已在其他地方更新，無法套用復原或重做。');
        }
      };
      useUndoStore.getState().pushUndo({
        label: '修改任務',
        scope: 'task',
        entityIds: [id],
        undo: () => commitOrThrow(persisted, expected),
        redo: () => commitOrThrow(expected, persisted),
      });
    }

    return outcome;
  },

  updateNode: (id, updates, options): UpdateNodeDispatchResult => {
    const state = get();
    const operationAccountId = useAuthStore.getState().user?.uid;
    if (!state.nodes[id]) return { accepted: false, reason: 'missing_node' };

    const oldNode = state.nodes[id];
    const normalizedUpdates = normalizeTaskAssignmentUpdates(
      oldNode,
      normalizeTaskStatusUpdates(updates),
    );

    // 比對實質變更，供 undo 使用
    const oldValues: Partial<TaskNode> = {};
    let hasChanges = false;
    for (const key of Object.keys(normalizedUpdates) as Array<keyof TaskNode>) {
        if (normalizedUpdates[key] !== oldNode[key]) {
            (oldValues as any)[key] = oldNode[key];
            hasChanges = true;
        }
    }
    if (!hasChanges && !options?.forcePersistence) {
      return { accepted: false, reason: 'no_changes' };
    }

    const newNode = { ...oldNode, ...normalizedUpdates, updatedAt: Date.now() };
    const updatedNodes = { ...state.nodes, [id]: newNode };
    const statusChanged = 'status' in normalizedUpdates && normalizedUpdates.status !== oldNode.status;
    const statusChainIds = statusChanged ? getTaskAndAncestorIds(id, state.nodes) : [];
    const baselineStatusesByTaskId = new Map(
      statusChainIds.map(taskId => [
        taskId,
        getDeferredTaskStatusForFilters(taskId, state.nodes[taskId].status),
      ]),
    );
    
    set({ nodes: updatedNodes });

    // 同步更新索引
    if (
        ('parentId' in normalizedUpdates && normalizedUpdates.parentId !== oldNode.parentId) || 
        ('isArchived' in normalizedUpdates && normalizedUpdates.isArchived !== oldNode.isArchived) ||
        ('workspaceId' in normalizedUpdates && normalizedUpdates.workspaceId !== oldNode.workspaceId) ||
        ('boardId' in normalizedUpdates && normalizedUpdates.boardId !== oldNode.boardId) ||
        ('order' in normalizedUpdates && normalizedUpdates.order !== oldNode.order)
    ) {
        get()._buildIndices(updatedNodes);
    }

    // 若狀態改變，觸發 Roll-up
    if (statusChanged) {
        // 同步執行，確保父節點狀態可以立即在目前的 Render Cycle 被更新
        get().recalculateAncestorStatus(id);

        const currentNodes = get().nodes;
        const activeBoardId = useBoardStore.getState().activeBoardId;
        const taskFilters = getCurrentTaskFilters();
        const statusChanges = statusChainIds.flatMap(taskId => {
          const currentNode = currentNodes[taskId];
          const baselineStatus = baselineStatusesByTaskId.get(taskId);
          if (!currentNode || baselineStatus === undefined) return [];
          return [{
            taskId,
            baselineStatus,
            currentStatus: currentNode.status,
          }];
        });
        const affectsFilterResult = Boolean(activeBoardId) && statusChanges.some(change => {
          const currentNode = currentNodes[change.taskId];
          if (!currentNode || currentNode.isArchived || currentNode.boardId !== activeBoardId) return false;
          return matchesTaskFiltersWithStatus(currentNode, taskFilters, change.baselineStatus)
            !== matchesTaskFiltersWithStatus(currentNode, taskFilters, change.currentStatus);
        });

        useDeferredTaskFilterRefreshStore.getState().reconcileStatusOperation(
          id,
          statusChanges,
          affectsFilterResult,
        );
    }

    const newIsUnplaced = isTaskWorkbenchUnplacedTask(newNode);
    const operationId = createUpdateNodeOperationId();
    // A delayed acknowledgement and canonical recovery may race. Publish effects once.
    let confirmed = false;
    const confirmReadback = () => {
      if (confirmed || options?.skipPersistence || useAuthStore.getState().user?.uid !== operationAccountId) return;
      confirmed = true;
      void commitMeetingTaskMutation(oldNode, newNode, Object.keys(normalizedUpdates) as Array<keyof TaskNode>, operationId);
      if (!options?.skipActivity && !newIsUnplaced) {
        buildTaskUpdateActivities(oldNode, newNode, normalizedUpdates).forEach(event =>
          logTaskActivity(newNode, event.eventType, event.payload));
      }
      if (normalizedUpdates.isArchived === true && oldNode.isArchived !== true) deleteCalendarEventBestEffort(id);
      const current = get().nodes[id];
      const datesChanged = oldNode.startDate !== newNode.startDate || oldNode.endDate !== newNode.endDate;
      if (datesChanged && current && current.workspaceId === newNode.workspaceId && current.boardId === newNode.boardId
        && (current.startDate || null) === (newNode.startDate || null)
        && (current.endDate || null) === (newNode.endDate || null)) get()._applyDependencySchedule(id, 'node');
    };
    let completion: Promise<'persisted' | 'failed'>;
    if (!options?.skipPersistence) {
      const persistence = persistNodeTransition(id, oldNode, newNode, normalizedUpdates);
      completion = persistence.then(
        async () => {
          try {
            options?.onPersistSuccess?.();
          } catch (callbackError) {
            console.error('[WbsStore] Persist success callback failed:', callbackError);
          }
          confirmReadback();
          return 'persisted' as const;
        },
        (error) => {
          if (isHttpBackend && useAuthStore.getState().user?.uid === operationAccountId) {
            // Keep the modal's draft separate. Never roll back over a newer edit or a remote refresh.
            if (!newIsUnplaced && get().nodes[id] === newNode && !taskDetailsWriteOutcomeUnknown(error)) {
              set(state => ({ nodes: { ...state.nodes, [id]: oldNode } }));
              if ('parentId' in normalizedUpdates || 'order' in normalizedUpdates || 'isArchived' in normalizedUpdates)
                get()._buildIndices(get().nodes);
            }
            if (!options?.onPersistError) {
              const failure = taskDetailsSaveFailure('fields', error);
              const message = describeTaskDetailsSaveFailure(failure, taskDetailsWriteOutcomeUnknown(error));
              const saved = operationAccountId && !newIsUnplaced && oldNode.boardId === newNode.boardId
                ? checkpointInlineEdit(operationAccountId, operationId, oldNode, newNode, normalizedUpdates, failure)
                : Promise.resolve(false);
              void saved.then(ok => ok ? ' 可在任務詳情確認草稿。' : '', () => ' 本機草稿保存失敗。')
                .then(hint => {
                  if (useAuthStore.getState().user?.uid === operationAccountId) toast.error(message + hint, {duration: 7000});
                });
            }
          }
          try {
            options?.onPersistError?.(error);
          } catch (callbackError) {
            console.error('[WbsStore] Persist error callback failed:', callbackError);
          }
          return 'failed' as const;
        },
      );
    } else if (options?.onPersistSuccess) {
      completion = Promise.resolve().then(() => {
        try {
          options.onPersistSuccess?.();
        } catch (callbackError) {
          console.error('[WbsStore] Persist success callback failed:', callbackError);
        }
        return 'persisted' as const;
      });
    } else {
      completion = Promise.resolve('persisted' as const);
    }

    // 紀錄上一步
    const label = normalizedUpdates.isArchived === true ? '封存任務' :
                  normalizedUpdates.isArchived === false ? '還原任務' : '修改任務';
    if (hasChanges) {
      useUndoStore.getState().pushUndo({
          label,
          undo: () => { get().updateNode(id, oldValues); },
          redo: () => { get().updateNode(id, normalizedUpdates); },
      });
    }

    return { accepted: true, operationId, completion, confirmReadback };
  },

  batchUpdateNodes: (updatesById, options = {}) => {
    const entries = Object.entries(updatesById);
    if (entries.length === 0) return;

    const state = get();
    const beforePatches: BatchNodeUpdates = {};
    const afterPatches: BatchNodeUpdates = {};
    const beforeNodes: Record<string, TaskNode> = {};

    for (const [id, updates] of entries) {
      const oldNode = state.nodes[id];
      if (!oldNode) continue;

      const patch = buildChangedNodePatch(oldNode, updates);
      if (!patch) continue;

      beforePatches[id] = patch.before;
      afterPatches[id] = patch.after;
      beforeNodes[id] = oldNode;
    }

    const changedEntries = Object.entries(afterPatches);
    if (changedEntries.length === 0) return;

    const undoStore = useUndoStore.getState();
    const wasApplying = undoStore.isApplying;

    if (!wasApplying) useUndoStore.setState({ isApplying: true });
    try {
      changedEntries.forEach(([id, updates]) => {
        get().updateNode(id, updates, {
          skipPersistence: options.persistenceOrder !== undefined && options.persistenceOrder !== 'parallel',
        });
      });
    } finally {
      if (!wasApplying) useUndoStore.setState({ isApplying: false });
    }

    if (options.persistenceOrder && options.persistenceOrder !== 'parallel') {
      const updatedNodes = get().nodes;
      const afterNodes = Object.fromEntries(
        changedEntries.flatMap(([id]) => updatedNodes[id] ? [[id, updatedNodes[id]]] : []),
      ) as Record<string, TaskNode>;
      const persistenceEntries = [...changedEntries].sort(([leftId], [rightId]) => {
        const depthDifference = getNodeHierarchyDepth(leftId, updatedNodes) - getNodeHierarchyDepth(rightId, updatedNodes);
        return options.persistenceOrder === 'leaves-first' ? -depthDifference : depthDifference;
      });
      void (async () => {
        for (const [id, updates] of persistenceEntries) {
           const oldNode = beforeNodes[id];
           const newNode = afterNodes[id];
           if (!oldNode || !newNode) continue;
           await persistNodeTransition(id, oldNode, newNode, updates);
           if (!isTaskWorkbenchUnplacedTask(newNode)) buildTaskUpdateActivities(oldNode,newNode,updates)
             .forEach(event => logTaskActivity(newNode, event.eventType, event.payload));
           if (updates.isArchived === true && !oldNode.isArchived) deleteCalendarEventBestEffort(id);
           await commitMeetingTaskMutation(oldNode, newNode, Object.keys(updates) as Array<keyof TaskNode>, `${createUpdateNodeOperationId()}:${id}`);
         }
      })().catch(error => {
        console.error('[WbsStore] Failed to persist ordered task batch:', error);
      });
    }

    if (wasApplying) return;

    const label = options.label || (changedEntries.length > 1 ? '批次修改任務' : '修改任務');
    const entityIds = changedEntries.map(([id]) => id);

    useUndoStore.getState().pushUndo({
      label,
      scope: 'batch',
      entityIds,
      mergeKey: options.mergeKey,
      undo: () => get().batchUpdateNodes(beforePatches, {
        label,
        mergeKey: options.mergeKey,
        persistenceOrder: options.persistenceOrder === 'root-first'
          ? 'leaves-first'
          : options.persistenceOrder === 'leaves-first'
            ? 'root-first'
            : options.persistenceOrder,
      }),
      redo: () => get().batchUpdateNodes(afterPatches, {
        label,
        mergeKey: options.mergeKey,
        persistenceOrder: options.persistenceOrder,
      }),
    });
  },

  commitNodeBatch: trackBatchOperation<Parameters<WbsStore['commitNodeBatch']>>('node-batch', async (operationId, updatesById, options = {}) => {
    const state = get();
    const beforePatches: BatchNodeUpdates = {};
    const afterPatches: BatchNodeUpdates = {};
    const beforeNodes: Record<string, TaskNode> = {};

    for (const [id, requestedUpdates] of Object.entries(updatesById)) {
      const oldNode = state.nodes[id];
      if (!oldNode) continue;
      const normalizedUpdates = normalizeTaskAssignmentUpdates(
        oldNode,
        normalizeTaskStatusUpdates(requestedUpdates),
      );
      const patch = buildChangedNodePatch(oldNode, normalizedUpdates);
      if (!patch) continue;
      beforePatches[id] = patch.before;
      afterPatches[id] = patch.after;
      beforeNodes[id] = oldNode;
    }

    const affectedTaskIds = Object.keys(afterPatches);
    if (affectedTaskIds.length === 0) {
      return { status: 'committed', operationId, affectedTaskIds };
    }
    const firstNode = beforeNodes[affectedTaskIds[0]];
    if (!firstNode || affectedTaskIds.some(id => (
      beforeNodes[id].workspaceId !== firstNode.workspaceId || beforeNodes[id].boardId !== firstNode.boardId
    ))) {
      return { status: 'rejected', operationId, affectedTaskIds, error: '批次任務必須位於同一看板。' };
    }
    const archiveStateOnly = !options.presentation && affectedTaskIds.every(id =>
      typeof afterPatches[id].isArchived === 'boolean' && Object.keys(afterPatches[id]).length === 1,
    );
    const archiveTaskId = archiveStateOnly && affectedTaskIds.length === 1 ? affectedTaskIds[0] : undefined;
    if (archiveStateOnly) {
      affectedTaskIds.forEach(id => { beforePatches[id].isArchived = Boolean(beforeNodes[id].isArchived); });
    }
    const recoveryBlock = getBlockingBatchRecovery(firstNode.boardId, archiveTaskId);
    if (recoveryBlock === 'corrupt') {
      return {
        status: 'indeterminate',
        operationId: `corrupt-recovery-${firstNode.boardId}`,
        affectedTaskIds,
        error: '批次復原紀錄損壞；完成看板資料重新載入前不得執行新的批次操作。',
      };
    }
    if (recoveryBlock) {
      return {
        status: 'indeterminate',
        operationId,
        affectedTaskIds,
        error: '前一筆操作仍待確認，暫時無法執行這項操作。',
      };
    }

    const descriptor: NodeBatchRecoveryDescriptor = {
      version: 1,
      operationId,
      workspaceId: firstNode.workspaceId,
      boardId: firstNode.boardId,
      kind: options.recoveryKind || (
        affectedTaskIds.every(id => afterPatches[id]?.isArchived === true)
          ? 'archive'
          : affectedTaskIds.some(id => 'assigneeIds' in (afterPatches[id] || {}) || 'collaboratorIds' in (afterPatches[id] || {}))
            ? 'assign'
            : 'cut-paste'
      ),
      createdAt: Date.now(),
      targetIds: affectedTaskIds,
      archiveTaskId,
      archiveStateOnly,
      expectedBeforeFingerprint: getNodeBatchRecoveryFingerprint(state.nodes, affectedTaskIds, archiveStateOnly),
      expectedAfterFingerprint: getNodeBatchRecoveryFingerprint(
        applyBatchPatchesToSnapshot(state.nodes, afterPatches),
        affectedTaskIds,
        archiveStateOnly,
      ),
      expectedPresentationBeforeFingerprint: options.presentation?.beforeFingerprint,
      expectedPresentationAfterFingerprint: options.presentation?.afterFingerprint,
      phase: 'persisting',
    };
    try {
      if (!writeNodeBatchRecovery(descriptor)) {
        return { status: 'rejected', operationId, affectedTaskIds, error: '無法建立批次復原紀錄。' };
      }
    } catch (error) {
      return {
        status: 'rejected',
        operationId,
        affectedTaskIds,
        error: error instanceof Error ? error.message : '無法建立批次復原紀錄。',
      };
    }
    if (options.presentation) {
      try {
        await options.presentation.commit();
      } catch (error) {
        clearNodeBatchRecovery(descriptor.boardId, descriptor.operationId, archiveTaskId);
        return {
          status: 'rejected',
          operationId,
          affectedTaskIds,
          error: error instanceof Error ? error.message : '無法提交心智圖版面狀態。',
        };
      }
    }

    const persist = (patches: BatchNodeUpdates) => withPendingBatchWork(pendingBatchWrites, operationId, () => (
      nodeService.batchUpdate(
        descriptor.workspaceId,
        descriptor.boardId,
        Object.entries(patches).map(([id, data]) => ({ id, data })),
      )
    ));
    const readRemoteNodes = async () => Object.fromEntries(
      (await readBatchBoard(descriptor.workspaceId, descriptor.boardId)).map(node => [node.id, node]),
    ) as Record<string, TaskNode>;
    const applyCommittedPatches = (patches: BatchNodeUpdates) => {
      const current = get();
      const committedAt = Date.now();
      const nextNodes = { ...current.nodes };
      Object.entries(patches).forEach(([id, data]) => {
        if (!nextNodes[id]) return;
        nextNodes[id] = normalizeTaskStatusNode(normalizeTaskAssignmentNode({
          ...nextNodes[id],
          ...data,
          updatedAt: committedAt,
        }));
      });
      set({ nodes: nextNodes });
      get()._buildIndices(nextNodes);
    };
    const finalizeCommitted = async () => {
      applyCommittedPatches(afterPatches);
      const committedNodes = get().nodes;
      // The canonical task write is already confirmed. Recording ancillary
      // activity must not keep this task locked while those requests finish.
      clearNodeBatchRecovery(descriptor.boardId, descriptor.operationId, archiveTaskId);
      options.presentation?.onCommitted?.();
      for (const id of affectedTaskIds) {
        const beforeNode = beforeNodes[id];
        const afterNode = committedNodes[id];
        if (!beforeNode || !afterNode) continue;
        buildTaskUpdateActivities(beforeNode, afterNode, afterPatches[id]).forEach(event => {
          logTaskActivity(afterNode, event.eventType, event.payload);
        });
        await commitMeetingTaskMutation(beforeNode, afterNode, Object.keys(afterPatches[id]) as Array<keyof TaskNode>, `${operationId}:${id}`);
        if (afterPatches[id].isArchived === true && beforeNode.isArchived !== true) {
          deleteCalendarEventBestEffort(id);
        }
      }
      if (!useUndoStore.getState().isApplying) {
        const label = options.label || (affectedTaskIds.length > 1 ? '批次修改任務' : '修改任務');
        useUndoStore.getState().pushUndo({
          label,
          scope: 'batch',
          entityIds: affectedTaskIds,
          mergeKey: options.mergeKey,
          undo: async () => {
            const outcome = await get().commitNodeBatch(beforePatches, {
              label,
              mergeKey: options.mergeKey,
              timeoutMs: options.timeoutMs,
              recoveryKind: 'undo',
              presentation: options.presentation ? {
                commit: options.presentation.compensate,
                compensate: options.presentation.commit,
                beforeFingerprint: options.presentation.afterFingerprint,
                afterFingerprint: options.presentation.beforeFingerprint,
                onCommitted: options.presentation.onCompensated,
                onCompensated: options.presentation.onCommitted,
              } : undefined,
            });
            if (outcome.status !== 'committed') throw new Error(outcome.error || `Undo batch ${outcome.status}`);
          },
          redo: async () => {
            const outcome = await get().commitNodeBatch(afterPatches, {
              label,
              mergeKey: options.mergeKey,
              timeoutMs: options.timeoutMs,
              recoveryKind: 'redo',
              presentation: options.presentation,
            });
            if (outcome.status !== 'committed') throw new Error(outcome.error || `Redo batch ${outcome.status}`);
          },
        });
      }
    };

    let persistenceResult: 'resolved' | 'timeout';
    try {
      persistenceResult = await withNodeBatchTimeout(persist(afterPatches), options.timeoutMs ?? 8_000);
    } catch (error) {
      try {
        const remoteNodes = await readRemoteNodes();
        const convergence = getBatchConvergence(remoteNodes, descriptor);
        if (convergence === 'after') {
           await finalizeCommitted();
          return { status: 'committed', operationId, affectedTaskIds };
        }
        if (convergence === 'before') {
          if (options.presentation) {
            try {
              await options.presentation.compensate();
              options.presentation.onCompensated?.();
            } catch (presentationError) {
              return {
                status: 'indeterminate', operationId, affectedTaskIds,
                error: presentationError instanceof Error ? presentationError.message : '版面補償結果無法確認。',
              };
            }
          }
          clearNodeBatchRecovery(descriptor.boardId, descriptor.operationId, archiveTaskId);
          return {
            status: 'rejected',
            operationId,
            affectedTaskIds,
            error: error instanceof Error ? error.message : '批次儲存失敗。',
          };
        }
        writeNodeBatchRecoveryPhase(descriptor, 'compensating');
        await persist(beforePatches);
        if (options.presentation) {
          await options.presentation.compensate();
          options.presentation.onCompensated?.();
        }
        const compensatedNodes = await readRemoteNodes();
        if (getBatchConvergence(compensatedNodes, descriptor) === 'before') {
          clearNodeBatchRecovery(descriptor.boardId, descriptor.operationId, archiveTaskId);
          return {
            status: 'compensated',
            operationId,
            affectedTaskIds,
            error: error instanceof Error ? error.message : '批次儲存失敗，已還原。',
          };
        }
      } catch (compensationError) {
        return {
          status: 'indeterminate',
          operationId,
          affectedTaskIds,
          error: compensationError instanceof Error ? compensationError.message : '批次結果無法確認。',
        };
      }
      return { status: 'indeterminate', operationId, affectedTaskIds, error: '批次結果無法確認。' };
    }

    if (persistenceResult === 'timeout') {
      try {
        const remoteNodes = await readRemoteNodes();
        if (getBatchConvergence(remoteNodes, descriptor) === 'after') {
           await finalizeCommitted();
          return { status: 'committed', operationId, affectedTaskIds };
        }
      } catch {
        // Keep the descriptor for authoritative recovery.
      }
      writeNodeBatchRecoveryPhase(descriptor, 'indeterminate');
      return { status: 'indeterminate', operationId, affectedTaskIds, error: '批次儲存逾時，結果尚待確認。' };
    }

    await finalizeCommitted();
    return { status: 'committed', operationId, affectedTaskIds };
  }),

  commitNodeForestCreate: trackBatchOperation<Parameters<WbsStore['commitNodeForestCreate']>>('node-forest-create', async (operationId, input) => {
    const plannedNodes = input.nodes.map(node => normalizeTaskStatusNode(normalizeTaskAssignmentNode({ ...node })));
    const plannedDependencies = [...(input.dependencies || [])];
    const createdTaskIds = plannedNodes.map(node => node.id);
    const beforePatches: BatchNodeUpdates = {};
    const afterPatches: BatchNodeUpdates = {};
    const beforeNodes: Record<string, TaskNode> = {};
    Object.entries(input.existingUpdatesById || {}).forEach(([id, requestedUpdates]) => {
      const existing = get().nodes[id];
      if (!existing) return;
      const normalized = normalizeTaskAssignmentUpdates(existing, normalizeTaskStatusUpdates(requestedUpdates));
      const patch = buildChangedNodePatch(existing, normalized);
      if (!patch) return;
      beforeNodes[id] = existing;
      beforePatches[id] = patch.before;
      afterPatches[id] = patch.after;
    });
    const affectedTaskIds = Array.from(new Set([...createdTaskIds, ...Object.keys(afterPatches)]));
    const firstNode = plannedNodes[0];
    if (!firstNode || plannedNodes.some(node => (
      node.workspaceId !== firstNode.workspaceId || node.boardId !== firstNode.boardId
    ))) {
      return { status: 'rejected', operationId, affectedTaskIds, error: '建立森林必須位於同一看板。' };
    }
    if (createdTaskIds.some(id => Boolean(get().nodes[id]))) {
      return { status: 'rejected', operationId, affectedTaskIds, error: '建立計畫含有重複任務識別碼。' };
    }
    const recoveryBlock = getBlockingBatchRecovery(firstNode.boardId);
    if (recoveryBlock === 'corrupt') {
      return {
        status: 'indeterminate',
        operationId: `corrupt-recovery-${firstNode.boardId}`,
        affectedTaskIds,
        error: '批次復原紀錄損壞；完成看板資料重新載入前不得執行新的批次操作。',
      };
    }
    if (recoveryBlock) {
      return {
        status: 'indeterminate',
        operationId,
        affectedTaskIds,
        error: '前一筆批次操作仍待確認。',
      };
    }
    const predictedAfterNodes = applyBatchPatchesToSnapshot(get().nodes, afterPatches);
    plannedNodes.forEach(node => { predictedAfterNodes[node.id] = node; });
    const descriptor: NodeBatchRecoveryDescriptor = {
      version: 1,
      operationId,
      workspaceId: firstNode.workspaceId,
      boardId: firstNode.boardId,
      kind: 'copy-paste',
      createdAt: Date.now(),
      targetIds: affectedTaskIds,
      expectedBeforeFingerprint: getNodeBatchRecoveryFingerprint(get().nodes, affectedTaskIds),
      expectedAfterFingerprint: getNodeBatchRecoveryFingerprint(predictedAfterNodes, affectedTaskIds),
      expectedPresentationBeforeFingerprint: input.presentation?.beforeFingerprint,
      expectedPresentationAfterFingerprint: input.presentation?.afterFingerprint,
      phase: 'persisting',
    };
    try {
      if (!writeNodeBatchRecovery(descriptor)) {
        return { status: 'rejected', operationId, affectedTaskIds, error: '無法建立批次復原紀錄。' };
      }
    } catch (error) {
      return { status: 'rejected', operationId, affectedTaskIds, error: error instanceof Error ? error.message : '無法建立批次復原紀錄。' };
    }
    if (input.presentation) {
      try {
        await input.presentation.commit();
      } catch (error) {
        clearNodeBatchRecovery(firstNode.boardId, operationId);
        return { status: 'rejected', operationId, affectedTaskIds, error: error instanceof Error ? error.message : '無法提交心智圖版面狀態。' };
      }
    }

    const createdNodeIds: string[] = [];
    const createdDependencyIds: string[] = [];
    const persistCreate = async () => {
      if (Object.keys(afterPatches).length > 0) {
        await nodeService.batchUpdate(
          firstNode.workspaceId,
          firstNode.boardId,
          Object.entries(afterPatches).map(([id, data]) => ({ id, data })),
        );
      }
      for (const node of plannedNodes) {
        await nodeService.create(node.workspaceId, node.boardId, node);
        createdNodeIds.push(node.id);
      }
      for (const dependency of plannedDependencies) {
        await dependencyService.set(firstNode.workspaceId, firstNode.boardId, dependency);
        createdDependencyIds.push(dependency.id);
      }
    };
    const persistRemove = async () => {
      for (const dependency of [...plannedDependencies].reverse()) {
        await dependencyService.delete(firstNode.workspaceId, firstNode.boardId, dependency.id);
      }
      for (const node of [...plannedNodes].reverse()) {
        await nodeService.delete(node.workspaceId, node.boardId, node.id);
      }
      if (Object.keys(beforePatches).length > 0) {
        await nodeService.batchUpdate(
          firstNode.workspaceId,
          firstNode.boardId,
          Object.entries(beforePatches).map(([id, data]) => ({ id, data })),
        );
      }
    };
    const applyCreatedState = () => {
      const current = get();
      const nextNodes = { ...current.nodes };
      Object.entries(afterPatches).forEach(([id, data]) => {
        if (nextNodes[id]) nextNodes[id] = { ...nextNodes[id], ...data, updatedAt: Date.now() };
      });
      plannedNodes.forEach(node => { nextNodes[node.id] = node; });
      const dependencyIds = new Set(plannedDependencies.map(dependency => dependency.id));
      set({
        nodes: nextNodes,
        dependencies: [
          ...current.dependencies.filter(dependency => !dependencyIds.has(dependency.id)),
          ...plannedDependencies,
        ],
      });
      get()._buildIndices(nextNodes);
    };
    const applyRemovedState = () => {
      const current = get();
      const nextNodes = { ...current.nodes };
      createdTaskIds.forEach(id => { delete nextNodes[id]; });
      Object.entries(beforePatches).forEach(([id, data]) => {
        if (nextNodes[id]) nextNodes[id] = { ...nextNodes[id], ...data, updatedAt: Date.now() };
      });
      const dependencyIds = new Set(plannedDependencies.map(dependency => dependency.id));
      set({
        nodes: nextNodes,
        dependencies: current.dependencies.filter(dependency => !dependencyIds.has(dependency.id)),
      });
      get()._buildIndices(nextNodes);
    };
    const finalizeCommitted = async () => {
      applyCreatedState();
      clearNodeBatchRecovery(firstNode.boardId, operationId);
      input.presentation?.onCommitted?.();
      for (const node of plannedNodes) {
        logTaskActivity(node, 'task_created', {
          source: 'mindmap_clipboard',
          after: { parentId: node.parentId, order: node.order },
        });
        await commitMeetingTaskMutation(null, node, ['title', 'status', 'description', 'detailNotes', 'startDate', 'endDate', 'isDurationLocked', 'assigneeIds', 'assigneeId', 'collaboratorIds', 'tagIds', 'isArchived'], `${operationId}:${node.id}`);
      }
      for (const id of Object.keys(afterPatches)) {
        const beforeNode = beforeNodes[id];
        const afterNode = get().nodes[id];
        if (beforeNode && afterNode) {
          await commitMeetingTaskMutation(beforeNode, afterNode, Object.keys(afterPatches[id]) as Array<keyof TaskNode>, `${operationId}:${id}`);
        }
      }
      if (!useUndoStore.getState().isApplying) {
        const label = input.label || '貼上任務';
        useUndoStore.getState().pushUndo({
          label,
          scope: 'batch',
          entityIds: affectedTaskIds,
          undo: async () => {
            if (getBlockingBatchRecovery(firstNode.boardId)) {
              throw new Error('前一筆操作仍待確認，暫時無法復原貼上。');
            }
            const undoDescriptor: NodeBatchRecoveryDescriptor = {
              ...descriptor,
              operationId: `node-forest-undo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
              kind: 'undo',
              createdAt: Date.now(),
              expectedBeforeFingerprint: descriptor.expectedAfterFingerprint,
              expectedAfterFingerprint: descriptor.expectedBeforeFingerprint,
              expectedPresentationBeforeFingerprint: descriptor.expectedPresentationAfterFingerprint,
              expectedPresentationAfterFingerprint: descriptor.expectedPresentationBeforeFingerprint,
              phase: 'persisting',
            };
            await withPendingBatchWork(pendingBatchOperations, undoDescriptor.operationId, async () => {
              if (!writeNodeBatchRecovery(undoDescriptor)) throw new Error('無法建立復原操作紀錄。');
              try {
                await input.presentation?.compensate();
                await persistRemove();
                applyRemovedState();
                input.presentation?.onCompensated?.();
                clearNodeBatchRecovery(firstNode.boardId, undoDescriptor.operationId);
              } catch (error) {
                try {
                  writeNodeBatchRecoveryPhase(undoDescriptor, 'compensating');
                  await input.presentation?.commit();
                  await persistCreate();
                  clearNodeBatchRecovery(firstNode.boardId, undoDescriptor.operationId);
                } catch {
                  try { writeNodeBatchRecoveryPhase(undoDescriptor, 'indeterminate'); } catch { /* keep lock */ }
                }
                throw error;
              }
            });
          },
          redo: async () => {
            const outcome = await get().commitNodeForestCreate(input);
            if (outcome.status !== 'committed') throw new Error(outcome.error || `Redo forest ${outcome.status}`);
          },
        });
      }
    };

    try {
      const write = withPendingBatchWork(pendingBatchWrites, operationId, persistCreate);
      const result = await withNodeBatchTimeout(write, input.timeoutMs ?? 8_000);
      if (result === 'timeout') {
        // The create loop may still be writing nodes or dependencies.
        // Hand off confirmation without starting compensation concurrently.
        try { writeNodeBatchRecoveryPhase(descriptor, 'indeterminate'); } catch { /* keep the existing journal */ }
        return { status: 'indeterminate', operationId, affectedTaskIds, error: '貼上逾時，結果尚待確認。' };
      }
      await finalizeCommitted();
      return { status: 'committed', operationId, affectedTaskIds };
    } catch (error) {
      try {
        writeNodeBatchRecoveryPhase(descriptor, 'compensating');
        for (const dependencyId of [...createdDependencyIds].reverse()) {
          await dependencyService.delete(firstNode.workspaceId, firstNode.boardId, dependencyId);
        }
        for (const nodeId of [...createdNodeIds].reverse()) {
          await nodeService.delete(firstNode.workspaceId, firstNode.boardId, nodeId);
        }
        if (Object.keys(beforePatches).length > 0) {
          await nodeService.batchUpdate(
            firstNode.workspaceId,
            firstNode.boardId,
            Object.entries(beforePatches).map(([id, data]) => ({ id, data })),
          );
        }
        if (input.presentation) {
          await input.presentation.compensate();
          input.presentation.onCompensated?.();
        }
        clearNodeBatchRecovery(firstNode.boardId, operationId);
        return {
          status: createdNodeIds.length || createdDependencyIds.length ? 'compensated' : 'rejected',
          operationId,
          affectedTaskIds,
          error: error instanceof Error ? error.message : '貼上失敗。',
        };
      } catch (compensationError) {
        try { writeNodeBatchRecoveryPhase(descriptor, 'indeterminate'); } catch { /* keep best-effort lock */ }
        return {
          status: 'indeterminate',
          operationId,
          affectedTaskIds,
          error: compensationError instanceof Error ? compensationError.message : '貼上結果無法確認。',
        };
      }
    }
  }),

  recoverNodeBatch: async (boardId) => {
    const actorId = useAuthStore.getState().user?.uid;
    const corruptOutcome = (): NodeBatchCommitOutcome => ({
      status: 'indeterminate',
      operationId: `corrupt-recovery-${boardId}`,
      affectedTaskIds: [],
      error: '批次復原紀錄損壞；請先完成看板資料重新載入。',
    });
    let archiveTaskIds: string[];
    try {
      archiveTaskIds = listArchiveRecoveryIds(boardId);
    } catch {
      return corruptOutcome();
    }
    const boardReads = new Map<string, Promise<TaskNode[]>>();
    const recover = async (archiveTaskId?: string): Promise<NodeBatchCommitOutcome | null> => {
      const descriptor = readNodeBatchRecovery(boardId, archiveTaskId);
      if (!descriptor) return hasCorruptNodeBatchRecovery(boardId, archiveTaskId) ? corruptOutcome() : null;
      const outcome = (status: NodeBatchCommitStatus, error?: string, retryable?: boolean): NodeBatchCommitOutcome => ({
        status,
        operationId: descriptor.operationId,
        affectedTaskIds: descriptor.targetIds,
        error,
        retryable,
      });
      const stillChecking = () => outcome('indeterminate', '正在確認前一筆操作結果…', true);
      if (pendingBatchOperations.has(descriptor.operationId)) {
        return stillChecking();
      }
      try {
        let read = boardReads.get(descriptor.workspaceId);
        if (!read) {
          read = readBatchBoard(descriptor.workspaceId, descriptor.boardId);
          boardReads.set(descriptor.workspaceId, read);
        }
        const remoteNodes = Object.fromEntries(
          (await read).map(node => [node.id, node]),
        ) as Record<string, TaskNode>;
        const convergence = getBatchConvergence(remoteNodes, descriptor);
        if (useAuthStore.getState().user?.uid !== actorId
          || readNodeBatchRecovery(boardId, archiveTaskId)?.operationId !== descriptor.operationId) return null;
        // A detached request may still write. A matching before-state is
        // conclusive only after the request settles. Archive-only writes can
        // be confirmed by the persisted flags even if the response was lost.
        const confirmedArchive = convergence === 'after' && descriptor.phase === 'indeterminate'
          && (descriptor.archiveStateOnly || descriptor.archiveTaskId || descriptor.kind === 'archive');
        if (pendingBatchWrites.has(descriptor.operationId) && !confirmedArchive) return stillChecking();
        if (convergence === 'mixed') {
          const now = Date.now();
          let startedAt = descriptor.createdAt;
          if (!Number.isFinite(startedAt) || startedAt > now) {
            startedAt = undatedRecoveryObservedAt.get(descriptor.operationId) ?? now;
            undatedRecoveryObservedAt.set(descriptor.operationId, startedAt);
          }
          if (now - startedAt < mixedRecoveryGraceMs) {
            return outcome('indeterminate', '批次資料與已知前後指紋皆不一致，涉及的任務仍待確認。', true);
          }
        }

        // A stale mixed journal cannot establish which original writes won.
        // Display the confirmed rows and retire the obsolete lock without
        // replaying the operation or reporting it as committed.
        const nextNodes = { ...get().nodes };
        descriptor.targetIds.forEach(id => {
          if (remoteNodes[id]) nextNodes[id] = remoteNodes[id];
          else if (nextNodes[id]?.boardId === descriptor.boardId) delete nextNodes[id];
        });
        set({ nodes: nextNodes });
        get()._buildIndices(nextNodes);
        clearNodeBatchRecovery(boardId, descriptor.operationId, archiveTaskId);
        return outcome(convergence === 'after' ? 'committed' : convergence === 'before' ? 'rejected' : 'reconciled');
      } catch {
        return outcome('indeterminate', '暫時無法讀取操作結果，系統會自動重試。', true);
      }
    };
    const outcomes = await Promise.all([recover(), ...archiveTaskIds.map(recover)]);
    return outcomes.find(outcome => outcome?.status === 'indeterminate')
      || outcomes.find(outcome => outcome?.status === 'reconciled')
      || outcomes.find(outcome => outcome !== null)
      || null;
  },

  commitTaskPlacementCommand: async (command, options = {}) => {
    const state = get();
    if (command.destination.ownership.kind === 'account_unplaced') {
      const blocked = command.expectedSubtreeIds.some(taskId => state.trackingReferences.some(reference => reference.taskId === taskId && !reference.removedAt));
      if (blocked) throw new TaskTrackingError('TRACKING_REFERENCE_BLOCKS_UNPLACED', '請先移除所有追蹤副本，才能將任務移至未歸位。');
    }
    assertMoveTaskSubtreeCommand(command, state.nodes);
    const beforeNodes = state.nodes;
    const reverseDestination = buildRestoreDestination(command.rootTaskId, beforeNodes);
    const pendingIds = [...command.expectedSubtreeIds];
    set(current => ({
      pendingPlacementNodeIds: {
        ...current.pendingPlacementNodeIds,
        ...Object.fromEntries(pendingIds.map(id => [id, command.operationId])),
      },
    }));

    try {
      const result = await persistTaskWorkbenchPlacementCommand({
        command,
        accountId: useAuthStore.getState().user?.uid,
        nodesRecord: beforeNodes,
      });
      if (result.movedTaskIds.length !== command.expectedSubtreeIds.length
        || result.movedTaskIds.some((id, index) => command.expectedSubtreeIds[index] !== id)) {
        throw new Error('Canonical task placement result changed the expected subtree identity.');
      }
      const canonicalById = new Map(result.canonicalNodes.map(node => [node.id, node]));
      const missingMovedId = command.expectedSubtreeIds.find(id => !canonicalById.has(id));
      if (missingMovedId) {
        throw new Error(`Canonical task placement result is missing moved task: ${missingMovedId}`);
      }

      const undoStore = useUndoStore.getState();
      const wasApplying = undoStore.isApplying;
      if (!wasApplying) useUndoStore.setState({ isApplying: true });
      try {
        result.canonicalNodes.forEach((canonical) => {
          if (!get().nodes[canonical.id]) return;
          get().updateNode(canonical.id, canonical, { skipPersistence: true, skipActivity: true });
        });
      } finally {
        if (!wasApplying) useUndoStore.setState({ isApplying: false });
      }

      const committedNodes = get().nodes;
      for (const id of command.expectedSubtreeIds) {
        const oldNode = beforeNodes[id];
        const newNode = committedNodes[id];
        const canonical = canonicalById.get(id);
        if (!oldNode || !newNode || !canonical) continue;
        const patch = buildChangedNodePatch(oldNode, canonical);
        if (!patch) continue;
        buildTaskUpdateActivities(oldNode, newNode, patch.after).forEach(event => {
          if (!result.activityLoggedRemotely) {
            logTaskActivity(isTaskWorkbenchUnplacedTask(newNode) ? oldNode : newNode, event.eventType, {
              ...event.payload,
              operationId: command.operationId,
              source: command.source,
              target: command.destination.ownership,
            });
          }
        });
        await commitMeetingTaskMutation(oldNode, newNode, Object.keys(patch.after) as Array<keyof TaskNode>, `${command.operationId}:${id}`);
      }

      if (!wasApplying) {
        const reverseTemplate: MoveTaskSubtreeCommand = {
          ...command,
          operationId: command.operationId,
          source: command.destination.ownership,
          destination: reverseDestination,
        };
        const label = options.label || '搬移任務';
        useUndoStore.getState().pushUndo({
          label,
          scope: 'batch',
          entityIds: [...command.expectedSubtreeIds],
          mergeKey: options.mergeKey,
          undo: () => get().commitTaskPlacementCommand(
            withNewTaskPlacementOperation(reverseTemplate),
            { label, mergeKey: options.mergeKey },
          ),
          redo: () => get().commitTaskPlacementCommand(
            withNewTaskPlacementOperation(command),
            { label, mergeKey: options.mergeKey },
          ),
        });
      }
    } finally {
      set(current => ({
        pendingPlacementNodeIds: Object.fromEntries(
          Object.entries(current.pendingPlacementNodeIds)
            .filter(([, pendingOperationId]) => pendingOperationId !== command.operationId),
        ),
      }));
    }
  },

  archiveNode: (id) => {
    // 封存是可逆生命週期：依賴必須保留，還原後才能完整回到封存前狀態。
    get().updateNode(id, { isArchived: true });
  },

  permanentlyDeleteNodes: async (rootIds) => {
    const state = get();
    const nodeIds = new Set<string>();

    for (const rootId of rootIds) {
      const root = state.nodes[rootId];
      if (!root) continue;
      if (!root.isArchived) {
        throw new Error(`只有已封存任務可以永久刪除：${root.title || '未命名任務'}`);
      }
      const pending = [rootId];
      while (pending.length > 0) {
        const nodeId = pending.pop();
        if (!nodeId || nodeIds.has(nodeId)) continue;
        const node = state.nodes[nodeId];
        if (!node) continue;
        if (node.workspaceId !== root.workspaceId || node.boardId !== root.boardId) continue;
        nodeIds.add(nodeId);
        (state.parentNodesIndex[nodeId] || []).forEach(childId => pending.push(childId));
      }
    }

    if (nodeIds.size === 0) return 0;

    const dependenciesToDelete = state.dependencies.filter(
      dependency => nodeIds.has(dependency.fromId) || nodeIds.has(dependency.toId),
    );
    for (const dependency of dependenciesToDelete) {
      const endpoint = state.nodes[dependency.fromId] || state.nodes[dependency.toId];
      if (endpoint?.workspaceId && endpoint.boardId) {
        await dependencyService.delete(endpoint.workspaceId, endpoint.boardId, dependency.id);
      }
    }

    const nodesToDelete = [...nodeIds]
      .map(nodeId => state.nodes[nodeId])
      .filter((node): node is TaskNode => Boolean(node))
      .sort((left, right) => getNodeHierarchyDepth(right.id, state.nodes) - getNodeHierarchyDepth(left.id, state.nodes));

    for (const node of nodesToDelete) {
      if (isTaskWorkbenchUnplacedTask(node)) {
        await persistRemoveTaskWorkbenchUnplacedTask(node.id, useAuthStore.getState().user?.uid);
      } else if (node.workspaceId && node.boardId) {
        await nodeService.delete(node.workspaceId, node.boardId, node.id);
      }
    }

    const latest = get();
    const nextNodes = { ...latest.nodes };
    nodeIds.forEach(nodeId => {
      delete nextNodes[nodeId];
      deleteCalendarEventBestEffort(nodeId);
    });
    set({
      nodes: nextNodes,
      dependencies: latest.dependencies.filter(
        dependency => !nodeIds.has(dependency.fromId) && !nodeIds.has(dependency.toId),
      ),
      // Supabase removes placement rows through the task FK cascade; the
      // local-test projection must mirror that lifecycle explicitly so a
      // deleted canonical task never leaves a dangling ghost reference.
      trackingReferences: latest.trackingReferences.filter(reference => !nodeIds.has(reference.taskId)),
      stagedTrackingReferences: latest.stagedTrackingReferences.filter(reference => !nodeIds.has(reference.taskId)),
    });
    get()._buildIndices(nextNodes);
    return nodeIds.size;
  },

  moveNode: (id, newParentId) => {
    get().updateNode(id, { parentId: newParentId });
  },

  getRootNodesForBoard: (boardId) => {
    const state = get();
    const rootIds = state.parentNodesIndex['root'] || [];
    const rootNodes = rootIds.map(id => state.nodes[id]).filter(node => node && node.boardId === boardId);

    const alternativeRootIds = state.parentNodesIndex[boardId] || [];
    const altRootNodes = alternativeRootIds.map(id => state.nodes[id]).filter(Boolean);

    const combined = [...rootNodes, ...altRootNodes];
    return combined.sort((a, b) => a.order - b.order);
  },

  getChildNodes: (parentId) => {
    const state = get();
    const childIds = state.parentNodesIndex[parentId] || [];
    return childIds.map(id => state.nodes[id]).filter(Boolean).sort((a, b) => a.order - b.order);
  },

  getNodeProgress: (id) => {
    const state = get();
    if (!state.nodes[id]) return 0;
    // Progress rounds at every level. Ignore only ancestors on the current
    // path so a shared child still contributes to each of its parents.
    const path = new Set([id]);
    const stack = [{ id, nextChild: 0, count: 0, total: 0 }];
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const children = state.parentNodesIndex[frame.id] || [];
      if (frame.nextChild < children.length) {
        const childId = children[frame.nextChild++];
        if (path.has(childId)) continue;
        frame.count++;
        if (state.nodes[childId]) {
          path.add(childId);
          stack.push({ id: childId, nextChild: 0, count: 0, total: 0 });
        }
        continue;
      }
      const progress = frame.count ? Math.round(frame.total / frame.count) : getStatusProgress(state.nodes[frame.id].status);
      path.delete(frame.id);
      stack.pop();
      if (stack.length === 0) return progress;
      stack[stack.length - 1].total += progress;
    }
    return 0;
  },

  recalculateAncestorStatus: (nodeId) => {
    const state = get();
    const node = state.nodes[nodeId];
    if (!node || !node.parentId) return;

    let currentParentId = node.parentId;
    const updatedNodes = { ...state.nodes };
    const visitedParentIds = new Set<string>();
    let hasChanges = false;

    // 向上追溯所有的 parent
    while (currentParentId && currentParentId !== 'root' && updatedNodes[currentParentId]) {
      if (visitedParentIds.has(currentParentId)) break;
      visitedParentIds.add(currentParentId);

      const parentNode = updatedNodes[currentParentId];
      if (parentNode.nodeType === 'task' || parentNode.nodeType === 'milestone') {
          // 如果業務邏輯不允許 task 底下有 task，則跳出（依目前未限制，預防萬一）
      }

      const childIds = state.parentNodesIndex[currentParentId] || [];
      const children = childIds.map(id => updatedNodes[id]).filter(Boolean);
      
      if (children.length === 0) break;

      const total = children.length;
      let completedCount = 0;
      let inProgressCount = 0;

      children.forEach(child => {
        if (child.status === 'completed') completedCount++;
        else if (child.status === 'in_progress') inProgressCount++;
      });

      let newStatus: TaskStatus = parentNode.status;
      if (completedCount === total && total > 0) {
        newStatus = 'completed';
      } else if (inProgressCount > 0 || completedCount > 0) {
        newStatus = 'in_progress';
      } else {
        newStatus = 'todo';
      }

      const normalizedParent = normalizeTaskStatusNode({ ...parentNode, status: newStatus });

      if (normalizedParent.status !== parentNode.status) {
        updatedNodes[currentParentId] = { ...parentNode, status: normalizedParent.status, updatedAt: Date.now() };
        hasChanges = true;
      }
      
      currentParentId = parentNode.parentId as string;
    }

    if (hasChanges) {
      set({ nodes: updatedNodes });
    }
  },

  // ===== 依賴關係排程 (Dependencies & Cycle Detection) =====

  _hasCycle: (newDependency, ignoreDepId) => {
      const state = get();
      const allDeps = [
          ...state.dependencies.filter(dep => dep.id !== ignoreDepId && dep.id !== newDependency.id),
          newDependency
      ];
      
      // 構建目前圖的 Adjacency List (有向圖: from -> to)
      const adjList: Record<string, string[]> = {};
      allDeps.forEach(dep => {
          if (!adjList[dep.fromId]) adjList[dep.fromId] = [];
          adjList[dep.fromId].push(dep.toId);
      });

      // 使用 DFS 檢查是否有從 newDependency.toId 出發能走回 newDependency.fromId 的路徑
      const visited = new Set<string>();
      const stack = [newDependency.toId];

      while (stack.length > 0) {
          const currentId = stack.pop()!;
          
          // 如果某條路徑走回了起點 (fromId)，就代表出現了 Cycle
          if (currentId === newDependency.fromId) {
              return true;
          }

          if (!visited.has(currentId)) {
              visited.add(currentId);
              const neighbors = adjList[currentId] || [];
              for (const next of neighbors) {
                  stack.push(next);
              }
          }
      }
      
      return false;
  },

  addDependency: (dep) => {
      const operationAccountId = useAuthStore.getState().user?.uid;
      // 確保有 id
      const finalDep = { ...dep, id: dep.id || createDependencyId() };
      if (get()._hasCycle(finalDep)) {
          alert('排程防呆機制：此依賴關係將造成「邏輯死結（循環依賴）」，系統已攔截此操作。');
          return;
      }
      set(state => ({ dependencies: [...state.dependencies, finalDep] }));

      // 非同步寫入 Firestore 
      const state = get();
      const node = state.nodes[finalDep.fromId];
      if (node && node.workspaceId && node.boardId) {
          dependencyService.set(node.workspaceId, node.boardId, finalDep).then(() => {
            if (useAuthStore.getState().user?.uid !== operationAccountId) return;
            logDependencyActivity(node, finalDep, 'dependency_created', { after: finalDep });
            if (get().dependencies.some(item => item.id === finalDep.id)) get()._applyDependencySchedule(finalDep.fromId, 'dependency');
          }).catch(error => {
            console.error('[WbsStore] Dependency was not confirmed:', error);
            if (useAuthStore.getState().user?.uid === operationAccountId) {
              set(current => ({ dependencies: current.dependencies.filter(item => item !== finalDep),
                error: '依賴關係尚未確認儲存，未執行連動排程。' }));
            }
          });
      }

      useUndoStore.getState().pushUndo({
          label: '新增連線',
          undo: () => get().removeDependency(finalDep.id),
          redo: () => get().addDependency(finalDep),
      });
  },

  removeDependency: (depId) => {
      const state = get();
      const dep = state.dependencies.find(d => d.id === depId);
      if (!dep) return;

      set(s => ({ dependencies: s.dependencies.filter(d => d.id !== depId) }));

      const node = state.nodes[dep.fromId];
      if (node && node.workspaceId && node.boardId) {
          dependencyService.delete(node.workspaceId, node.boardId, depId).catch(console.error);
      }
      logDependencyActivity(node, dep, 'dependency_deleted', {
          before: dep,
      });

      useUndoStore.getState().pushUndo({
          label: '刪除連線',
          undo: () => get().addDependency(dep),
          redo: () => get().removeDependency(depId),
      });
  },

  updateDependency: (depId, updates) => {
      const state = get();
      const operationAccountId = useAuthStore.getState().user?.uid;
      const dep = state.dependencies.find(d => d.id === depId);
      if (!dep) return;

      const newDep = { ...dep, ...updates };

      if (get()._hasCycle(newDep, depId)) {
          alert('排程防呆機制：變更此依賴關係將造成「邏輯死結（循環依賴）」，系統已攔截此操作。');
          return;
      }

      set(s => ({
          dependencies: s.dependencies.map(d => d.id === depId ? newDep : d)
      }));

      const node = state.nodes[newDep.fromId];
      if (node && node.workspaceId && node.boardId) {
          dependencyService.update(node.workspaceId, node.boardId, depId, updates).then(() => {
            if (useAuthStore.getState().user?.uid !== operationAccountId) return;
            logDependencyActivity(node, newDep, 'dependency_updated', { before: dep, after: newDep });
            if (get().dependencies.some(item => item.id === depId)) get()._applyDependencySchedule(newDep.fromId, 'dependency');
          }).catch(error => {
            console.error('[WbsStore] Dependency update was not confirmed:', error);
            if (useAuthStore.getState().user?.uid === operationAccountId) {
              set(current => ({ dependencies: current.dependencies.map(item => item === newDep ? dep : item),
                error: '依賴關係變更尚未確認儲存，未執行連動排程。' }));
            }
          });
      }

      // 計算 oldValues
      const oldValues: Partial<Dependency> = {};
      for (const k of Object.keys(updates) as Array<keyof Dependency>) {
          (oldValues as any)[k] = dep[k];
      }

      useUndoStore.getState().pushUndo({
          label: '修改連線',
          undo: () => get().updateDependency(depId, oldValues),
          redo: () => get().updateDependency(depId, updates),
      });
  },

  _applyDependencySchedule: (changedNodeId) => {
      const state = get();

      const { incoming, outgoing } = dependencyIndex(state.dependencies);
      if (!outgoing.has(changedNodeId)) return;

      // Preserve breadth-first order, including parallel edges, for date propagation.
      const queue = [changedNodeId];
      const visitedNodes = new Set(queue);
      const relevantDeps: Dependency[] = [];
      for (let index = 0; index < queue.length; index++) {
          for (const dep of outgoing.get(queue[index]) ?? []) {
              relevantDeps.push(dep);
              if (!visitedNodes.has(dep.toId)) {
                  visitedNodes.add(dep.toId);
                  queue.push(dep.toId);
              }
          }
      }
      const hasOtherIncoming = (nodeId: string, side: Dependency['toSide'], exceptId: string) =>
          incoming.get(nodeId)?.some(dep => dep.toSide === side && dep.id !== exceptId);

      const nextNodes = { ...state.nodes };
      const changed: Record<string, Partial<TaskNode>> = {};
      const maxPasses = Math.max(relevantDeps.length * 2, 1);

      for (let pass = 0; pass < maxPasses; pass++) {
          let changedInPass = false;

          for (const dep of relevantDeps) {
              const fromNode = nextNodes[dep.fromId];
              const toNode = nextNodes[dep.toId];
              const fromDate = getNodeDate(fromNode, dep.fromSide);

              if (!fromNode || !toNode || !fromDate || !dayjs(fromDate).isValid()) continue;

              const nextDate = dayjs(fromDate).add(dep.offset ?? 0, 'day').format('YYYY-MM-DD');
              const currentDate = getNodeDate(toNode, dep.toSide);
              if (currentDate === nextDate) continue;

              const nodeUpdates: Partial<TaskNode> = {
                  [dep.toSide === 'start' ? 'startDate' : 'endDate']: nextDate,
                  updatedAt: Date.now(),
              };

              if (currentDate && dayjs(currentDate).isValid()) {
                  const deltaDays = getDateShift(currentDate, nextDate);

                  // 只有當工期被鎖定時，才同步平移另一側的日期（維持工期長度）
                  if (toNode.isDurationLocked) {
                      if (
                          dep.toSide === 'start' &&
                          toNode.endDate &&
                          !hasOtherIncoming(toNode.id, 'end', dep.id)
                      ) {
                          nodeUpdates.endDate = dayjs(toNode.endDate).add(deltaDays, 'day').format('YYYY-MM-DD');
                      }

                      if (
                          dep.toSide === 'end' &&
                          toNode.startDate &&
                          !hasOtherIncoming(toNode.id, 'start', dep.id)
                      ) {
                          nodeUpdates.startDate = dayjs(toNode.startDate).add(deltaDays, 'day').format('YYYY-MM-DD');
                      }
                  }
              }

              const finalStart = nodeUpdates.startDate ?? toNode.startDate;
              const finalEnd = nodeUpdates.endDate ?? toNode.endDate;
              if (finalStart && finalEnd && dayjs(finalStart).isAfter(dayjs(finalEnd), 'day')) {
                  if (dep.toSide === 'start') {
                      nodeUpdates.endDate = finalStart;
                  } else {
                      nodeUpdates.startDate = finalEnd;
                  }
              }

              const scheduledNode = normalizeTaskStatusNode({ ...toNode, ...nodeUpdates });
              const persistedUpdates: Partial<TaskNode> = { ...nodeUpdates };
              if (scheduledNode.status !== toNode.status) {
                  persistedUpdates.status = scheduledNode.status;
              }

              nextNodes[toNode.id] = scheduledNode;
              changed[toNode.id] = {
                  ...(changed[toNode.id] || {}),
                  ...persistedUpdates,
              };
              changedInPass = true;
          }

          if (!changedInPass) break;
      }

      const updates = Object.entries(changed)
          .map(([id, data]) => ({ id, data }))
          .filter(({ data }) => Object.keys(data).some(key => (data as any)[key] !== undefined));

      if (updates.length === 0) return;

      if (isHttpBackend || isLocalTestBackend) {
          const accountId = useAuthStore.getState().user?.uid;
          const record = useRecordStore.getState();
          const segmentId = record.isMeetingMode ? record.meetingLiveCaptureRuntime?.segment.id : undefined;
          const meeting = segmentId && record.meetingLiveCaptureRuntime ? {
            recordId: record.meetingLiveCaptureRuntime.segment.draftId,
            workspaceId: useBoardStore.getState().activeWorkspaceId ?? '', boardId: record.meetingLiveCaptureRuntime.segment.boardId,
          } : undefined;
          if (accountId && dependencyScheduleRecovery.start(accountId, state.nodes, nextNodes, changed, segmentId, state.nodes[changedNodeId], meeting)) {
              set({ nodes: nextNodes });
          }
          return;
      }

      set({ nodes: nextNodes });

      // B2 修復：按 (workspaceId, boardId) 分組後各別 batchUpdate
      // 設計意圖：避免跨板依賴時，只用第一個節點的座標而導致其他板的 Firestore 更新靜默失敗
      const groups: Record<string, typeof updates> = {};
      for (const u of updates) {
          const n = nextNodes[u.id];
          if (!n?.workspaceId || !n?.boardId) continue;
          const key = `${n.workspaceId}|${n.boardId}`;
          if (!groups[key]) groups[key] = [];
          groups[key].push(u);
      }
      for (const [key, batch] of Object.entries(groups)) {
          const [wsId, bId] = key.split('|');
          const batchMutationId = `dependency-schedule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          nodeService.batchUpdate(wsId, bId, batch)
            .then(async () => {
              for (const { id, data } of batch) {
                const beforeNode = state.nodes[id];
                const afterNode = nextNodes[id];
                if (beforeNode && afterNode) {
                  await commitMeetingTaskMutation(beforeNode, afterNode, Object.keys(data) as Array<keyof TaskNode>, `${batchMutationId}:${id}`);
                }
              }
            })
            .catch(error => console.error('[WbsStore] Failed to persist dependency schedule:', error));
      }

      for (const { id, data } of updates) {
          const beforeNode = state.nodes[id];
          const afterNode = nextNodes[id];
          if (!beforeNode || !afterNode) continue;

          if ('startDate' in data || 'endDate' in data) {
              const activityPayload = {
                  source: 'dependency_schedule',
                  before: {
                      startDate: beforeNode.startDate ?? null,
                      endDate: beforeNode.endDate ?? null,
                  },
                  after: {
                      startDate: afterNode.startDate ?? null,
                      endDate: afterNode.endDate ?? null,
                  },
              };
              logTaskActivity(afterNode, 'task_dates_changed', activityPayload);
          }

          if ('status' in data) {
              const activityPayload = {
                  source: 'dependency_schedule',
                  before: { status: beforeNode.status },
                  after: { status: afterNode.status },
              };
              logTaskActivity(afterNode, 'task_status_changed', activityPayload);
          }
      }
  },

  // ===== 共用 Getter（跨視圖一致性） =====

  getDependencyMarkers: (dependencies = get().dependencies) => {
      const markers: Record<string, Array<{ id: string; label: string; role: 'active' | 'passive'; isSelf?: boolean; offset?: number }>> = {};

      // 設計意圖：按 id 字典序排序，確保 ListView 與 GanttView 顯示的字母標籤完全一致
      const sortedDeps = [...dependencies].sort((a, b) => a.id.localeCompare(b.id));

      sortedDeps.forEach((dep, index) => {
          const label = getDependencyLabelHelper(index);
          const isSelf = dep.fromId === dep.toId;

          const fromKey = `${dep.fromId}_${dep.fromSide}`;
          if (!markers[fromKey]) markers[fromKey] = [];
          markers[fromKey].push({ id: dep.id, label, role: 'active', isSelf, offset: dep.offset });

          const toKey = `${dep.toId}_${dep.toSide}`;
          if (!markers[toKey]) markers[toKey] = [];
          markers[toKey].push({ id: dep.id, label, role: 'passive', isSelf, offset: dep.offset });
      });

      return markers;
  },

  getNodeLockStatus: (nodeId, dependencies = get().dependencies) => {
      let startLocked = false;
      let endLocked = false;
      for (const dep of dependencyIndex(dependencies).incoming.get(nodeId) ?? []) {
          const self = dep.fromId === nodeId;
          // Only opposite endpoints lock each other on a self-dependency.
          if (!self && !dep.toSide) startLocked = true;
          if (dep.toSide === 'start' && (!self || dep.fromSide === 'end')) startLocked = true;
          if (dep.toSide === 'end' && (!self || dep.fromSide === 'start')) endLocked = true;
      }
      return dateLocks[(startLocked ? 2 : 0) + (endLocked ? 1 : 0)];
  },

  // ===== Import / Export =====
  exportData: () => {
      const { nodes, dependencies, trackingReferences } = get();
      const workspaces = useBoardStore.getState().workspaces;
      const tags = useTagStore.getState().tags;
      const exportObj = {
          version: 'wbs-1.2',
          nodes,
          dependencies,
          trackingReferences,
          tags,
          workspaces,
          timestamp: Date.now()
      };
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportObj, null, 2));
      const downloadAnchorNode = document.createElement('a');
      downloadAnchorNode.setAttribute("href", dataStr);
      downloadAnchorNode.setAttribute("download", `ProJet_WBS_Backup_${dayjs().format('YYYYMMDD_HHmmss')}.json`);
      document.body.appendChild(downloadAnchorNode);
      downloadAnchorNode.click();
      downloadAnchorNode.remove();
  },

  importData: async (jsonDataStr: string) => {
      try {
          const parsed = JSON.parse(jsonDataStr);
          
          // 支援各種舊版與新版格式
          const oldWorkspaces = parsed.workspaces || parsed?.state?.workspaces;

          if ((parsed.version === 'wbs-1.2' || parsed.version === 'wbs-1.1' || parsed.version === 'wbs-1.0' || parsed.version === '2.0' || !parsed.version) && (parsed.nodes || oldWorkspaces)) {
              // 取得目前 Supabase 中的 workspace/board 作為匯入目標
              const boardStore = useBoardStore.getState();
              const currentWsId = boardStore.activeWorkspaceId;
              const currentBoardId = boardStore.activeBoardId;
              if (!currentWsId || !currentBoardId) {
                  alert('請先選擇一個看板，再進行匯入操作。');
                  return;
              }
              let importedNodeIds = new Set<string>();
              let importedDependencies: Dependency[] = [];

              alert('開始匯入並同步至雲端，請稍候...(資料量較大時可能需要數十秒，請勿關閉或重整網頁)');

              // 2. 如果包含 WBS nodes (wbs-1.0 或 wbs-1.1 格式)，將所有節點重新指向當前看板
              if (parsed.nodes) {
                  const nodesArray = (Object.values(parsed.nodes) as TaskNode[]).map(n => ({
                      ...n,
                      workspaceId: currentWsId,
                      boardId: currentBoardId,
                  }));
                  importedNodeIds = new Set(nodesArray.map(node => node.id));
                  get().setNodes(nodesArray);
                  await nodeService.replaceAllByProject(currentWsId, currentBoardId, nodesArray);
              }

              if (Array.isArray(parsed.trackingReferences)) {
                  const importedReferences = parsed.trackingReferences.filter((reference: any) =>
                      reference
                      && typeof reference.id === 'string'
                      && typeof reference.taskId === 'string'
                      && reference.workspaceId === currentWsId
                      && reference.boardId === currentBoardId
                      && !reference.removedAt
                  );
                  set({ trackingReferences: importedReferences });
              }

              if (Array.isArray(parsed.tags)) {
                  const tags = parsed.tags.map((tag: any, index: number) => ({
                      ...tag,
                      workspaceId: currentWsId,
                      order: tag.order ?? index,
                      updatedAt: Date.now(),
                  }));
                  useTagStore.getState().setTags(tags);
                  for (const tag of tags) {
                      await tagService.create(currentWsId, tag).catch(console.error);
                  }
              }

              // 3. 如果只有舊版格式 (未搬遷至 wbs 節點)，需要自動升級轉移
              if (!parsed.nodes && oldWorkspaces) {
                  const newNodes: TaskNode[] = [];
                  oldWorkspaces.forEach((ws: any) => {
                      (ws.boards || []).forEach((board: any) => {

                          
                          (board.lists || []).forEach((list: any, listIndex: number) => {
                              const listNodeId = `list_${list.id}`;
                              newNodes.push({
                                  id: listNodeId,
                                  workspaceId: currentWsId,
                                  boardId: currentBoardId,
                                  parentId: null,
                                  title: list.title || '無標題列表',
                                  status: list.status || 'todo',
                                  nodeType: 'group',
                                  order: list.order !== undefined ? list.order : listIndex,
                                  createdAt: list.createdAt || Date.now(),
                                  updatedAt: Date.now()
                              } as TaskNode);
                              
                              (list.cards || []).forEach((card: any, cardIndex: number) => {
                                  const cardNodeId = `card_${card.id}`;
                                  newNodes.push({
                                      id: cardNodeId,
                                      workspaceId: currentWsId,
                                      boardId: currentBoardId,
                                      parentId: listNodeId,
                                      title: card.title || '無標題卡片',
                                      description: card.notes || '',
                                      status: card.status || 'todo',
                                      startDate: card.startDate || '',
                                      endDate: card.endDate || '',
                                      nodeType: 'task',
                                      kanbanStageId: listNodeId,
                                      order: card.order !== undefined ? card.order : cardIndex,
                                      createdAt: card.createdAt || Date.now(),
                                      updatedAt: Date.now()
                                  } as TaskNode);

                                  (card.checklists || []).forEach((cl: any) => {
                                      (cl.items || []).forEach((cli: any, cliIndex: number) => {
                                          newNodes.push({
                                              id: `cli_${card.id}_${cli.id}`,
                                              workspaceId: currentWsId,
                                              boardId: currentBoardId,
                                              parentId: cardNodeId,
                                              title: cli.title || cli.text || '',
                                              status: (cli.status || (cli.completed ? 'completed' : 'todo')),
                                              startDate: cli.startDate || '',
                                              endDate: cli.endDate || '',
                                              nodeType: 'task',
                                              order: cliIndex,
                                              createdAt: Date.now(),
                                              updatedAt: Date.now()
                                          } as TaskNode);
                                      });
                                  });
                              });
                          });
                      });
                  });

                  get().setNodes(newNodes);
                  importedNodeIds = new Set(newNodes.map(node => node.id));
                  await nodeService.replaceAllByProject(currentWsId, currentBoardId, newNodes);
              }

              // 4. Dependencies
              if (importedNodeIds.size > 0) {
                  importedDependencies = normalizeImportedDependencies(parsed.dependencies, importedNodeIds);
                  set({ dependencies: importedDependencies });

                  for (const dependency of importedDependencies) {
                      await dependencyService.set(currentWsId, currentBoardId, dependency);
                  }
              }

              alert(`ProJet 資料已成功匯入並同步至雲端！任務 ${importedNodeIds.size} 筆，依賴 ${importedDependencies.length} 筆。`);
              return;
          }

          alert('無效的備份檔案格式。只接受 wbs-1.0 或 2.0 資料格式。');
      } catch (e) {
          console.error('Import error:', e);
          alert('匯入或同步備份資料時發生錯誤；目前不會宣告匯入成功，請檢查檔案內容或稍後重試。');
      }
  }

}));

configureDependencyScheduleConfirmation(async (operation, group, result) => {
  if (useAuthStore.getState().user?.uid !== operation.accountId) return;
  const nodes = { ...useWbsStore.getState().nodes };
  for (const canonical of result.nodes) {
    const current = nodes[canonical.id];
    const planned = operation.after[canonical.id];
    if (!current || !planned || current.workspaceId !== operation.workspaceId || current.boardId !== group.boardId) continue;
    // Receipt replay returns today's canonical values. Apply them only if this
    // client still displays this operation's preview, preserving later edits.
    const prior = operation.before[canonical.id];
    if ((sameScheduleSnapshot(scheduleSnapshot(current), scheduleSnapshot(planned)) && current.updatedAt === planned.updatedAt)
      || (prior && sameScheduleSnapshot(scheduleSnapshot(current), scheduleSnapshot(prior)) && current.updatedAt === prior.updatedAt)) {
      nodes[canonical.id] = { ...current, startDate: canonical.startDate, endDate: canonical.endDate,
        status: canonical.status, updatedAt: canonical.updatedAt };
    }
  }
  useWbsStore.setState({ nodes });
  if (result.status !== 'applied') return;
  const record = useRecordStore.getState();
  if (!operation.segmentId) return;
  if (operation.meeting?.boardId !== group.boardId || operation.meeting.workspaceId !== operation.workspaceId) return;
  if (record.draft?.id !== operation.meeting.recordId) return 'meeting-pending';
  const recordedIds = record.draft.metadata?.dependencyScheduleMutationIds;
  const allRecorded = Array.isArray(recordedIds) && group.command.updates.every(update => recordedIds.includes(`${group.command.operationId}:${update.id}`));
  const flushOriginalDraft = async () => {
    const board = useBoardStore.getState();
    if (board.activeWorkspaceId !== operation.meeting!.workspaceId || board.activeBoardId !== operation.meeting!.boardId) return false;
    const { forceFlushMeetingDraft } = await import('../hooks/useMeetingDraftRecovery');
    return forceFlushMeetingDraft();
  };
  if (allRecorded) return record.draft.status !== 'draft' || await flushOriginalDraft() ? undefined : 'meeting-pending';
  if (record.draft.status !== 'draft' || !record.isMeetingMode || !record.meetingLiveCaptureRuntime) return 'meeting-closed';
  if (record.meetingLiveCaptureRuntime.segment.boardId !== operation.meeting.boardId) return 'meeting-pending';
  if (useBoardStore.getState().activeWorkspaceId !== operation.meeting.workspaceId
    || useBoardStore.getState().activeBoardId !== operation.meeting.boardId) return 'meeting-pending';
  for (const update of group.command.updates) {
    const beforeNode = operation.before[update.id];
    const afterNode = operation.after[update.id];
    if (!beforeNode || !afterNode) continue;
    const outcome = await record.commitMeetingTaskMutation({ mutationId: `${group.command.operationId}:${update.id}`,
      durableMutationId: `${group.command.operationId}:${update.id}`,
      segmentId: record.meetingLiveCaptureRuntime.segment.id, beforeNode, afterNode, changedKeys: Object.keys(update.data) as Array<keyof TaskNode> });
    if (outcome === 'failed') throw new Error('SCHEDULE_MEETING_CONFIRMATION_FAILED');
    const latest = useRecordStore.getState();
    const durableIds = latest.draft?.metadata?.dependencyScheduleMutationIds;
    if (latest.draft?.id !== operation.meeting.recordId || !Array.isArray(durableIds)
      || !durableIds.includes(`${group.command.operationId}:${update.id}`)) return 'meeting-pending';
  }
  // Do not delete the schedule journal while its meeting content exists only in
  // Zustand memory. The existing recovery owner checkpoints content and marker.
  return await flushOriginalDraft() ? undefined : 'meeting-pending';
});

// The WBS store is the shared identity map for every task surface. Replacing
// only part of the module graph during Vite Fast Refresh can leave mounted
// consumers subscribed to different store instances: existing tasks appear in
// both snapshots, while newly pasted tasks exist in only one. Reload the local
// development page when this central store changes so every surface binds to
// the same instance. Production builds do not expose import.meta.hot.
if (import.meta.hot) {
  import.meta.hot.accept(() => window.location.reload());
}
