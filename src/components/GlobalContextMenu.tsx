// @ts-nocheck
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Clock3, Plus, Trash2, Pencil, LayoutDashboard, X } from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import { useWbsStore } from '../store/useWbsStore';
import { useMemberStore } from '../store/useMemberStore';
import type { TaskNode } from '../types';
import { TaskDetailsModal } from './TaskDetailsModal';
import TaskAssignmentPicker from './TaskAssignmentPicker';
import { toast } from '../store/useToastStore';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import useDialogStore from '../store/useDialogStore';
import useAuthStore from '../store/useAuthStore';
import { boardService, isHttpBackend } from '../services/dataBackend';
import {
  clearTaskSelection,
  OPEN_TASK_DETAILS_EVENT,
  isTextInputTarget,
  prepareNewTaskNaming,
  rememberTaskDetailsReturnFocus,
  requestMindMapRelationshipStart,
  restoreTaskDetailsReturnFocus,
  selectAndOpenTaskDetails,
} from '../utils/taskInteractions';
import { resolveTaskMenu } from '../interactions/task/resolveTaskInteraction';
import { getTaskActionEnabledMap, guardTaskAction } from '../interactions/task/taskActionGuards';
import { TaskActionMenu } from '../interactions/task/TaskActionMenu';
import type { InteractionContext } from '../interactions/task/types';
import { useTaskPlacementPermissions } from '../hooks/useTaskPlacementPermissions';
import { getReferenceSubtree, PRIMARY_PLACEMENT_PREFIX, primaryPlacementId } from '../features/taskTracking/model';
import { afterTaskDetailsSave, requestTaskDetailsNavigation, useTaskDetailsNavigation } from './taskDetailsNavigation';
import { createBlankTaskNode } from '../features/taskCreation/createBlankTaskNode';
import { isTaskWorkbenchUnplacedTask } from '../features/taskWorkbench/placement';
import { buildTaskSiblingMoveUpdates } from './Wbs/taskDrag/taskMoveUpdateNormalization';
import { createOrderedBoardTask, moveOrderedBoardTask } from '../features/taskCreation/boardTaskOrderActions';
import useRecordStore from '../store/useRecordStore';
import {
  getMeetingTaskReservationValue,
  parseMeetingTaskReservationInput,
} from '../utils/meetingTaskReservation';
import { MEETING_TASK_MENU_PROFILE } from '../interactions/task/profiles';

