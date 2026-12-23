import {
  WORKSPACE_ROLE_CAPABILITIES,
  createDefaultBoardRolePermissionMatrix,
  normalizeBoardRolePermissionMatrix,
  type ActivityEvent,
  type ActivityEventListQuery,
  type AuditLogEntry,
  type BoardInviteAcceptInput,
  type Board,
  type BoardWorkspaceTransferPreview,
  type BoardInviteCreateInput,
  type BoardMember,
  type BoardRolePermissionMatrix,
  type CurrentBoardAccess,
  type Dependency,
  type EditableKnowledgeRecord,
  type KnowledgeRecordInput,
  type TaskNode,
  type TaskNoteCompareAndSetResult,
  type TaskNotePersistenceSnapshot,
  type TaskTag,
  type Workspace,
  type WorkspaceMember,
} from '../types';
import { MeetingDraftCheckpointError } from './meetingDraftRecoveryService';
import {
  boardService as firestoreBoardService,
  dependencyService as firestoreDependencyService,
  memberService as firestoreMemberService,
  nodeService as firestoreNodeService,
  tagService as firestoreTagService,
  recordService as firestoreRecordService,
  workspaceService as firestoreWorkspaceService,
} from './firestoreService';
import {
  supabaseBoardService,
  supabaseBoardInviteService,
  supabaseDependencyService,
  supabaseEventLogService,
  supabaseMemberService,
  supabaseNodeService,
  supabaseRecordService,
  supabaseTagService,
  supabaseWorkspaceService,
  supabaseBackupService,
} from './supabase/projedService';
import {
  localTestBoardService,
  localTestBoardInviteService,
  localTestDependencyService,
  localTestMemberService,
  localTestNodeService,
  localTestRecordService,
  localTestEventLogService,
  localTestTagService,
  localTestWorkspaceService,
} from './localTestService';
import { localTestBackupService } from './backup/localTestBackupService';
import { BackupError, type BackupBackendAdapter } from '../features/backup/types';
import { createLocalTaskTrackingReferenceService } from '../features/taskTracking/localService';
import type { TrackingReferenceService } from '../features/taskTracking/types';
import { TaskTrackingError } from '../features/taskTracking/errors';
import { supabaseTaskTrackingReferenceService } from './supabase/taskTrackingReferenceService';
import {
  httpCollaborationService,
  httpDomainReadService,
  httpDomainWriteService,
  httpRecordActivityService,
  httpTaskTrackingService,
  httpBackupService,
} from './httpApi/backend';
import {
  isHttpBackend,
  isLocalTestBackend,
  isSupabaseBackend,
} from './backendMode';
import type { BoardTaskOrderCommand, BoardTaskOrderResult } from '../features/taskCreation/boardTaskOrder';

export {
  dataBackend,
  isHttpBackend,
  isLocalTestBackend,
  isSupabaseBackend,
  type DataBackend,
} from './backendMode';

const rejectHttpUnsupported = <T>(operation: string): Promise<T> =>
  Promise.reject(new Error(`HTTP backend does not support ${operation}.`));

const unsupportedTaskTrackingReferenceService: TrackingReferenceService = {
  getCapability: async () => ({ supported: false, reason: 'backend_unsupported' }),
  listByWorkspace: async () => [],
  listStagedByWorkspace: async () => [],
  create: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本。'); },
  move: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本。'); },
  stage: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本暫存。'); },
  placeStaged: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本暫存。'); },
  remove: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本。'); },
  restore: async () => { throw new TaskTrackingError('BACKEND_UNSUPPORTED', 'Firebase 不支援追蹤副本。'); },
};

/** Provider capability boundary for tracking references. Firebase deliberately has no client fallback. */
export const getTaskTrackingReferenceService = (getTasks: () => readonly TaskNode[] = () => []) => (
  isLocalTestBackend
    ? createLocalTaskTrackingReferenceService(getTasks)
    : isHttpBackend
      ? httpTaskTrackingService
    : isSupabaseBackend
      ? supabaseTaskTrackingReferenceService
      : unsupportedTaskTrackingReferenceService
);

const unsupportedBackupBackend: BackupBackendAdapter = {
  readBoardSource: async () => {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前資料後端只能檢查備份檔，不能建立或執行 V2 備份。');
  },
  planImport: async () => {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前資料後端尚未提供交易式匯入。');
  },
  executeImport: async () => {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前資料後端尚未提供交易式匯入。');
  },
  readBoardFingerprint: async () => {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前資料後端尚未提供備份 fingerprint。');
  },
};