export const GlobalContextMenu: React.FC = () => {
  const contextMenuState = useBoardStore((state) => state.contextMenuState);
  const setContextMenuState = useBoardStore((state) => state.setContextMenuState);
  const selectedTaskId = useBoardStore((state) => state.selectedTaskId);
  const setSelectedTaskId = useBoardStore((state) => state.setSelectedTaskId);
  const setPendingWorkspaceTitleEditId = useBoardStore((state) => state.setPendingWorkspaceTitleEditId);
  const requestCreateWorkspace = useBoardStore((state) => state.requestCreateWorkspace);
  const setPendingBoardTitleEdit = useBoardStore((state) => state.setPendingBoardTitleEdit);
  const workspaces = useBoardStore((state) => state.workspaces);
  const activeBoardId = useBoardStore((state) => state.activeBoardId);
  const addBoard = useBoardStore((state) => state.addBoard);
  const removeBoard = useBoardStore((state) => state.removeBoard);
  const moveBoardToWorkspace = useBoardStore((state) => state.moveBoardToWorkspace);
  const removeWorkspace = useBoardStore((state) => state.removeWorkspace);
  const switchBoard = useBoardStore((state) => state.switchBoard);
  const showHome = useBoardStore((state) => state.showHome);
  const currentView = useBoardStore((state) => state.currentView);
  const setDependencySelection = useBoardStore((state) => state.setDependencySelection);
  const showStartDate = useBoardStore((state) => state.showStartDate);
  const toggleStartDate = useBoardStore((state) => state.toggleStartDate);
  const addNode = useWbsStore((state) => state.addNode);
  const archiveNode = useWbsStore((state) => state.archiveNode);
  const updateNode = useWbsStore((state) => state.updateNode);
  const duplicateNodeTree = useWbsStore((state) => state.duplicateNodeTree);
  const createTrackingReference = useWbsStore((state) => state.createTrackingReference);
  const moveTrackingReference = useWbsStore((state) => state.moveTrackingReference);
  const removeTrackingReference = useWbsStore((state) => state.removeTrackingReference);
  const trackingReferenceCapability = useWbsStore((state) => state.trackingReferenceCapability);
  const { canCreateTask: boardCanCreateTask, canEditTask: boardCanEditTask, canMoveTask: boardCanMoveTask, canDeleteTask: boardCanDeleteTask, canAssignTask: boardCanAssignTask, canCreateDependency: boardCanCreateDependency, canManageTaskReference: boardCanManageTaskReference, canCreateBoard, canDeleteWorkspace, canEditBoardSettings, canMoveBoardBetweenWorkspaces } = useBoardPermissions();
  const currentNode = useWbsStore((state) => contextMenuState?.kind === 'task' ? state.nodes[contextMenuState.nodeId] : null);
  const currentTrackingReference = useWbsStore((state) => contextMenuState?.kind === 'task' && contextMenuState.trackingReferenceId
    ? state.trackingReferences.find(reference => reference.id === contextMenuState.trackingReferenceId && !reference.removedAt) || null
    : null);
  const taskPlacementPermissions = useTaskPlacementPermissions(currentNode, currentTrackingReference);
  const canCreateTask = currentNode ? taskPlacementPermissions.canCreateTask : boardCanCreateTask;
  const canEditTask = currentNode ? taskPlacementPermissions.canEditTask : boardCanEditTask;
  const canMoveTask = currentTrackingReference
    ? taskPlacementPermissions.canManageTaskReference
    : (currentNode ? taskPlacementPermissions.canMoveTask : boardCanMoveTask);
  const canDeleteTask = currentNode ? taskPlacementPermissions.canDeleteTask : boardCanDeleteTask;
  const canAssignTask = currentNode ? taskPlacementPermissions.canAssignTask : boardCanAssignTask;
  const canCreateDependency = currentNode ? taskPlacementPermissions.canCreateDependency : boardCanCreateDependency;
  const canManageTaskReference = currentNode ? taskPlacementPermissions.canManageTaskReference : boardCanManageTaskReference;
  const currentUserId = useAuthStore((state) => state.user?.uid);
  const isMeetingMode = useRecordStore((state) => state.isMeetingMode);
  const meetingDraft = useRecordStore((state) => state.draft);
  const setMeetingTaskReservation = useRecordStore((state) => state.setMeetingTaskReservation);
  const workspaceMembers = useMemberStore((state) => state.workspaceMembers);
  const currentBoardAccess = useMemberStore((state) => state.currentBoardAccess);
  const boardMembers = useMemberStore((state) => state.boardMembers);
  const membersLoading = useMemberStore((state) => state.loading);
  const detailsNavigation = useTaskDetailsNavigation();
  const detailsNodeId = detailsNavigation.current?.taskId || null;
  const detailsTrackingReferenceId = detailsNavigation.current?.trackingReferenceId || null;
  const [transferBoardTarget, setTransferBoardTarget] = useState(null);
  const [isAssigneeMenuOpen, setIsAssigneeMenuOpen] = useState(false);
  const [isDeletingWorkspace, setIsDeletingWorkspace] = useState(false);
  const [reservationInput, setReservationInput] = useState('');
  const [reservationError, setReservationError] = useState<string | null>(null);
  const reservationInputRef = useRef<HTMLInputElement | null>(null);
  const [menuPosition, setMenuPosition] = useState({ left: 12, top: 12, maxHeight: 320 });
  const menuRef = useRef<HTMLDivElement | null>(null);
  const openedAtRef = useRef(0);

  const IGNORE_OPENING_TOUCH_MS = 750;
  const MENU_WIDTH = 220;
  const VIEWPORT_PADDING = 12;
  const menuKind = contextMenuState?.kind || 'task';
  const isTaskMenu = menuKind === 'task';
  const meetingReservationSurfaceIds = ['board.column-header', 'board.card', 'board.checklist-row'];
  const reservationContextKey = contextMenuState?.kind === 'task'
    ? `${contextMenuState.nodeId}:${contextMenuState.surfaceId || ''}:${contextMenuState.interactionId || ''}`
    : null;
  const isActiveMeetingDraft = Boolean(
    isMeetingMode
    && meetingDraft?.type === 'meeting'
    && meetingDraft.status === 'draft',
  );
  const isMeetingReservationSurface = Boolean(
    contextMenuState?.kind === 'task'
    && meetingReservationSurfaceIds.includes(contextMenuState.surfaceId || ''),
  );
  const canEditMeetingReservation = Boolean(
    isActiveMeetingDraft
    && isMeetingReservationSurface
    && currentUserId
    && meetingDraft?.recordedBy === currentUserId
    && currentNode
    && !currentNode.isArchived
    && currentNode.boardId === activeBoardId,
  );
  const currentReservationValue = getMeetingTaskReservationValue(meetingDraft?.metadata, currentNode?.id || '');
  const isReservationEditorOpen = Boolean(contextMenuState?.isOpen && canEditMeetingReservation && reservationContextKey);
  const taskMenuInteractionContext: InteractionContext | null = isTaskMenu && contextMenuState?.kind === 'task'
    ? {
      interactionId: contextMenuState.interactionId || 'legacy-context-menu',
      location: contextMenuState.interactionLocation || { hostMode: currentView === 'mindmap' || currentView === 'board' || currentView === 'gantt' || currentView === 'calendar' ? currentView : 'list', origin: 'mode-primary' },
      surfaceId: contextMenuState.surfaceId || 'list.row',
      taskId: contextMenuState.nodeId,
      modality: 'fine-pointer',
      transientOwners: [],
      blockers: [],
    }
    : null;
  const candidateTaskMenuActionIds = taskMenuInteractionContext
    ? resolveTaskMenu(
      taskMenuInteractionContext,
      [
        { menu: { include: ['task.toggle-complete'] } },
        ...(canEditMeetingReservation ? [MEETING_TASK_MENU_PROFILE] : []),
      ],
    ).filter(actionId =>
      (actionId !== 'task.create-tracking-reference' || (!currentTrackingReference && trackingReferenceCapability.supported))
        && (actionId !== 'task.remove-tracking-reference' || Boolean(currentTrackingReference && trackingReferenceCapability.supported))
    )
    : [];
  const candidateTaskActionEnabled = getTaskActionEnabledMap(candidateTaskMenuActionIds, {
    nodeExists: Boolean(currentNode),
    canCreateTask,
    canEditTask,
    canMoveTask,
    canDeleteTask,
    canAssignTask,
    canCreateDependency,
    canManageTaskReference: canManageTaskReference && trackingReferenceCapability.supported,
    canEditMeetingReservation,
  });
  const resolvedTaskMenuActionIds = candidateTaskMenuActionIds.filter(actionId => candidateTaskActionEnabled[actionId]);
  const isDependencySupportedView = resolvedTaskMenuActionIds.includes('task.dependency-start')
    && resolvedTaskMenuActionIds.includes('task.dependency-end');
  const taskActionEnabled = {
    ...candidateTaskActionEnabled,
    'task.archive': canDeleteTask,
  };
  const getWorkspace = (workspaceId: string) => workspaces.find(workspace => workspace.id === workspaceId);
  const getWorkspaceRole = (workspaceId: string) => {
    if (currentBoardAccess?.workspaceId === workspaceId) return currentBoardAccess.workspaceRole;
    return workspaceMembers.find(member => member.workspaceId === workspaceId && member.userId === currentUserId && member.status === 'active')?.role;
  };
  const isWorkspaceOwner = (workspaceId: string) => {
    const workspace = getWorkspace(workspaceId);
    return Boolean(currentUserId && workspace?.ownerId === currentUserId);
  };

  const reopenCompletedTaskForInsert = (node: TaskNode | null | undefined) => {
    if (!node || node.status !== 'completed') return;
    if (!canEditTask) {
      toast.warning('已新增任務，但你沒有權限自動變更完成狀態。');
      return;
    }
    updateNode(node.id, { status: 'in_progress', updatedAt: Date.now() });
    toast.info('已將完成任務改為進行中，並新增任務。');
  };
  const canCreateBoardInWorkspace = (workspaceId: string) => {
    if (isHttpBackend) return getWorkspace(workspaceId)?.sessionCapabilities?.includes('create_board') === true;
    if (currentBoardAccess?.workspaceId === workspaceId && canCreateBoard) return true;
    if (isWorkspaceOwner(workspaceId)) return true;
    const role = getWorkspaceRole(workspaceId);
    return role === 'owner' || role === 'admin' || role === 'project_manager';
  };
  const canDeleteWorkspaceInWorkspace = (workspaceId: string) => {
    if (isHttpBackend) return getWorkspace(workspaceId)?.sessionCapabilities?.includes('delete_workspace') === true;
    if (currentBoardAccess?.workspaceId === workspaceId && canDeleteWorkspace) return true;
    if (isWorkspaceOwner(workspaceId)) return true;
    return getWorkspaceRole(workspaceId) === 'owner';
  };
  const canEditBoardSettingsInWorkspace = (workspaceId: string, boardId: string) => {
    if (isHttpBackend) return getWorkspace(workspaceId)?.boards.find(board => board.id === boardId)
      ?.sessionCapabilities?.includes('edit_board_settings') === true;
    if (currentBoardAccess?.workspaceId === workspaceId && canEditBoardSettings) return true;
    if (isWorkspaceOwner(workspaceId)) return true;
    const role = getWorkspaceRole(workspaceId);
    return role === 'owner' || role === 'admin' || role === 'project_manager';
  };
  const canMoveBoardFromWorkspace = (workspaceId: string, boardId: string) => {
    if (isHttpBackend) return getWorkspace(workspaceId)?.boards.find(board => board.id === boardId)
      ?.sessionCapabilities?.includes('move_board_between_workspaces') === true;
    if (currentBoardAccess?.workspaceId === workspaceId && canMoveBoardBetweenWorkspaces) return true;
    if (
      currentBoardAccess?.workspaceId === workspaceId &&
      ['owner', 'admin', 'project_manager'].includes(currentBoardAccess.boardRole || '')
    ) return true;
    if (isWorkspaceOwner(workspaceId)) return true;
    const role = getWorkspaceRole(workspaceId);
    return role === 'owner' || role === 'admin' || role === 'project_manager';
  };
  const assigneeOptions = boardMembers.map(member => ({
    id: member.userId,
    label: member.profile?.displayName || member.profile?.email || member.userId,
    role: member.role,
  }));
  const enterDependencyMode = (side: 'start' | 'end') => {
    if (!canCreateDependency) return;
    if (!contextMenuState) return;
    if (!showStartDate) toggleStartDate();
    setDependencySelection({ id: contextMenuState.nodeId, side, title: contextMenuState.title });
    closeContextMenu();
  };

  const closeContextMenu = React.useCallback((options: { preserveTaskSelection?: boolean } = {}) => {
    const currentContextMenuState = useBoardStore.getState().contextMenuState;
    const wasTaskMenu = currentContextMenuState?.kind === 'task';
    setContextMenuState(null);
    if (!wasTaskMenu) return;

    // A browser contextmenu keeps focus on the source row. Remove that
    // transient focus ring when the menu closes; keyboard focus is restored by
    // the existing task-details return-focus flow when navigation needs it.
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && activeElement.closest('[data-task-surface-source="true"]')) {
      activeElement.blur();
    }

    if (!options.preserveTaskSelection) {
      clearTaskSelection();
      return;
    }

    // Opening a menu inside Task Details temporarily selects the child row so
    // its hover/target state remains visible. Once dismissed, restore the
    // task represented by the modal instead of leaving the child highlighted.
    if (detailsNodeId) setSelectedTaskId(detailsNodeId);
  }, [detailsNodeId, setContextMenuState, setSelectedTaskId]);

  useEffect(() => {
    if (!contextMenuState?.isOpen || contextMenuState.kind !== 'task') {
      setReservationError(null);
    }
  }, [contextMenuState?.isOpen, contextMenuState?.kind, contextMenuState?.nodeId, contextMenuState?.surfaceId, contextMenuState?.interactionId]);

  useEffect(() => {
    if (!isReservationEditorOpen) return undefined;
    setReservationInput(currentReservationValue === null ? '' : String(currentReservationValue));
    setReservationError(null);
    const focusInput = () => {
      reservationInputRef.current?.focus();
      reservationInputRef.current?.select();
    };
    if (typeof requestAnimationFrame === 'function') {
      const frameId = requestAnimationFrame(focusInput);
      return () => cancelAnimationFrame(frameId);
    }
    focusInput();
    return undefined;
  }, [currentReservationValue, isReservationEditorOpen, reservationContextKey]);

  const cancelReservationEditor = () => {
    setReservationError(null);
    closeContextMenu({ preserveTaskSelection: true });
  };

  const commitReservation = () => {
    if (!canEditMeetingReservation || !currentNode || !currentUserId || !activeBoardId) return;
    const parsed = parseMeetingTaskReservationInput(reservationInput);
    if (parsed.status === 'invalid') {
      setReservationError(parsed.message);
      return;
    }
    try {
      const result = setMeetingTaskReservation({
        taskId: currentNode.id,
        value: parsed.status === 'clear' ? null : parsed.value,
        currentUserId,
        activeBoardId,
        taskExists: Boolean(currentNode),
        taskArchived: Boolean(currentNode.isArchived),
        taskBoardId: currentNode.boardId,
      });
      if (result === 'denied') {
        setReservationError('目前無法更新預約時間');
        return;
      }
      closeContextMenu({ preserveTaskSelection: true });
    } catch (error) {
      console.error('[GlobalContextMenu] meeting reservation failed:', error);
      setReservationError('目前無法更新預約時間');
    }
  };

  const meetingReservationEditor = isReservationEditorOpen ? (
    <div className="px-3 py-1.5" data-meeting-reservation-editor="true">
      <div className="flex min-h-9 items-center gap-2.5">
        <Clock3 size={14} aria-hidden="true" className="flex-shrink-0 text-indigo-500" />
        <input
          ref={reservationInputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          value={reservationInput}
          onChange={(event) => {
            setReservationInput(event.target.value);
            setReservationError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              cancelReservationEditor();
              return;
            }
            if (event.key === 'Enter') {
              if (event.nativeEvent.isComposing || event.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              event.stopPropagation();
              commitReservation();
            }
          }}
          aria-label="預約時間"
          aria-invalid={reservationError ? 'true' : 'false'}
          aria-describedby={reservationError ? 'meeting-reservation-error' : undefined}
          placeholder="預約時間"
          className="min-w-0 flex-1 rounded border border-indigo-300 bg-white px-2 py-1 text-sm text-slate-800 outline-none ring-indigo-200 focus:ring-2"
          data-meeting-reservation-input="true"
        />
      </div>
      {reservationError ? (
        <p id="meeting-reservation-error" role="alert" className="mt-1 text-[11px] leading-4 text-rose-600">
          {reservationError}
        </p>
      ) : null}
    </div>
  ) : null;

  useEffect(() => {
    const handleOpenTaskDetails = (event: Event) => {
      const customEvent = event as CustomEvent<{ taskId: string; trackingReferenceId?: string }>;
      if (customEvent.detail?.taskId) {
        if (detailsNodeId) {
          // Some launchers preselect the target. Keep selection with the open
          // draft until the editor has accepted the navigation.
          setSelectedTaskId(detailsNodeId);
          if (customEvent.detail.taskId !== detailsNodeId
            || (customEvent.detail.trackingReferenceId || null) !== detailsTrackingReferenceId) {
            requestTaskDetailsNavigation(customEvent.detail);
          }
          return;
        }
        setSelectedTaskId(customEvent.detail.taskId);
        detailsNavigation.openRoot({
          taskId: customEvent.detail.taskId,
          trackingReferenceId: customEvent.detail.trackingReferenceId,
        });
      }
    };

    document.addEventListener(OPEN_TASK_DETAILS_EVENT, handleOpenTaskDetails);

    return () => {
      document.removeEventListener(OPEN_TASK_DETAILS_EVENT, handleOpenTaskDetails);
    };
  }, [detailsNavigation, detailsNodeId, detailsTrackingReferenceId, setSelectedTaskId]);

  useEffect(() => {
    if (!contextMenuState) return;

    const close = () => closeContextMenu({ preserveTaskSelection: Boolean(detailsNodeId) });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      close();
    };
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [contextMenuState, detailsNodeId, closeContextMenu]);

  useEffect(() => {
    const handleTaskShortcut = (event: KeyboardEvent) => {
      if (!selectedTaskId || detailsNodeId || contextMenuState?.isOpen) return;
      if (!['list', 'board', 'gantt'].includes(currentView)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextInputTarget(event.target)) return;
      if (event.isComposing) return;

      if (event.key === 'Enter') {
        event.preventDefault();
        selectAndOpenTaskDetails(selectedTaskId);
      }
    };

    window.addEventListener('keydown', handleTaskShortcut);
    return () => window.removeEventListener('keydown', handleTaskShortcut);
  }, [
    contextMenuState?.isOpen,
    currentView,
    detailsNodeId,
    selectedTaskId,
  ]);

  useLayoutEffect(() => {
    if (contextMenuState?.isOpen) {
      openedAtRef.current = performance.now();
      setIsAssigneeMenuOpen(false);
    }
  }, [contextMenuState?.isOpen, contextMenuState?.nodeId, contextMenuState?.x, contextMenuState?.y]);

  useLayoutEffect(() => {
    if (!contextMenuState?.isOpen) return;

    const updateMenuPosition = () => {
      const viewport = window.visualViewport;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const menuRect = menuRef.current?.getBoundingClientRect();
      const menuWidth = menuRect?.width || MENU_WIDTH;
      const maxHeight = Math.max(160, viewportHeight - VIEWPORT_PADDING * 2);
      const fullMenuHeight = menuRef.current?.scrollHeight || menuRect?.height || 0;
      const menuHeight = Math.min(fullMenuHeight, maxHeight);

      const left = Math.min(
        Math.max(VIEWPORT_PADDING, contextMenuState.x),
        Math.max(VIEWPORT_PADDING, viewportWidth - menuWidth - VIEWPORT_PADDING),
      );

      const desiredTop = contextMenuState.y;
      const availableBottom = viewportHeight - desiredTop - VIEWPORT_PADDING;
      const top = menuHeight > 0 && menuHeight > availableBottom
        ? Math.max(VIEWPORT_PADDING, viewportHeight - menuHeight - VIEWPORT_PADDING)
        : Math.max(VIEWPORT_PADDING, desiredTop);

      setMenuPosition({ left, top, maxHeight });
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.visualViewport?.addEventListener('resize', updateMenuPosition);

    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.visualViewport?.removeEventListener('resize', updateMenuPosition);
    };
  }, [MENU_WIDTH, VIEWPORT_PADDING, contextMenuState?.isOpen, contextMenuState?.nodeId, contextMenuState?.x, contextMenuState?.y, isDependencySupportedView, isReservationEditorOpen, reservationError]);

  const closeFromOutsideEvent = (event: React.PointerEvent | React.MouseEvent) => {
    const elapsed = performance.now() - openedAtRef.current;

    if (elapsed < IGNORE_OPENING_TOUCH_MS) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    closeContextMenu({ preserveTaskSelection: Boolean(detailsNodeId) });
  };

  const handleAddChild = async () => {
    if (!canCreateTask) return;
    if (!contextMenuState) return;

    const state = useWbsStore.getState();
    const node = state.nodes[contextMenuState.nodeId];
    if (!node) return;

    const childrenIds = state.parentNodesIndex[contextMenuState.nodeId] || [];
    const newNode = createBlankTaskNode({
      id: `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      workspaceId: node.workspaceId,
      boardId: node.boardId,
      parentId: node.id,
      nodeType: 'task',
      order: childrenIds.length,
    });

    closeContextMenu({ preserveTaskSelection: true });
    if (isTaskWorkbenchUnplacedTask(node)) {
      reopenCompletedTaskForInsert(node);
      addNode(newNode);
    } else {
      if (!await createOrderedBoardTask(newNode, undefined, true)) return;
    }
    prepareNewTaskNaming(newNode.id);
  };

  const handleAddSibling = async () => {
    if (!canCreateTask) return;
    if (!contextMenuState) return;

    const state = useWbsStore.getState();
    const node = state.nodes[contextMenuState.nodeId];
    if (!node) return;

    const newNode = createBlankTaskNode({
      id: `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      workspaceId: node.workspaceId,
      boardId: node.boardId,
      parentId: node.parentId || null,
      nodeType: node.parentId ? 'task' : (node.nodeType || 'task'),
      order: Math.floor(node.order) + 1,
    });

    closeContextMenu({ preserveTaskSelection: true });
    if (isTaskWorkbenchUnplacedTask(node)) {
      reopenCompletedTaskForInsert(node.parentId ? state.nodes[node.parentId] : null);
      addNode(newNode);
    } else {
      if (!await createOrderedBoardTask(newNode, node.id, true)) return;
    }
    prepareNewTaskNaming(newNode.id);
  };

  const handleMoveUp = async () => {
    if (!canMoveTask) return;
    if (!contextMenuState) return;
    const state = useWbsStore.getState();
    const node = state.nodes[contextMenuState.nodeId];

    if (currentTrackingReference) {
      const parentPlacementId = currentTrackingReference.parentPlacementId;
      if (!parentPlacementId) {
        toast.warning('已經是最上層任務，無法再往上移動。');
        closeContextMenu();
        return;
      }
      const parentReference = parentPlacementId.startsWith(PRIMARY_PLACEMENT_PREFIX)
        ? null
        : state.trackingReferences.find(reference => reference.id === parentPlacementId && !reference.removedAt);
      const parentTask = parentPlacementId.startsWith(PRIMARY_PLACEMENT_PREFIX)
        ? state.nodes[parentPlacementId.slice(PRIMARY_PLACEMENT_PREFIX.length)]
        : null;
      const targetParentPlacementId = parentReference?.parentPlacementId
        ?? (parentTask?.parentId ? primaryPlacementId(parentTask.parentId) : null);
      try {
        await moveTrackingReference({
          referenceId: currentTrackingReference.id,
          targetBoardId: currentTrackingReference.boardId,
          targetParentPlacementId,
          anchorPlacementId: parentPlacementId,
          position: 'after',
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '移動追蹤副本失敗，原位置已保留。');
      } finally {
        closeContextMenu({ preserveTaskSelection: true });
      }
      return;
    }

    if (!node || !node.parentId) {
      toast.warning('已經是最上層任務，無法再往上移動。');
      closeContextMenu();
      return;
    }

    const parentNode = state.nodes[node.parentId];
    if (!parentNode) return;

    closeContextMenu();
    if (isTaskWorkbenchUnplacedTask(node)) {
      const updates = buildTaskSiblingMoveUpdates(node.id, parentNode.id, 'after', state.nodes);
      if (!updates) return;
      state.batchUpdateNodes(updates, { label: '往上一階' });
      return;
    }
    await moveOrderedBoardTask(node.id, { parentId: parentNode.parentId, anchorId: parentNode.id, position: 'after' });
  };

  const handleMoveDown = async () => {
    if (!canMoveTask) return;
    if (!contextMenuState) return;
    const state = useWbsStore.getState();
    const node = state.nodes[contextMenuState.nodeId];
    if (!node) return;

    if (currentTrackingReference) {
      const parentPlacementId = currentTrackingReference.parentPlacementId;
      const primarySiblings = parentPlacementId === null
        ? Object.values(state.nodes).filter(task => task.boardId === currentTrackingReference.boardId && !task.parentId && !task.isArchived)
        : parentPlacementId.startsWith(PRIMARY_PLACEMENT_PREFIX)
          ? Object.values(state.nodes).filter(task => task.boardId === currentTrackingReference.boardId
            && task.parentId === parentPlacementId.slice(PRIMARY_PLACEMENT_PREFIX.length)
            && !task.isArchived)
          : [];
      const placementSiblings = [
        ...primarySiblings.map(task => ({ placementId: primaryPlacementId(task.id), order: task.order, task })),
        ...state.trackingReferences
          .filter(reference => !reference.removedAt
            && reference.boardId === currentTrackingReference.boardId
            && reference.parentPlacementId === parentPlacementId)
          .map(reference => ({ placementId: reference.id, order: reference.order, task: state.nodes[reference.taskId] })),
      ].sort((left, right) => left.order - right.order || left.placementId.localeCompare(right.placementId));
      const currentIndex = placementSiblings.findIndex(sibling => sibling.placementId === currentTrackingReference.id);
      if (currentIndex <= 0) {
        toast.warning('沒有前一個相鄰的任務，無法往下移動成為其下層任務。');
        closeContextMenu();
        return;
      }
      const previousSibling = placementSiblings[currentIndex - 1];
      if (previousSibling.task?.status === 'completed') {
        toast.warning('無法移動到已完成的任務之下。');
        closeContextMenu();
        return;
      }
      try {
        await moveTrackingReference({
          referenceId: currentTrackingReference.id,
          targetBoardId: currentTrackingReference.boardId,
          targetParentPlacementId: previousSibling.placementId,
          position: 'append',
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '移動追蹤副本失敗，原位置已保留。');
      } finally {
        closeContextMenu({ preserveTaskSelection: true });
      }
      return;
    }

    const siblings = (state.parentNodesIndex[node.parentId || 'root'] || [])
      .map(id => state.nodes[id])
      .filter(sibling => sibling && !sibling.isArchived && sibling.boardId === node.boardId && sibling.workspaceId === node.workspaceId)
      .sort((a, b) => a.order - b.order);

    const currentIndex = siblings.findIndex(s => s.id === node.id);

    if (currentIndex <= 0) {
      toast.warning('沒有前一個相鄰的任務，無法往下移動成為其下層任務。');
      closeContextMenu();
      return;
    }

    const prevSibling = siblings[currentIndex - 1];

    if (prevSibling.status === 'completed') {
      toast.warning('無法移動到已完成的任務之下。');
      closeContextMenu();
      return;
    }

    const newParentId = prevSibling.id;
    const newSiblings = state.parentNodesIndex[newParentId] || [];
    const maxOrder = newSiblings.length > 0
      ? Math.max(...newSiblings.map(id => state.nodes[id]?.order || 0))
      : 0;

    closeContextMenu();
    if (isTaskWorkbenchUnplacedTask(node)) {
      updateNode(node.id, { parentId: newParentId, order: maxOrder + 1 });
    } else {
      await moveOrderedBoardTask(node.id, { parentId: newParentId, position: 'append' });
    }
  };

  const handleDuplicate = async () => {
    if (!canCreateTask) return;
    if (!contextMenuState) return;

    try {
      const result = await duplicateNodeTree(contextMenuState.nodeId, {
        includeInternalDependencies: true,
        canCreateDependency,
      });
      if (result) {
        const dependencyText = result.dependencyCount > 0
          ? `，包含 ${result.dependencyCount} 個內部依賴`
          : '';
        toast.success(`已複製 ${result.nodeCount} 個任務${dependencyText}。`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '複製任務失敗。');
    } finally {
      closeContextMenu();
    }
  };

  const handleArchive = async () => {
    if (!currentNode || !guardTaskAction('task.archive', { canDeleteTask }).allowed) return;
    const nodeId = currentNode.id;
    closeContextMenu();
    const confirmed = await useDialogStore.getState().showConfirm(
      `確定要封存任務「${currentNode.title || '未命名任務'}」嗎？`,
    );
    const latestNode = useWbsStore.getState().nodes[nodeId];
    if (confirmed && latestNode && !latestNode.isArchived) archiveNode(nodeId);
  };

  const handleCreateTrackingReference = async () => {
    if (!canManageTaskReference || currentTrackingReference || !trackingReferenceCapability.supported || !contextMenuState || contextMenuState.kind !== 'task') return;
    try {
      const reference = await createTrackingReference(contextMenuState.nodeId);
      if (reference) toast.success('已建立追蹤副本；請拖曳虛線副本到要追蹤的位置。');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '建立追蹤副本失敗。');
    } finally {
      closeContextMenu({ preserveTaskSelection: true });
    }
  };

  const handleRemoveTrackingReference = async () => {
    if (!canManageTaskReference || !currentTrackingReference || !trackingReferenceCapability.supported) return;
    const subtreeCount = getReferenceSubtree(useWbsStore.getState().trackingReferences, currentTrackingReference.id).length;
    if (subtreeCount > 1 && !window.confirm(`將移除此處的 ${subtreeCount} 個追蹤位置，正本任務不會被刪除。確定繼續？`)) return;
    try {
      await removeTrackingReference(currentTrackingReference.id);
      toast.success(subtreeCount > 1 ? `已移除此處的 ${subtreeCount} 個追蹤位置。` : '已移除此處追蹤。');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '移除追蹤副本失敗，原位置已保留。');
    } finally {
      closeContextMenu({ preserveTaskSelection: true });
    }
  };

  const handleTaskAction = (actionId) => {
    switch (actionId) {
      case 'task.toggle-complete': {
        if (!canEditTask || !currentNode) return;
        updateNode(currentNode.id, {
          status: currentNode.status === 'completed' ? 'todo' : 'completed',
          updatedAt: Date.now(),
        });
        useWbsStore.getState().recalculateAncestorStatus(currentNode.id);
        return closeContextMenu({ preserveTaskSelection: true });
      }
      case 'task.open-details':
        if (contextMenuState?.kind !== 'task') return;
        if (detailsNodeId && contextMenuState.surfaceId === 'task-details.subtask-row') {
          requestTaskDetailsNavigation({
            taskId: contextMenuState.nodeId,
            trackingReferenceId: contextMenuState.trackingReferenceId,
            returnFocusPlacementId: contextMenuState.taskPlacementContext?.placementId,
          });
          return closeContextMenu({ preserveTaskSelection: true });
        }
        rememberTaskDetailsReturnFocus(contextMenuState.taskPlacementContext?.placementId
          ? Array.from(document.querySelectorAll<HTMLElement>('[data-task-placement-id]'))
            .find(element => element.getAttribute('data-task-placement-id') === contextMenuState.taskPlacementContext?.placementId) || null
          : null);
        selectAndOpenTaskDetails(contextMenuState.nodeId, contextMenuState.trackingReferenceId);
        return closeContextMenu({ preserveTaskSelection: true });
      case 'task.create-sibling': return afterTaskDetailsSave(() => void handleAddSibling());
      case 'task.create-child': return afterTaskDetailsSave(() => void handleAddChild());
      case 'task.create-relationship': {
        if (contextMenuState?.kind !== 'task' || !canEditTask) return;
        requestMindMapRelationshipStart(contextMenuState.nodeId);
        return closeContextMenu({ preserveTaskSelection: true });
      }
      case 'task.duplicate': return handleDuplicate();
      case 'task.create-tracking-reference': return handleCreateTrackingReference();
      case 'task.remove-tracking-reference': return handleRemoveTrackingReference();
      case 'task.edit-meeting-reservation':
        return;
      case 'task.dependency-start': return enterDependencyMode('start');
      case 'task.dependency-end': return enterDependencyMode('end');
      case 'task.promote': return handleMoveUp();
      case 'task.demote': return handleMoveDown();
      case 'task.archive': return handleArchive();
      default: return undefined;
    }
  };

  const handleRenameWorkspace = () => {
    if (!contextMenuState || contextMenuState.kind !== 'workspace') return;
    if (isHttpBackend && !getWorkspace(contextMenuState.workspaceId)?.sessionCapabilities?.includes('manage_workspace_settings')) return;
    setPendingWorkspaceTitleEditId(contextMenuState.workspaceId);
    closeContextMenu();
  };

  const handleCreateWorkspace = () => {
    requestCreateWorkspace();
    closeContextMenu();
  };

  const handleAddBoardToWorkspace = () => {
    if (!contextMenuState || contextMenuState.kind !== 'workspace') return;
    if (!canCreateBoardInWorkspace(contextMenuState.workspaceId)) return;
    const boardId = addBoard(contextMenuState.workspaceId, '未命名看板');
    if (boardId) {
      setPendingBoardTitleEdit({ workspaceId: contextMenuState.workspaceId, boardId });
    }
    closeContextMenu();
  };

  const handleDeleteWorkspace = async () => {
    if (!contextMenuState || contextMenuState.kind !== 'workspace') return;
    if (!canDeleteWorkspaceInWorkspace(contextMenuState.workspaceId)) return;
    const { workspaceId, title } = contextMenuState;
    const confirmed = await useDialogStore.getState().showConfirm(`確定要刪除工作區「${title}」嗎？這會一併刪除底下的看板。`);
    if (confirmed) {
      setIsDeletingWorkspace(true);
      try {
        await removeWorkspace(workspaceId);
        toast.success(`已刪除工作區「${title}」。`);
      } catch (error) {
        console.error('[GlobalContextMenu] delete workspace failed:', error);
        toast.error(error instanceof Error ? error.message : '刪除工作區失敗，請重新整理後再試。');
      } finally {
        setIsDeletingWorkspace(false);
      }
    }
    closeContextMenu();
  };

  const handleOpenBoard = () => {
    if (!contextMenuState || contextMenuState.kind !== 'board') return;
    afterTaskDetailsSave(() => switchBoard(contextMenuState.workspaceId, contextMenuState.boardId));
    closeContextMenu();
  };

  const handleRenameBoard = () => {
    if (!contextMenuState || contextMenuState.kind !== 'board') return;
    if (isHttpBackend && !canEditBoardSettingsInWorkspace(contextMenuState.workspaceId, contextMenuState.boardId)) return;
    setPendingBoardTitleEdit({
      workspaceId: contextMenuState.workspaceId,
      boardId: contextMenuState.boardId,
    });
    closeContextMenu();
  };

  const handleAddSiblingBoard = () => {
    if (!contextMenuState || contextMenuState.kind !== 'board') return;
    if (!canCreateBoardInWorkspace(contextMenuState.workspaceId)) return;
    const boardId = addBoard(contextMenuState.workspaceId, '未命名看板');
    if (boardId) {
      setPendingBoardTitleEdit({ workspaceId: contextMenuState.workspaceId, boardId });
    }
    closeContextMenu();
  };

  const handleOpenTransferBoard = () => {
    if (!contextMenuState || contextMenuState.kind !== 'board') return;
    if (!canMoveBoardFromWorkspace(contextMenuState.workspaceId, contextMenuState.boardId)) return;
    setTransferBoardTarget({
      workspaceId: contextMenuState.workspaceId,
      boardId: contextMenuState.boardId,
      title: contextMenuState.title,
    });
    closeContextMenu();
  };

  const handleDeleteBoard = async () => {
    if (!contextMenuState || contextMenuState.kind !== 'board') return;
    if (!canEditBoardSettingsInWorkspace(contextMenuState.workspaceId, contextMenuState.boardId)) return;
    const { workspaceId, boardId, title } = contextMenuState;
    const confirmed = await useDialogStore.getState().showConfirm(`確定要刪除看板「${title}」嗎？`);
    if (confirmed) {
      try {
        await removeBoard(workspaceId, boardId);
        if (activeBoardId === boardId) showHome();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '刪除看板失敗，請重新整理後再試。');
      }
    }
    closeContextMenu();
  };

  return (
    <>
      {contextMenuState?.isOpen && (
        <>
          <div
            className="context-menu-backdrop fixed inset-0 z-[10028]"
            onPointerDown={closeFromOutsideEvent}
            onContextMenu={closeFromOutsideEvent}
          />
          <div
            ref={menuRef}
            onClick={(event) => event.stopPropagation()}
            data-global-context-menu="true"
            data-global-context-menu-kind={menuKind}
            className="fixed z-[10029] flex w-[220px] flex-col overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-xl dark:border-gray-700 dark:bg-gray-800"
            style={{ top: menuPosition.top, left: menuPosition.left, maxHeight: menuPosition.maxHeight }}
          >
            {menuKind === 'task' && (
              <div className="touch-menu-title truncate border-b border-slate-100 px-3 pb-3 font-semibold text-slate-800">
                {contextMenuState.title}
              </div>
            )}
            {menuKind !== 'task' ? (
              <div className="mb-1 border-b border-gray-100 px-3 py-2 dark:border-gray-700/50">
                <p
                  className="truncate text-sm font-bold text-gray-800 dark:text-gray-100"
                  title={contextMenuState.title}
                  data-context-menu-current-task-title="true"
                >
                  {contextMenuState.title}
                </p>
              </div>
            ) : null}

            {menuKind === 'sidebar' ? (
              <button
                onClick={handleCreateWorkspace}
                className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                data-context-menu-create-workspace="true"
              >
                <Plus size={14} className="flex-shrink-0 text-sky-500" />
                <span>新增工作區</span>
              </button>
            ) : menuKind === 'workspace' ? (
              <>
                <button
                  onClick={handleCreateWorkspace}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                  data-context-menu-create-workspace="true"
                >
                  <Plus size={14} className="flex-shrink-0 text-sky-500" />
                  <span>新增工作區</span>
                </button>
                <button
                  onClick={handleRenameWorkspace}
                  disabled={isHttpBackend && !getWorkspace(contextMenuState.workspaceId)?.sessionCapabilities?.includes('manage_workspace_settings')}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <Pencil size={14} className="flex-shrink-0 text-indigo-500" />
                  <span>重新命名工作區</span>
                </button>
                <button
                  onClick={handleAddBoardToWorkspace}
                  disabled={!canCreateBoardInWorkspace(contextMenuState.workspaceId)}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <Plus size={14} className="flex-shrink-0 text-sky-500" />
                  <span>新增看板</span>
                </button>
                <div className="my-1 border-t border-gray-100 dark:border-gray-700" />
                <button
                  onClick={() => void handleDeleteWorkspace()}
                  disabled={isDeletingWorkspace || !canDeleteWorkspaceInWorkspace(contextMenuState.workspaceId)}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <Trash2 size={14} className="flex-shrink-0 text-red-500" />
                  <span>{isDeletingWorkspace ? <span className="projet-wait">刪除中...</span> : '刪除工作區'}</span>
                </button>
              </>
            ) : menuKind === 'board' ? (
              <>
                <button
                  onClick={handleOpenBoard}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <LayoutDashboard size={14} className="flex-shrink-0 text-indigo-500" />
                  <span>開啟看板</span>
                </button>
                <button
                  onClick={handleRenameBoard}
                  disabled={isHttpBackend && !canEditBoardSettingsInWorkspace(contextMenuState.workspaceId, contextMenuState.boardId)}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <Pencil size={14} className="flex-shrink-0 text-indigo-500" />
                  <span>重新命名看板</span>
                </button>
                <button
                  onClick={handleAddSiblingBoard}
                  disabled={!canCreateBoardInWorkspace(contextMenuState.workspaceId)}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <Plus size={14} className="flex-shrink-0 text-sky-500" />
                  <span>新增看板</span>
                </button>
                <div className="my-1 border-t border-gray-100 dark:border-gray-700" />
                <button
                  onClick={handleOpenTransferBoard}
                  disabled={!canMoveBoardFromWorkspace(contextMenuState.workspaceId, contextMenuState.boardId) || workspaces.length < 2}
                  title={workspaces.length < 2 ? '需要至少兩個工作區才能移動看板' : undefined}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-gray-700 transition-colors hover:bg-indigo-50 disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <ArrowRightLeft size={14} className="flex-shrink-0 text-indigo-500" />
                  <span>移動到工作區</span>
                </button>
                <button
                  onClick={() => void handleDeleteBoard()}
                  disabled={!canEditBoardSettingsInWorkspace(contextMenuState.workspaceId, contextMenuState.boardId)}
                  className="flex min-h-9 w-full items-center gap-2.5 px-3 py-1.5 text-left text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <Trash2 size={14} className="flex-shrink-0 text-red-500" />
                  <span>刪除看板</span>
                </button>
              </>
            ) : (
              <TaskActionMenu
                actionIds={resolvedTaskMenuActionIds}
                actionLabelOverrides={{ 'task.toggle-complete': currentNode?.status === 'completed' ? '取消完成' : '標示完成' }}
                enabled={taskActionEnabled}
                onAction={handleTaskAction}
                combineCreateActions
                combineDependencyActions
                assignmentOpen={isAssigneeMenuOpen}
                onToggleAssignment={() => setIsAssigneeMenuOpen(current => !current)}
                onAssignmentOpenChange={setIsAssigneeMenuOpen}
                assignmentContent={currentNode ? (
                  <TaskAssignmentPicker
                    node={currentNode}
                    options={assigneeOptions}
                    membersLoading={membersLoading}
                    disabled={!canAssignTask}
                    inline
                    menuSurface
                    onChange={(primaryIds, collaboratorIds) => updateNode(currentNode.id, {
                      assigneeIds: primaryIds,
                      collaboratorIds,
                      updatedAt: Date.now(),
                    })}
                  />
                ) : null}
                inlineActionId={isReservationEditorOpen ? 'task.edit-meeting-reservation' : null}
                inlineActionContent={meetingReservationEditor}
              />
            )}
          </div>
        </>
      )}

      {detailsNodeId && (
        <TaskDetailsModal
          key={detailsNodeId}
          nodeId={detailsNodeId}
          trackingReferenceId={detailsTrackingReferenceId || undefined}
          canGoBack={detailsNavigation.canGoBack}
          canGoForward={detailsNavigation.canGoForward}
          onBack={() => {
            const returnFocusPlacementId = detailsNavigation.current?.returnFocusPlacementId;
            const previous = detailsNavigation.back();
            if (previous) {
              setSelectedTaskId(previous.taskId);
              if (returnFocusPlacementId) {
                window.requestAnimationFrame(() => {
                  const focusTarget = Array.from(document.querySelectorAll<HTMLElement>('[data-task-placement-id]'))
                    .find(element => element.getAttribute('data-task-placement-id') === returnFocusPlacementId);
                  focusTarget?.focus();
                });
              }
            }
          }}
          onForward={() => {
            const next = detailsNavigation.forward();
            if (next) setSelectedTaskId(next.taskId);
          }}
          onNavigateToTask={(taskId, targetTrackingReferenceId, placementId) => {
            const state = useWbsStore.getState();
            const targetNode = state.nodes[taskId];
            const targetReference = targetTrackingReferenceId
              ? state.trackingReferences.find(reference => reference.id === targetTrackingReferenceId && !reference.removedAt)
              : null;
            if (!targetNode || targetNode.isArchived || (targetTrackingReferenceId && !targetReference)) {
              toast.warning('此子任務已不存在或已封存。');
              return;
            }
            detailsNavigation.push({
              taskId,
              trackingReferenceId: targetReference?.id,
              returnFocusPlacementId: placementId,
            });
            setSelectedTaskId(taskId);
          }}
          onCreateChild={async (parentId) => {
            const state = useWbsStore.getState();
            const parentNode = state.nodes[parentId];
            if (!parentNode) return;
            const childrenIds = state.parentNodesIndex[parentId] || [];
            const newNode = createBlankTaskNode({
              id: `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
              workspaceId: parentNode.workspaceId,
              boardId: parentNode.boardId,
              parentId,
              nodeType: 'task',
              order: childrenIds.length,
            });
            if (isTaskWorkbenchUnplacedTask(parentNode)) {
              reopenCompletedTaskForInsert(parentNode);
              addNode(newNode);
            } else if (!await createOrderedBoardTask(newNode, undefined, true)) return;
            useBoardStore.getState().setPendingTitleEditNodeId(newNode.id);
            detailsNavigation.push({
              taskId: newNode.id,
              returnFocusPlacementId: primaryPlacementId(parentId),
            });
            setSelectedTaskId(newNode.id);
          }}
          onClose={() => {
            detailsNavigation.clear();
            clearTaskSelection();
            window.requestAnimationFrame(() => restoreTaskDetailsReturnFocus());
          }}
        />
      )}
      {transferBoardTarget && (
        <BoardWorkspaceTransferDialog
          sourceWorkspaceId={transferBoardTarget.workspaceId}
          boardId={transferBoardTarget.boardId}
          boardTitle={transferBoardTarget.title}
          workspaces={workspaces}
          onClose={() => setTransferBoardTarget(null)}
          onMove={moveBoardToWorkspace}
        />
      )}
    </>
  );
};

const TRANSFER_REASON_LABELS = {
  source_and_target_are_same: '來源與目標工作區相同',
  source_project_manager_required: '需要來源專案管理權限',
  target_workspace_admin_required: '需要目標工作區 owner/admin 權限',
  project_transfer_locked: '此專案已鎖定禁止搬移',
};

const BoardWorkspaceTransferDialog = ({
  sourceWorkspaceId,
  boardId,
  boardTitle,
  workspaces,
  onClose,
  onMove,
}) => {
  const targetOptions = workspaces.filter(workspace => workspace.id !== sourceWorkspaceId);
  const [targetWorkspaceId, setTargetWorkspaceId] = useState(targetOptions[0]?.id || '');
  const [preview, setPreview] = useState(null);
  const [confirmTitle, setConfirmTitle] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [error, setError] = useState('');
  const selectedTarget = workspaces.find(workspace => workspace.id === targetWorkspaceId);
  const sourceWorkspace = workspaces.find(workspace => workspace.id === sourceWorkspaceId);
  const counts = preview?.counts || {};
  const canSubmit = Boolean(preview && !preview.blocked && confirmTitle.trim() === boardTitle && !isMoving);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape' || event.isComposing || isMoving) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isMoving, onClose]);

  useEffect(() => {
    if (!targetWorkspaceId) return;
    let cancelled = false;
    setIsPreviewLoading(true);
    setError('');
    setPreview(null);

    boardService.previewWorkspaceTransfer(sourceWorkspaceId, boardId, targetWorkspaceId)
      .then(result => {
        if (!cancelled) setPreview(result);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : '無法取得搬移預覽');
      })
      .finally(() => {
        if (!cancelled) setIsPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sourceWorkspaceId, boardId, targetWorkspaceId]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsMoving(true);
    setError('');
    try {
      await onMove(sourceWorkspaceId, boardId, targetWorkspaceId, confirmTitle.trim());
      toast.success('專案已移動到目標工作區');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '專案搬移失敗');
    } finally {
      setIsMoving(false);
    }
  };

  return (
    <div data-board-transfer-dialog="true" className="viewport-layer fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/45 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <ArrowRightLeft size={17} className="text-indigo-500" />
              移動到工作區
            </div>
            <p className="mt-1 truncate text-sm text-slate-500" title={boardTitle}>{boardTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X size={17} />
          </button>
        </div>

        <div className="grid gap-4 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-400">來源工作區</label>
              <div className="min-h-10 border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {sourceWorkspace?.title || sourceWorkspaceId}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-400">目標工作區</label>
              <select
                value={targetWorkspaceId}
                onChange={(event) => {
                  setTargetWorkspaceId(event.target.value);
                  setConfirmTitle('');
                }}
                className="h-10 w-full border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {targetOptions.map(workspace => (
                  <option key={workspace.id} value={workspace.id}>{workspace.title}</option>
                ))}
              </select>
            </div>
          </div>

          {isPreviewLoading ? (
            <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              正在檢查搬移風險...
            </div>
          ) : null}

          {preview ? (
            <div className="grid gap-3 border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <TransferCount label="任務" value={counts.tasks} />
                <TransferCount label="依賴" value={counts.dependencies} />
                <TransferCount label="標籤" value={counts.tagsToMap ?? counts.remappedTags} />
                <TransferCount label="文件" value={counts.documents} />
                <TransferCount label="紀錄" value={counts.records} />
                <TransferCount label="RAG 重建" value={counts.ragDocumentsToResync ?? counts.ragJobsCreated} />
              </div>
              <div className="grid gap-2 text-sm text-slate-600 dark:text-slate-300">
                <div>保留成員：{counts.preservedMembers ?? 0}</div>
                <div>移除非目標工作區成員：{counts.removedMembers ?? 0}</div>
                <div>撤銷待處理邀請：{counts.pendingInvitesToRevoke ?? counts.revokedInvites ?? 0}</div>
              </div>
              {preview.blocked ? (
                <div className="flex gap-2 border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
                  <div>
                    {(preview.reasons || []).map(reason => (
                      <div key={reason}>{TRANSFER_REASON_LABELS[reason] || reason}</div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-400">輸入專案名稱確認</label>
            <input
              value={confirmTitle}
              onChange={(event) => setConfirmTitle(event.target.value)}
              placeholder={boardTitle}
              className="h-10 w-full border border-slate-300 px-3 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              disabled={!preview || preview.blocked || isMoving}
            />
          </div>

          {error ? (
            <div className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            className="h-10 border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
            className="h-10 bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isMoving ? <span className="projet-wait">搬移中...</span> : `移動到 ${selectedTarget?.title || '工作區'}`}
          </button>
        </div>
      </div>
    </div>
  );
};

const TransferCount = ({ label, value }) => (
  <div className="border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
    <div className="text-xs text-slate-400">{label}</div>
    <div className="mt-1 text-base font-bold text-slate-800 dark:text-slate-100">{value ?? 0}</div>
  </div>
);