export const backupBackendService: BackupBackendAdapter = isLocalTestBackend
  ? localTestBackupService
  : isHttpBackend
    ? httpBackupService
  : isSupabaseBackend
    ? supabaseBackupService
    : unsupportedBackupBackend;

const BOARD_ROLE_PERMISSIONS_KEY = 'projed.boardRolePermissions';

const getRolePermissionKey = (workspaceId: string, boardId: string) => `${workspaceId}:${boardId}`;

const readFallbackRolePermissions = (
  workspaceId: string,
  boardId: string
): BoardRolePermissionMatrix => {
  try {
    const stored = localStorage.getItem(BOARD_ROLE_PERMISSIONS_KEY);
    const allPermissions = stored ? JSON.parse(stored) as Record<string, Partial<BoardRolePermissionMatrix>> : {};
    return normalizeBoardRolePermissionMatrix(allPermissions[getRolePermissionKey(workspaceId, boardId)]);
  } catch {
    return createDefaultBoardRolePermissionMatrix();
  }
};

const writeFallbackRolePermissions = (
  workspaceId: string,
  boardId: string,
  permissions: BoardRolePermissionMatrix
): void => {
  try {
    const stored = localStorage.getItem(BOARD_ROLE_PERMISSIONS_KEY);
    const allPermissions = stored ? JSON.parse(stored) as Record<string, BoardRolePermissionMatrix> : {};
    localStorage.setItem(BOARD_ROLE_PERMISSIONS_KEY, JSON.stringify({
      ...allPermissions,
      [getRolePermissionKey(workspaceId, boardId)]: normalizeBoardRolePermissionMatrix(permissions),
    }));
  } catch {
    // Fallback persistence should not block the UI.
  }
};

const logAuditBestEffort = async (entry: Omit<AuditLogEntry, 'id' | 'actorId' | 'createdAt'>) => {
  if (!isSupabaseBackend && !isHttpBackend) return;
  try {
    await (isHttpBackend ? httpRecordActivityService.logAudit(entry) : supabaseEventLogService.logAudit(entry));
  } catch (error) {
    console.warn('[auditLog] Failed to write collaboration audit event:', error);
  }
};

export const workspaceService = {
  create: (userId: string, title?: string): Promise<Workspace> =>
    isHttpBackend
      ? httpCollaborationService.createWorkspace(title)
      : isLocalTestBackend
      ? localTestWorkspaceService.create(title)
      : isSupabaseBackend
      ? supabaseWorkspaceService.create(title)
      : firestoreWorkspaceService.create(userId, title),

  restore: (workspace: Workspace): Promise<void> =>
    isHttpBackend
      ? rejectHttpUnsupported('workspace restore')
      : isLocalTestBackend
      ? localTestWorkspaceService.restore(workspace)
      : isSupabaseBackend
      ? supabaseWorkspaceService.restore(workspace)
      : firestoreWorkspaceService.restore(workspace),

  update: (workspaceId: string, updates: Partial<Workspace>): Promise<void> =>
    isHttpBackend
      ? httpCollaborationService.updateWorkspace(workspaceId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestWorkspaceService.update(workspaceId, updates)
      : isSupabaseBackend
      ? supabaseWorkspaceService.update(workspaceId, updates)
      : firestoreWorkspaceService.update(workspaceId, updates),

  delete: async (workspaceId: string): Promise<void> => {
    await logAuditBestEffort({
      workspaceId,
      action: 'workspace_deleted',
      entityTable: 'tenants',
      entityId: workspaceId,
      beforeData: { workspaceId },
      afterData: null,
    });

    return isHttpBackend
      ? httpCollaborationService.deleteWorkspace(workspaceId)
      : isLocalTestBackend
      ? localTestWorkspaceService.delete(workspaceId)
      : isSupabaseBackend
      ? supabaseWorkspaceService.delete(workspaceId)
      : firestoreWorkspaceService.delete(workspaceId);
  },

};

export const boardService = {
  create: (workspaceId: string, title?: string): Promise<Board> =>
    isHttpBackend
      ? httpCollaborationService.createBoard(workspaceId, title)
      : isLocalTestBackend
      ? localTestBoardService.create(workspaceId, title)
      : isSupabaseBackend
      ? supabaseBoardService.create(workspaceId, title)
      : firestoreBoardService.create(workspaceId, title),

  restore: (workspaceId: string, board: Board): Promise<void> =>
    isHttpBackend
      ? rejectHttpUnsupported('board restore')
      : isLocalTestBackend
      ? localTestBoardService.restore(workspaceId, board)
      : isSupabaseBackend
      ? supabaseBoardService.restore(workspaceId, board)
      : firestoreBoardService.restore(workspaceId, board),

  update: (workspaceId: string, boardId: string, updates: Partial<Board>): Promise<void> =>
    isHttpBackend
      ? httpCollaborationService.updateBoard(workspaceId, boardId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestBoardService.update(workspaceId, boardId, updates)
      : isSupabaseBackend
      ? supabaseBoardService.update(workspaceId, boardId, updates)
      : firestoreBoardService.update(workspaceId, boardId, updates),

  delete: async (workspaceId: string, boardId: string): Promise<void> => {
    await logAuditBestEffort({
      workspaceId,
      boardId,
      action: 'board_deleted',
      entityTable: 'projects',
      entityId: boardId,
      beforeData: { boardId },
      afterData: null,
    });

    return isHttpBackend
      ? httpCollaborationService.deleteBoard(workspaceId, boardId)
      : isLocalTestBackend
      ? localTestBoardService.delete(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseBoardService.delete(workspaceId, boardId)
      : firestoreBoardService.delete(workspaceId, boardId);
  },

  previewWorkspaceTransfer: (
    workspaceId: string,
    boardId: string,
    targetWorkspaceId: string
  ): Promise<BoardWorkspaceTransferPreview> => {
    if (isHttpBackend) {
      return httpCollaborationService.previewBoardTransfer(workspaceId, boardId, targetWorkspaceId);
    }
    if (isLocalTestBackend) {
      return localTestBoardService.previewWorkspaceTransfer(workspaceId, boardId, targetWorkspaceId);
    }
    if (isSupabaseBackend) {
      return supabaseBoardService.previewWorkspaceTransfer(workspaceId, boardId, targetWorkspaceId);
    }
    return Promise.reject(new Error('Board transfer between workspaces requires the Supabase backend.'));
  },

  moveToWorkspace: (
    workspaceId: string,
    boardId: string,
    targetWorkspaceId: string,
    expectedBoardTitle: string
  ): Promise<BoardWorkspaceTransferPreview> => {
    if (isHttpBackend) {
      return httpCollaborationService.moveBoardToWorkspace(
        workspaceId, boardId, targetWorkspaceId, expectedBoardTitle,
      );
    }
    if (isLocalTestBackend) {
      return localTestBoardService.moveToWorkspace(workspaceId, boardId, targetWorkspaceId, expectedBoardTitle);
    }
    if (isSupabaseBackend) {
      return supabaseBoardService.moveToWorkspace(workspaceId, boardId, targetWorkspaceId, expectedBoardTitle);
    }
    return Promise.reject(new Error('Board transfer between workspaces requires the Supabase backend.'));
  },
};

export const memberService = {
  listWorkspaceMembers: (workspaceId: string): Promise<WorkspaceMember[]> =>
    isHttpBackend
      ? httpDomainReadService.listWorkspaceMembers(workspaceId)
      : isLocalTestBackend
      ? localTestMemberService.listWorkspaceMembers(workspaceId)
      : isSupabaseBackend
      ? supabaseMemberService.listWorkspaceMembers(workspaceId)
      : firestoreMemberService.listWorkspaceMembers(workspaceId),

  listBoardMembers: (workspaceId: string, boardId: string): Promise<BoardMember[]> =>
    isHttpBackend
      ? httpDomainReadService.listBoardMembers(workspaceId, boardId)
      : isLocalTestBackend
      ? localTestMemberService.listBoardMembers(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseMemberService.listBoardMembers(workspaceId, boardId)
      : firestoreMemberService.listBoardMembers(workspaceId, boardId),

  getBoardRolePermissions: async (workspaceId: string, boardId: string): Promise<BoardRolePermissionMatrix> =>
    isHttpBackend
      ? httpDomainReadService.getBoardRolePermissions(workspaceId, boardId)
      : isLocalTestBackend
      ? localTestMemberService.getBoardRolePermissions(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseMemberService.getBoardRolePermissions(workspaceId, boardId)
      : readFallbackRolePermissions(workspaceId, boardId),

  updateBoardRolePermissions: async (
    workspaceId: string,
    boardId: string,
    permissions: BoardRolePermissionMatrix
  ): Promise<void> =>
    isHttpBackend
      ? httpCollaborationService.updateRolePermissions(workspaceId, boardId, permissions).then(() => undefined)
      : isLocalTestBackend
      ? localTestMemberService.updateBoardRolePermissions(workspaceId, boardId, permissions)
      : isSupabaseBackend
      ? supabaseMemberService.updateBoardRolePermissions(workspaceId, boardId, permissions)
      : writeFallbackRolePermissions(workspaceId, boardId, permissions),

  getCurrentBoardAccess: async (
    workspaceId: string,
    boardId: string,
    userId: string
  ): Promise<CurrentBoardAccess> => {
    if (isHttpBackend) return httpDomainReadService.getCurrentBoardAccess(workspaceId, boardId);
    if (isSupabaseBackend) {
      return supabaseMemberService.getCurrentBoardAccess(workspaceId, boardId, userId);
    }

    const [workspaceMembers, boardMembers, rolePermissions] = await Promise.all([
      memberService.listWorkspaceMembers(workspaceId),
      memberService.listBoardMembers(workspaceId, boardId),
      memberService.getBoardRolePermissions(workspaceId, boardId),
    ]);
    const workspaceRole = workspaceMembers.find(member => member.userId === userId && member.status === 'active')?.role;
    const boardRole = boardMembers.find(member => member.userId === userId)?.role;
    const capabilities = new Set<CurrentBoardAccess['capabilities'][number]>();
    if (workspaceRole) {
      WORKSPACE_ROLE_CAPABILITIES[workspaceRole].forEach(capability => capabilities.add(capability));
      if (workspaceRole === 'owner' || workspaceRole === 'admin') {
        rolePermissions[workspaceRole].forEach(capability => capabilities.add(capability));
      }
    }
    if (boardRole) {
      rolePermissions[boardRole].forEach(capability => capabilities.add(capability));
    }
    return {
      workspaceId,
      boardId,
      workspaceRole,
      boardRole,
      capabilities: Array.from(capabilities),
    };
  },

  upsertBoardMember: (workspaceId: string, boardId: string, userId: string, role: BoardMember['role']): Promise<void> =>
    isHttpBackend
      ? httpCollaborationService.upsertBoardMember(workspaceId, boardId, userId, role).then(() => undefined)
      : isLocalTestBackend
      ? localTestMemberService.upsertBoardMember(workspaceId, boardId, userId, role)
      : isSupabaseBackend
      ? supabaseMemberService.upsertBoardMember(workspaceId, boardId, userId, role)
      : Promise.resolve(),

  removeBoardMember: (workspaceId: string, boardId: string, userId: string): Promise<boolean | void> =>
    isHttpBackend
      ? httpCollaborationService.removeBoardMember(workspaceId, boardId, userId)
      : isLocalTestBackend
      ? localTestMemberService.removeBoardMember(workspaceId, boardId, userId)
      : isSupabaseBackend
      ? supabaseMemberService.removeBoardMember(workspaceId, boardId, userId)
      : Promise.resolve(),
};

export const boardInviteService = {
  listPending: (workspaceId: string, boardId: string) =>
    isHttpBackend
      ? httpCollaborationService.listPendingInvites(workspaceId, boardId)
      : isLocalTestBackend
      ? localTestBoardInviteService.listPending(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseBoardInviteService.listPending(workspaceId, boardId)
      : Promise.resolve([]),

  create: (workspaceId: string, boardId: string, input: BoardInviteCreateInput) =>
    isHttpBackend
      ? httpCollaborationService.createInvite(workspaceId, boardId, input)
      : isLocalTestBackend
      ? localTestBoardInviteService.create(workspaceId, boardId, input)
      : isSupabaseBackend
      ? supabaseBoardInviteService.create(workspaceId, boardId, input)
      : Promise.reject(new Error('Board email invites are only available with the Supabase backend.')),

  revoke: (workspaceId: string, boardId: string, inviteId: string) =>
    isHttpBackend
      ? httpCollaborationService.revokeInvite(workspaceId, boardId, inviteId)
      : isLocalTestBackend
      ? localTestBoardInviteService.revoke(workspaceId, boardId, inviteId)
      : isSupabaseBackend
      ? supabaseBoardInviteService.revoke(workspaceId, boardId, inviteId)
      : Promise.reject(new Error('Board email invites are only available with the Supabase backend.')),

  accept: (input: BoardInviteAcceptInput) =>
    isHttpBackend
      ? httpCollaborationService.acceptInvite(input)
      : isLocalTestBackend
      ? localTestBoardInviteService.accept(input)
      : isSupabaseBackend
      ? supabaseBoardInviteService.accept(input)
      : Promise.reject(new Error('Board email invites are only available with the Supabase backend.')),
};

export const nodeService = {
  commitBoardOrder: (command: BoardTaskOrderCommand, canEdit: boolean): Promise<BoardTaskOrderResult> =>
    isHttpBackend
      ? httpDomainWriteService.commitBoardOrder(command)
      : isLocalTestBackend
      ? localTestNodeService.commitBoardOrder(command, canEdit)
      : isSupabaseBackend
      ? supabaseNodeService.commitBoardOrder(command)
      : firestoreNodeService.commitBoardOrder(command, canEdit),

  listByProject: (workspaceId: string, boardId: string, signal?: AbortSignal): Promise<TaskNode[]> =>
    isHttpBackend
      ? httpDomainReadService.listTasks(workspaceId, boardId, signal)
      : isLocalTestBackend
      ? localTestNodeService.listByProject(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseNodeService.listByProject(workspaceId, boardId, signal)
      : firestoreNodeService.listByProject(workspaceId, boardId),

  create: (workspaceId: string, boardId: string, node: TaskNode): Promise<void | TaskNode> =>
    isHttpBackend
      ? httpDomainWriteService.createTask(workspaceId, boardId, node)
      : isLocalTestBackend
      ? localTestNodeService.create(workspaceId, boardId, node)
      : isSupabaseBackend
      ? supabaseNodeService.create(workspaceId, boardId, node)
      : firestoreNodeService.create(workspaceId, boardId, node),

  update: (workspaceId: string, boardId: string, nodeId: string, updates: Partial<TaskNode>): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.updateTask(workspaceId, boardId, nodeId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestNodeService.update(workspaceId, boardId, nodeId, updates)
      : isSupabaseBackend
      ? supabaseNodeService.update(workspaceId, boardId, nodeId, updates)
      : firestoreNodeService.update(workspaceId, boardId, nodeId, updates),

  compareAndSetNotes: (
    workspaceId: string,
    boardId: string,
    nodeId: string,
    expected: TaskNotePersistenceSnapshot,
    next: TaskNotePersistenceSnapshot,
  ): Promise<TaskNoteCompareAndSetResult> =>
    isHttpBackend
      ? httpDomainWriteService.compareAndSetNotes(workspaceId,boardId,nodeId,expected,next)
      : isLocalTestBackend
      ? localTestNodeService.compareAndSetNotes(workspaceId, boardId, nodeId, expected, next)
      : isSupabaseBackend
      ? supabaseNodeService.compareAndSetNotes(workspaceId, boardId, nodeId, expected, next)
      : firestoreNodeService.compareAndSetNotes(workspaceId, boardId, nodeId, expected, next),

  delete: (workspaceId: string, boardId: string, nodeId: string): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.deleteTask(workspaceId, boardId, nodeId)
      : isLocalTestBackend
      ? localTestNodeService.delete(workspaceId, boardId, nodeId)
      : isSupabaseBackend
      ? supabaseNodeService.delete(workspaceId, boardId, nodeId)
      : firestoreNodeService.delete(workspaceId, boardId, nodeId),

  batchUpdate: (
    workspaceId: string,
    boardId: string,
    updates: { id: string; data: Partial<TaskNode> }[]
  ): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.batchUpdateTasks(workspaceId, boardId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestNodeService.batchUpdate(workspaceId, boardId, updates)
      : isSupabaseBackend
      ? supabaseNodeService.batchUpdate(workspaceId, boardId, updates)
      : firestoreNodeService.batchUpdate(workspaceId, boardId, updates),

  /** Delete all nodes in a project, then create all provided nodes. For import/overwrite flows. */
  replaceAllByProject: async (workspaceId: string, boardId: string, nodes: TaskNode[]): Promise<void> => {
    if (isHttpBackend) return rejectHttpUnsupported('transactional task replacement');
    if (isLocalTestBackend) {
      await localTestNodeService.replaceAllByProject(workspaceId, boardId, nodes);
      return;
    }

    if (isSupabaseBackend) {
      // Delete existing dependencies first (FK constraint), then nodes
      await supabaseDependencyService.deleteAllByProject(workspaceId, boardId);
      await supabaseNodeService.deleteAllByProject(workspaceId, boardId);
      // Insert new nodes sequentially to respect parent FK ordering
      // Sort nodes topologically (parents first)
      const sortedNodes: TaskNode[] = [];
      const visited = new Set<string>();
      const nodeMap = new Map<string, TaskNode>();
      nodes.forEach(n => nodeMap.set(n.id, n));

      const visit = (nodeId: string) => {
        if (visited.has(nodeId)) return;
        const node = nodeMap.get(nodeId);
        if (!node) return;
        if (node.parentId) {
          visit(node.parentId);
        }
        visited.add(nodeId);
        sortedNodes.push(node);
      };

      nodes.forEach(n => visit(n.id));

      for (const node of sortedNodes) {
        await supabaseNodeService.upsert(workspaceId, boardId, node).catch(console.error);
      }
    } else {
      // Firebase: create each node (Firestore uses set/merge semantics)
      for (const node of nodes) {
        await firestoreNodeService.create(workspaceId, boardId, node).catch(console.error);
      }
    }
  },
};

export const dependencyService = {
  create: (workspaceId: string, boardId: string, dependency: Omit<Dependency, 'id'>): Promise<Dependency> =>
    isHttpBackend
      ? httpDomainWriteService.createDependency(workspaceId, boardId, dependency)
      : isLocalTestBackend
      ? localTestDependencyService.create(workspaceId, boardId, dependency)
      : isSupabaseBackend
      ? supabaseDependencyService.create(workspaceId, boardId, dependency)
      : firestoreDependencyService.create(workspaceId, boardId, dependency),

  set: (workspaceId: string, boardId: string, dependency: Dependency): Promise<Dependency> =>
    isHttpBackend
      ? httpDomainWriteService.setDependency(workspaceId, boardId, dependency)
      : isLocalTestBackend
      ? localTestDependencyService.set(workspaceId, boardId, dependency)
      : isSupabaseBackend
      ? supabaseDependencyService.set(workspaceId, boardId, dependency)
      : firestoreDependencyService.set(workspaceId, boardId, dependency),

  update: (workspaceId: string, boardId: string, dependencyId: string, updates: Partial<Dependency>): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.updateDependency(workspaceId, boardId, dependencyId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestDependencyService.update(workspaceId, boardId, dependencyId, updates)
      : isSupabaseBackend
      ? supabaseDependencyService.update(workspaceId, boardId, dependencyId, updates)
      : firestoreDependencyService.update(workspaceId, boardId, dependencyId, updates),

  delete: (workspaceId: string, boardId: string, dependencyId: string): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.deleteDependency(workspaceId, boardId, dependencyId)
      : isLocalTestBackend
      ? localTestDependencyService.delete(workspaceId, boardId, dependencyId)
      : isSupabaseBackend
      ? supabaseDependencyService.delete(workspaceId, boardId, dependencyId)
      : firestoreDependencyService.delete(workspaceId, boardId, dependencyId),
};

export const tagService = {
  listByWorkspace: (workspaceId: string): Promise<TaskTag[]> =>
    isHttpBackend
      ? httpDomainReadService.listTags(workspaceId)
      : isLocalTestBackend
      ? localTestTagService.listByWorkspace(workspaceId)
      : isSupabaseBackend
      ? supabaseTagService.listByWorkspace(workspaceId)
      : firestoreTagService.listByWorkspace(workspaceId),

  create: (workspaceId: string, tag: TaskTag): Promise<TaskTag> =>
    isHttpBackend
      ? httpDomainWriteService.createTag(workspaceId, tag)
      : isLocalTestBackend
      ? localTestTagService.create(workspaceId, tag)
      : isSupabaseBackend
      ? supabaseTagService.create(workspaceId, tag)
      : firestoreTagService.create(workspaceId, tag),

  update: (workspaceId: string, tagId: string, updates: Partial<TaskTag>): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.updateTag(workspaceId, tagId, updates).then(() => undefined)
      : isLocalTestBackend
      ? localTestTagService.update(workspaceId, tagId, updates)
      : isSupabaseBackend
      ? supabaseTagService.update(workspaceId, tagId, updates)
      : firestoreTagService.update(workspaceId, tagId, updates),

  delete: (workspaceId: string, tagId: string): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.deleteTag(workspaceId, tagId)
      : isLocalTestBackend
      ? localTestTagService.delete(workspaceId, tagId)
      : isSupabaseBackend
      ? supabaseTagService.delete(workspaceId, tagId)
      : firestoreTagService.delete(workspaceId, tagId),

  setNodeTags: (workspaceId: string, boardId: string, nodeId: string, tagIds: string[]): Promise<void> =>
    isHttpBackend
      ? httpDomainWriteService.setTaskTags(workspaceId, boardId, nodeId, tagIds).then(() => undefined)
      : isLocalTestBackend
      ? localTestTagService.setNodeTags(workspaceId, boardId, nodeId, tagIds)
      : isSupabaseBackend
      ? supabaseTagService.setNodeTags(workspaceId, boardId, nodeId, tagIds)
      : firestoreTagService.setNodeTags(workspaceId, boardId, nodeId, tagIds),
};

export const recordService = {
  listByProject: (workspaceId: string, boardId: string): Promise<EditableKnowledgeRecord[]> =>
    (isHttpBackend
      ? httpRecordActivityService.listRecords(workspaceId, boardId)
      : isLocalTestBackend
      ? localTestRecordService.listByProject(workspaceId, boardId)
      : isSupabaseBackend
      ? supabaseRecordService.listByProject(workspaceId, boardId)
      : firestoreRecordService.listByProject(workspaceId, boardId)),

  listByNode: (
    workspaceId: string,
    boardId: string,
    nodeId: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<EditableKnowledgeRecord[]> =>
    (isHttpBackend
      ? httpRecordActivityService.listRecordsByTask(workspaceId, boardId, nodeId, options)
      : isLocalTestBackend
      ? localTestRecordService.listByNode(workspaceId, boardId, nodeId, options)
      : isSupabaseBackend
      ? supabaseRecordService.listByNode(workspaceId, boardId, nodeId, options)
      : firestoreRecordService.listByNode(workspaceId, boardId, nodeId, options)),

  upsert: (workspaceId: string, boardId: string, input: KnowledgeRecordInput): Promise<EditableKnowledgeRecord> =>
    isHttpBackend
      ? httpRecordActivityService.upsertRecord(workspaceId, boardId, input)
      : isLocalTestBackend
      ? localTestRecordService.upsert(workspaceId, boardId, input)
      : isSupabaseBackend
      ? supabaseRecordService.upsert(workspaceId, boardId, input)
      : firestoreRecordService.upsert(workspaceId, boardId, input),

  checkpointDraft: async () => {
    throw new MeetingDraftCheckpointError(
      'transient',
      '會議自動雲端 checkpoint 已停用；內容仍由本機 recovery 保護。',
    );
  },

  delete: (workspaceId: string, boardId: string, recordId: string): Promise<void> =>
    isHttpBackend
      ? httpRecordActivityService.archiveRecord(workspaceId, boardId, recordId)
      : isLocalTestBackend
      ? localTestRecordService.delete(workspaceId, boardId, recordId)
      : isSupabaseBackend
      ? supabaseRecordService.delete(workspaceId, boardId, recordId)
      : firestoreRecordService.delete(workspaceId, boardId, recordId),
};

export const eventLogService = {
  logActivity: (event: Omit<ActivityEvent, 'id' | 'actorId' | 'createdAt'>): Promise<void> =>
    isHttpBackend
      ? httpRecordActivityService.logActivity(event)
      : isLocalTestBackend
      ? localTestEventLogService.logActivity(event)
      : isSupabaseBackend
        ? supabaseEventLogService.logActivity(event)
        : Promise.resolve(),

  listActivity: (query: ActivityEventListQuery): Promise<ActivityEvent[]> =>
    isHttpBackend
      ? httpRecordActivityService.listActivity(query)
      : isLocalTestBackend
      ? localTestEventLogService.listActivity(query)
      : isSupabaseBackend
        ? supabaseEventLogService.listActivity(query)
        : Promise.resolve([]),

  logAudit: (entry: Omit<AuditLogEntry, 'id' | 'actorId' | 'createdAt'>): Promise<void> =>
    isHttpBackend
      ? httpRecordActivityService.logAudit(entry)
      : isSupabaseBackend
        ? supabaseEventLogService.logAudit(entry)
        : Promise.resolve(),
};
