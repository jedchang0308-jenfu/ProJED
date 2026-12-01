import {
  normalizeBoardRolePermissionMatrix,
  type Board,
  type BoardWorkspaceTransferPreview,
  type BoardInvite,
  type BoardInviteAcceptInput,
  type BoardInviteCreateInput,
  type BoardMember,
  type BoardRolePermissionMatrix,
  type Dependency,
  type ActivityEvent,
  type KnowledgeRecord,
  type EditableKnowledgeRecord,
  type KnowledgeRecordInput,
  type MeetingDraftCheckpointInput,
  type MeetingDraftCheckpointResult,
  type TaskNode,
  type TaskNoteCompareAndSetResult,
  type TaskNotePersistenceSnapshot,
  type TaskTag,
  type Workspace,
  type WorkspaceMember,
} from '../types';
import { hashBoardInviteToken } from '../utils/boardInviteToken';
import { getLocalTestProfileOverride } from './localTestProfileService';
import { MeetingDraftCheckpointError } from './meetingDraftRecoveryService';
import { projectBoardTaskOrder, type BoardTaskOrderCommand } from '../features/taskCreation/boardTaskOrder';
import { areTaskNoteSnapshotsEqual, taskNoteSnapshotFromNode } from '../utils/taskNotePersistence';
import { parseScheduleCommand, sameScheduleSnapshot, scheduleSnapshot, type ScheduleCommand } from '../../shared/dependencySchedule';

const WORKSPACES_KEY = 'projed-local-test.workspaces';
const NODES_KEY = 'projed-local-test.nodes';
type ScheduleLocalEnvelope = { format: 'schedule-v1'; nodes: Record<string, TaskNode>; receipts: Record<string, string>; activities: ActivityEvent[] };
const readNodeEnvelope = (): ScheduleLocalEnvelope => {
  const value = readJson<ScheduleLocalEnvelope | Record<string, TaskNode>>(NODES_KEY, {});
  if ('format' in value && value.format === 'schedule-v1') return value as ScheduleLocalEnvelope;
  return { format: 'schedule-v1', nodes: value as Record<string, TaskNode>, receipts: {}, activities: [] };
};
const DEPENDENCIES_KEY = 'projed-local-test.dependencies';
const TAGS_KEY = 'projed-local-test.tags';
const BOARD_MEMBERS_KEY = 'projed-local-test.boardMembers';
const BOARD_INVITES_KEY = 'projed-local-test.boardInvites';
const BOARD_ROLE_PERMISSIONS_KEY = 'projed-local-test.boardRolePermissions';
const KNOWLEDGE_RECORDS_KEY = 'projed-local-test.knowledgeRecords';
const ACTIVITY_EVENTS_KEY = 'projed-local-test.activityEvents';
const LOCAL_TEST_SESSION_KEY = 'projed-local-test.session';
const TASK_NODE_FAULT_KEY = 'projed-local-test.taskNodeFault';
const TASK_NODE_FAULT_PROGRESS_KEY = 'projed-local-test.taskNodeFaultProgress';
const TASK_PERSISTENCE_FAULT_KEY = 'projed-local-test.taskPersistenceFault';
const TASK_PERSISTENCE_READBACK_FAULT_KEY = 'projed-local-test.taskPersistenceReadbackFault';
const TASK_PERSISTENCE_TRACE_KEY = 'projed-local-test.taskPersistenceTrace';

const readJson = <T>(key: string, fallback: T): T => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) as T : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local test mode should never block the UI because persistence failed.
  }
};

const createId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const readWorkspaces = () => readJson<Workspace[]>(WORKSPACES_KEY, []);
const writeWorkspaces = (workspaces: Workspace[]) => writeJson(WORKSPACES_KEY, workspaces);
const sanitizeNodes = (nodes: Record<string, TaskNode>) => {
  let changed = false;
  const sanitized = { ...nodes };

  Object.keys(sanitized).forEach(id => {
    const node = sanitized[id];
    if (!node?.parentId) return;

    const visited = new Set<string>([id]);
    let current: string | null = node.parentId;

    while (current) {
      if (current === 'root' || current === node.boardId) return;
      if (current === id || visited.has(current) || !sanitized[current]) {
        sanitized[id] = {
          ...node,
          isArchived: true,
          updatedAt: Date.now(),
        };
        changed = true;
        return;
      }

      visited.add(current);
      current = sanitized[current]?.parentId || null;
    }
  });

  return changed ? sanitized : nodes;
};
const normalizeKanbanStageReferences = (nodes: Record<string, TaskNode>) => {
  const normalized = { ...nodes };
  let changed = false;
  const scopedNodes = new Map<string, TaskNode[]>();

  Object.values(nodes).forEach(node => {
    const scope = `${node.workspaceId}:${node.boardId}`;
    const current = scopedNodes.get(scope) ?? [];
    current.push(node);
    scopedNodes.set(scope, current);
  });

  scopedNodes.forEach(scopeNodes => {
    const byId = new Map(scopeNodes.map(node => [node.id, node]));
    scopeNodes.forEach(node => {
      if (!node.kanbanStageId || node.nodeType === 'group') return;
      const exactStage = byId.get(node.kanbanStageId);
      if (exactStage) return;

      const legacyStageId = node.kanbanStageId.startsWith('list_')
        ? node.kanbanStageId
        : `list_${node.kanbanStageId}`;
      if (byId.has(legacyStageId)) {
        normalized[node.id] = {
          ...node,
          kanbanStageId: legacyStageId,
          updatedAt: Date.now(),
        };
        changed = true;
        return;
      }

      const visited = new Set<string>();
      let parentId = node.parentId;
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = byId.get(parentId);
        if (!parent) break;
        if (parent.nodeType === 'group' && !parent.parentId) {
          normalized[node.id] = {
            ...node,
            kanbanStageId: parent.id,
            updatedAt: Date.now(),
          };
          changed = true;
          break;
        }
        parentId = parent.parentId;
      }
    });
  });

  return changed ? normalized : nodes;
};
const readNodes = () => {
  const nodes = readNodeEnvelope().nodes;
  const sanitized = sanitizeNodes(nodes);
  const normalized = normalizeKanbanStageReferences(sanitized);
  if (normalized !== nodes) writeNodes(normalized);
  return normalized;
};
const writeNodes = (nodes: Record<string, TaskNode>) => {
  const stored = readJson<ScheduleLocalEnvelope | Record<string, TaskNode>>(NODES_KEY, {});
  writeJson(NODES_KEY, 'format' in stored && stored.format === 'schedule-v1' ? { ...stored, nodes } : nodes);
};
const readDependencies = () => readJson<Dependency[]>(DEPENDENCIES_KEY, []);
const writeDependencies = (dependencies: Dependency[]) => writeJson(DEPENDENCIES_KEY, dependencies);
const readTags = () => readJson<TaskTag[]>(TAGS_KEY, []);
const writeTags = (tags: TaskTag[]) => writeJson(TAGS_KEY, tags);
type LocalBoardMemberRecord = Pick<BoardMember, 'userId' | 'role' | 'createdAt' | 'updatedAt'>;
type LocalBoardInviteRecord = BoardInvite & { tokenHash?: string };
const readBoardMembers = () => readJson<Record<string, LocalBoardMemberRecord[]>>(BOARD_MEMBERS_KEY, {});
const writeBoardMembers = (members: Record<string, LocalBoardMemberRecord[]>) => writeJson(BOARD_MEMBERS_KEY, members);
const readBoardInvites = () => readJson<Record<string, LocalBoardInviteRecord[]>>(BOARD_INVITES_KEY, {});
const writeBoardInvites = (invites: Record<string, LocalBoardInviteRecord[]>) => writeJson(BOARD_INVITES_KEY, invites);
const readBoardRolePermissions = () => readJson<Record<string, Partial<BoardRolePermissionMatrix>>>(BOARD_ROLE_PERMISSIONS_KEY, {});
const writeBoardRolePermissions = (permissions: Record<string, Partial<BoardRolePermissionMatrix>>) => writeJson(BOARD_ROLE_PERMISSIONS_KEY, permissions);
const readKnowledgeRecords = () => {
  const records = readJson<KnowledgeRecord[]>(KNOWLEDGE_RECORDS_KEY, []);
  const supportedRecords = records.filter(record => record.type === 'meeting' || record.type === 'work_log');
  if (supportedRecords.length !== records.length) writeJson(KNOWLEDGE_RECORDS_KEY, supportedRecords);
  return supportedRecords;
};
const writeKnowledgeRecords = (records: KnowledgeRecord[]) => writeJson(KNOWLEDGE_RECORDS_KEY, records);
const readActivityEvents = () => {
  const events = [...readJson<ActivityEvent[]>(ACTIVITY_EVENTS_KEY, []), ...readNodeEnvelope().activities];
  return [...new Map(events.map(event => [event.id, event])).values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
};
const writeActivityEvents = (events: ActivityEvent[]) => writeJson(ACTIVITY_EVENTS_KEY, events);
const getBoardMemberKey = (workspaceId: string, boardId: string) => `${workspaceId}:${boardId}`;
const readCurrentLocalUserId = () =>
  readJson<{ uid?: string } | null>(LOCAL_TEST_SESSION_KEY, null)?.uid || 'local-test-user';

/** Browser QA only: inject one node persistence rejection in local-test mode. */
const consumeTaskNodeFault = (fault: string): boolean => {
  if (typeof localStorage === 'undefined') return false;
  const configured = localStorage.getItem(TASK_NODE_FAULT_KEY);
  if (configured !== fault) return false;
  localStorage.removeItem(TASK_NODE_FAULT_KEY);
  return true;
};
const consumeSecondTaskNodeCreateFault = (): boolean => {
  if (typeof localStorage === 'undefined') return false;
  if (localStorage.getItem(TASK_NODE_FAULT_KEY) !== 'create-second-once') return false;
  const progress = Number(localStorage.getItem(TASK_NODE_FAULT_PROGRESS_KEY) || '0');
  if (progress < 1) {
    localStorage.setItem(TASK_NODE_FAULT_PROGRESS_KEY, '1');
    return false;
  }
  localStorage.removeItem(TASK_NODE_FAULT_KEY);
  localStorage.removeItem(TASK_NODE_FAULT_PROGRESS_KEY);
  return true;
};
const consumeTaskPersistenceFault = (
  fault: 'reject-once' | 'timeout-no-commit-once' | 'timeout-commit-once' | 'delay-response-once',
): boolean => {
  if (typeof localStorage === 'undefined') return false;
  const configured = localStorage.getItem(TASK_PERSISTENCE_FAULT_KEY);
  if (configured !== fault) return false;
  localStorage.removeItem(TASK_PERSISTENCE_FAULT_KEY);
  return true;
};
const consumeTaskPersistenceReadbackFault = (fault: 'unavailable-once'): boolean => {
  if (typeof localStorage === 'undefined') return false;
  const configured = localStorage.getItem(TASK_PERSISTENCE_READBACK_FAULT_KEY);
  if (configured !== fault) return false;
  localStorage.removeItem(TASK_PERSISTENCE_READBACK_FAULT_KEY);
  return true;
};
const recordTaskPersistenceAttempt = (nodeId: string, updates: Partial<TaskNode>) => {
  const attempts = readJson<Array<{ nodeId: string; keys: string[]; at: number }>>(
    TASK_PERSISTENCE_TRACE_KEY,
    [],
  );
  attempts.push({ nodeId, keys: Object.keys(updates).sort(), at: Date.now() });
  writeJson(TASK_PERSISTENCE_TRACE_KEY, attempts.slice(-20));
};
const canManageBoard = (workspaceId: string, boardId: string, userId = readCurrentLocalUserId()) => {
  const records = readBoardMembers()[getBoardMemberKey(workspaceId, boardId)] || defaultBoardMemberRecords;
  const role = records.find(member => member.userId === userId)?.role;
  return role === 'owner' || role === 'admin' || role === 'project_manager';
};
const requireCanManageBoard = (workspaceId: string, boardId: string) => {
  if (!canManageBoard(workspaceId, boardId)) {
    throw new Error('需要看板管理權限。');
  }
};
const canConfigureRolePermissions = (workspaceId: string, boardId: string, userId = readCurrentLocalUserId()) => {
  const records = readBoardMembers()[getBoardMemberKey(workspaceId, boardId)] || defaultBoardMemberRecords;
  const role = records.find(member => member.userId === userId)?.role;
  return role === 'owner' || role === 'admin';
};
const requireCanConfigureRolePermissions = (workspaceId: string, boardId: string) => {
  if (!canConfigureRolePermissions(workspaceId, boardId)) {
    throw new Error('需要擁有者或管理員權限。');
  }
};

const localTestProfiles = {
  'local-test-user': {
    id: 'local-test-user',
    email: 'test@projed.local',
    displayName: 'ProJED 測試使用者',
  },
  'local-test-admin': {
    id: 'local-test-admin',
    email: 'admin@projed.local',
    displayName: '本機測試管理員',
  },
  'local-test-pm': {
    id: 'local-test-pm',
    email: 'pm@projed.local',
    displayName: '本機測試專案管理者',
  },
  'local-test-member': {
    id: 'local-test-member',
    email: 'member@projed.local',
    displayName: '本機測試成員',
  },
  'local-test-viewer': {
    id: 'local-test-viewer',
    email: 'viewer@projed.local',
    displayName: '本機測試檢視者',
  },
  'local-test-analyst': {
    id: 'local-test-analyst',
    email: 'analyst@projed.local',
    displayName: '本機測試分析員',
  },
};

const defaultBoardMemberRecords: LocalBoardMemberRecord[] = [
  { userId: 'local-test-user', role: 'owner', createdAt: 1704067200000, updatedAt: 1704067200000 },
  { userId: 'local-test-pm', role: 'project_manager', createdAt: 1704067200000, updatedAt: 1704067200000 },
  { userId: 'local-test-admin', role: 'admin', createdAt: 1704067200000, updatedAt: 1704067200000 },
  { userId: 'local-test-member', role: 'member', createdAt: 1704067200000, updatedAt: 1704067200000 },
  { userId: 'local-test-viewer', role: 'viewer', createdAt: 1704067200000, updatedAt: 1704067200000 },
];

const getLocalProfile = (userId: string) => {
  const profile = localTestProfiles[userId as keyof typeof localTestProfiles];
  const override = getLocalTestProfileOverride(userId);
  return profile ? { ...profile, ...override } : profile;
};

const toBoardMember = (workspaceId: string, boardId: string, record: LocalBoardMemberRecord): BoardMember => ({
  workspaceId,
  boardId,
  userId: record.userId,
  role: record.role,
  profile: getLocalProfile(record.userId),
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const upsertBoardMemberRecord = (
  workspaceId: string,
  boardId: string,
  userId: string,
  role: BoardMember['role']
) => {
  const key = getBoardMemberKey(workspaceId, boardId);
  const allMembers = readBoardMembers();
  const currentRecords = allMembers[key] || defaultBoardMemberRecords;
  const now = Date.now();
  const existing = currentRecords.find(member => member.userId === userId);
  const nextRecords = existing
    ? currentRecords.map(member =>
        member.userId === userId ? { ...member, role, updatedAt: now } : member
      )
    : [...currentRecords, { userId, role, createdAt: now, updatedAt: now }];

  writeBoardMembers({ ...allMembers, [key]: nextRecords });
};

export const localTestMemberService = {
  listWorkspaceMembers: async (workspaceId: string): Promise<WorkspaceMember[]> => [
    {
      workspaceId,
      userId: 'local-test-user',
      role: 'owner',
      status: 'active',
      profile: getLocalProfile('local-test-user'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
    {
      workspaceId,
      userId: 'local-test-pm',
      role: 'project_manager',
      status: 'active',
      profile: getLocalProfile('local-test-pm'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
    {
      workspaceId,
      userId: 'local-test-admin',
      role: 'admin',
      status: 'active',
      profile: getLocalProfile('local-test-admin'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
    {
      workspaceId,
      userId: 'local-test-member',
      role: 'member',
      status: 'active',
      profile: getLocalProfile('local-test-member'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
    {
      workspaceId,
      userId: 'local-test-viewer',
      role: 'viewer',
      status: 'active',
      profile: getLocalProfile('local-test-viewer'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
    {
      workspaceId,
      userId: 'local-test-analyst',
      role: 'member',
      status: 'active',
      profile: getLocalProfile('local-test-analyst'),
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    },
  ],

  listBoardMembers: async (workspaceId: string, boardId: string): Promise<BoardMember[]> => {
    const key = getBoardMemberKey(workspaceId, boardId);
    const records = readBoardMembers()[key] || defaultBoardMemberRecords;
    return records.map(record => toBoardMember(workspaceId, boardId, record));
  },

  getBoardRolePermissions: async (workspaceId: string, boardId: string): Promise<BoardRolePermissionMatrix> => {
    const key = getBoardMemberKey(workspaceId, boardId);
    return normalizeBoardRolePermissionMatrix(readBoardRolePermissions()[key]);
  },

  updateBoardRolePermissions: async (
    workspaceId: string,
    boardId: string,
    permissions: BoardRolePermissionMatrix
  ): Promise<void> => {
    requireCanConfigureRolePermissions(workspaceId, boardId);
    const key = getBoardMemberKey(workspaceId, boardId);
    const allPermissions = readBoardRolePermissions();
    writeBoardRolePermissions({
      ...allPermissions,
      [key]: normalizeBoardRolePermissionMatrix(permissions),
    });
  },

  upsertBoardMember: async (
    workspaceId: string,
    boardId: string,
    userId: string,
    role: BoardMember['role']
  ): Promise<void> => {
    requireCanManageBoard(workspaceId, boardId);
    upsertBoardMemberRecord(workspaceId, boardId, userId, role);
  },

  removeBoardMember: async (workspaceId: string, boardId: string, userId: string): Promise<void> => {
    requireCanManageBoard(workspaceId, boardId);
    const key = getBoardMemberKey(workspaceId, boardId);
    const allMembers = readBoardMembers();
    const currentRecords = allMembers[key] || defaultBoardMemberRecords;
    writeBoardMembers({
      ...allMembers,
      [key]: currentRecords.filter(member => member.userId !== userId),
    });
  },
};

export const localTestBoardInviteService = {
  listPending: async (workspaceId: string, boardId: string): Promise<BoardInvite[]> => {
    const key = getBoardMemberKey(workspaceId, boardId);
    return (readBoardInvites()[key] || [])
      .filter(invite => invite.status === 'pending')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  },

  create: async (workspaceId: string, boardId: string, input: BoardInviteCreateInput): Promise<BoardInvite> => {
    requireCanManageBoard(workspaceId, boardId);
    const key = getBoardMemberKey(workspaceId, boardId);
    const allInvites = readBoardInvites();
    const normalizedEmail = input.email.trim().toLowerCase();
    const currentInvites = allInvites[key] || [];
    if (currentInvites.some(invite => invite.status === 'pending' && invite.email === normalizedEmail)) {
      throw new Error('此看板已有同一個電子郵件地址的待處理邀請。');
    }

    const now = Date.now();
    const invite: LocalBoardInviteRecord = {
      id: createId('local_invite'),
      workspaceId,
      boardId,
      email: normalizedEmail,
      invitedBy: 'local-test-user',
      status: 'pending',
      defaultRole: input.defaultRole ?? 'member',
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      createdAt: now,
      updatedAt: now,
    };

    writeBoardInvites({
      ...allInvites,
      [key]: [invite, ...currentInvites],
    });
    return invite;
  },

  revoke: async (workspaceId: string, boardId: string, inviteId: string): Promise<void> => {
    requireCanManageBoard(workspaceId, boardId);
    const key = getBoardMemberKey(workspaceId, boardId);
    const allInvites = readBoardInvites();
    const now = Date.now();
    writeBoardInvites({
      ...allInvites,
      [key]: (allInvites[key] || []).map(invite =>
        invite.id === inviteId && invite.status === 'pending'
          ? { ...invite, status: 'revoked', revokedAt: now, updatedAt: now }
          : invite
      ),
    });
  },

  accept: async (input: BoardInviteAcceptInput): Promise<BoardInvite> => {
    const normalizedEmail = input.email?.trim().toLowerCase();
    if (!normalizedEmail) throw new Error('接受邀請需要已登入且具有電子郵件地址的使用者。');

    const tokenHash = await hashBoardInviteToken(input.token);
    const allInvites = readBoardInvites();
    const match = Object.entries(allInvites).flatMap(([key, invites]) =>
      invites.map(invite => ({ key, invite }))
    ).find(({ invite }) => invite.tokenHash === tokenHash);
    if (!match) throw new Error('找不到看板邀請。');
    if (match.invite.status !== 'pending') throw new Error('此看板邀請已不在待處理狀態。');
    if (match.invite.expiresAt <= Date.now()) {
      const now = Date.now();
      writeBoardInvites({
        ...allInvites,
        [match.key]: allInvites[match.key].map(invite =>
          invite.id === match.invite.id ? { ...invite, status: 'expired', updatedAt: now } : invite
        ),
      });
      throw new Error('看板邀請已過期。');
    }
    if (match.invite.email !== normalizedEmail) {
      throw new Error('此邀請屬於其他電子郵件地址。');
    }

    const now = Date.now();
    const acceptedInvite = {
      ...match.invite,
      status: 'accepted' as const,
      acceptedAt: now,
      updatedAt: now,
    };
    writeBoardInvites({
      ...allInvites,
      [match.key]: allInvites[match.key].map(invite =>
        invite.id === match.invite.id ? acceptedInvite : invite
      ),
    });

    upsertBoardMemberRecord(
      acceptedInvite.workspaceId,
      acceptedInvite.boardId,
      input.userId,
      acceptedInvite.defaultRole
    );
    return acceptedInvite;
  },
};

export const localTestWorkspaceService = {
  create: async (title?: string): Promise<Workspace> => {
    const workspace: Workspace = {
      id: createId('local_ws'),
      title: title || '固定測試工作區',
      boards: [],
      ownerId: 'local-test-user',
      members: ['local-test-user'],
      order: Date.now(),
      createdAt: Date.now(),
    };
    writeWorkspaces([...readWorkspaces(), workspace]);
    return workspace;
  },

  restore: async (workspace: Workspace): Promise<void> => {
    const workspaces = readWorkspaces();
    writeWorkspaces([
      ...workspaces.filter(item => item.id !== workspace.id),
      workspace,
    ]);
  },

  update: async (workspaceId: string, updates: Partial<Workspace>): Promise<void> => {
    writeWorkspaces(readWorkspaces().map(workspace =>
      workspace.id === workspaceId ? { ...workspace, ...updates } : workspace
    ));
  },

  delete: async (workspaceId: string): Promise<void> => {
    writeWorkspaces(readWorkspaces().filter(workspace => workspace.id !== workspaceId));
  },
};

export const localTestBoardService = {
  create: async (workspaceId: string, title?: string): Promise<Board> => {
    const board: Board = {
      id: createId('local_board'),
      title: title || '手機板 UI 測試看板',
      dependencies: [],
      order: Date.now(),
      createdAt: Date.now(),
    };
    writeWorkspaces(readWorkspaces().map(workspace =>
      workspace.id === workspaceId
        ? { ...workspace, boards: [...(workspace.boards || []), board] }
        : workspace
    ));
    return board;
  },

  restore: async (workspaceId: string, board: Board): Promise<void> => {
    writeWorkspaces(readWorkspaces().map(workspace => {
      if (workspace.id !== workspaceId) return workspace;
      return {
        ...workspace,
        boards: [
          ...(workspace.boards || []).filter(item => item.id !== board.id),
          board,
        ],
      };
    }));
  },

  update: async (workspaceId: string, boardId: string, updates: Partial<Board>): Promise<void> => {
    writeWorkspaces(readWorkspaces().map(workspace => {
      if (workspace.id !== workspaceId) return workspace;
      return {
        ...workspace,
        boards: (workspace.boards || []).map(board =>
          board.id === boardId ? { ...board, ...updates } : board
        ),
      };
    }));
  },

  delete: async (workspaceId: string, boardId: string): Promise<void> => {
    writeWorkspaces(readWorkspaces().map(workspace => {
      if (workspace.id !== workspaceId) return workspace;
      return {
        ...workspace,
        boards: (workspace.boards || []).filter(board => board.id !== boardId),
      };
    }));
  },

  previewWorkspaceTransfer: async (
    workspaceId: string,
    boardId: string,
    targetWorkspaceId: string
  ): Promise<BoardWorkspaceTransferPreview> => {
    requireCanManageBoard(workspaceId, boardId);
    const workspaces = readWorkspaces();
    const sourceWorkspace = workspaces.find(workspace => workspace.id === workspaceId);
    const targetWorkspace = workspaces.find(workspace => workspace.id === targetWorkspaceId);
    const board = sourceWorkspace?.boards?.find(item => item.id === boardId);
    if (!sourceWorkspace || !board) throw new Error('Board not found in source workspace.');
    if (!targetWorkspace) throw new Error('Target workspace not found.');

    const nodes = Object.values(readNodes()).filter(node => node.workspaceId === workspaceId && node.boardId === boardId);
    const nodeIds = new Set(nodes.map(node => node.id));
    const dependencies = readDependencies().filter(dep => nodeIds.has(dep.fromId) || nodeIds.has(dep.toId));
    const records = readKnowledgeRecords().filter(record => record.workspaceId === workspaceId && record.boardId === boardId);
    const invites = readBoardInvites()[getBoardMemberKey(workspaceId, boardId)] || [];
    const members = readBoardMembers()[getBoardMemberKey(workspaceId, boardId)] || defaultBoardMemberRecords;

    return {
      blocked: workspaceId === targetWorkspaceId,
      reasons: workspaceId === targetWorkspaceId ? ['source_and_target_are_same'] : [],
      sourceWorkspaceId: workspaceId,
      sourceWorkspaceTitle: sourceWorkspace.title,
      targetWorkspaceId,
      targetWorkspaceTitle: targetWorkspace.title,
      boardId,
      boardTitle: board.title,
      counts: {
        targetActiveMembers: 6,
        preservedMembers: members.length,
        removedMembers: 0,
        tasks: nodes.length,
        dependencies: dependencies.length,
        tagsToMap: 0,
        documents: records.length,
        records: records.length,
        pendingInvitesToRevoke: invites.filter(invite => invite.status === 'pending').length,
        ragDocumentsToResync: records.filter(record => record.ragEnabled).length,
      },
    };
  },

  moveToWorkspace: async (
    workspaceId: string,
    boardId: string,
    targetWorkspaceId: string,
    expectedBoardTitle: string
  ): Promise<BoardWorkspaceTransferPreview> => {
    const preview = await localTestBoardService.previewWorkspaceTransfer(workspaceId, boardId, targetWorkspaceId);
    if (preview.blocked) throw new Error('Board transfer is blocked.');

    const workspaces = readWorkspaces();
    const sourceWorkspace = workspaces.find(workspace => workspace.id === workspaceId);
    const board = sourceWorkspace?.boards?.find(item => item.id === boardId);
    if (!board) throw new Error('Board not found in source workspace.');
    if (board.title !== expectedBoardTitle.trim()) throw new Error('Board title confirmation does not match.');

    writeWorkspaces(workspaces.map(workspace => {
      if (workspace.id === workspaceId) {
        return { ...workspace, boards: (workspace.boards || []).filter(item => item.id !== boardId) };
      }
      if (workspace.id === targetWorkspaceId) {
        return { ...workspace, boards: [...(workspace.boards || []), { ...board, order: Date.now() }] };
      }
      return workspace;
    }));

    const nodes = readNodes();
    writeNodes(Object.fromEntries(Object.entries(nodes).map(([nodeId, node]) => [
      nodeId,
      node.workspaceId === workspaceId && node.boardId === boardId
        ? { ...node, workspaceId: targetWorkspaceId, updatedAt: Date.now() }
        : node,
    ])) as Record<string, TaskNode>);

    writeKnowledgeRecords(readKnowledgeRecords().map(record =>
      record.workspaceId === workspaceId && record.boardId === boardId
        ? {
            ...record,
            workspaceId: targetWorkspaceId,
            taskLinks: record.taskLinks.map(link => ({ ...link, workspaceId: targetWorkspaceId })),
            updatedAt: Date.now(),
          }
        : record
    ));

    const oldMemberKey = getBoardMemberKey(workspaceId, boardId);
    const newMemberKey = getBoardMemberKey(targetWorkspaceId, boardId);
    const allMembers = readBoardMembers();
    writeBoardMembers({
      ...allMembers,
      [newMemberKey]: allMembers[oldMemberKey] || defaultBoardMemberRecords,
      [oldMemberKey]: [],
    });

    const allInvites = readBoardInvites();
    writeBoardInvites({
      ...allInvites,
      [newMemberKey]: (allInvites[oldMemberKey] || []).map(invite => ({
        ...invite,
        workspaceId: targetWorkspaceId,
        status: invite.status === 'pending' ? 'revoked' : invite.status,
        revokedAt: invite.status === 'pending' ? Date.now() : invite.revokedAt,
        updatedAt: Date.now(),
      })),
      [oldMemberKey]: [],
    });

    return preview;
  },
};

export const localTestNodeService = {
  commitDependencySchedule: async (workspaceId: string, boardId: string, input: ScheduleCommand, accountId: string, readOnly = false, canLogActivity = true) => {
    const command = parseScheduleCommand(input);
    const envelope = readNodeEnvelope();
    const receiptId = `${accountId}:${workspaceId}:${boardId}:${command.operationId}`;
    const fingerprint = JSON.stringify(command);
    const receipt = envelope.receipts[receiptId];
    if (receipt && receipt !== fingerprint) throw Object.assign(new Error('OPERATION_ID_CONFLICT'), { code: 'OPERATION_ID_CONFLICT' });
    const canonical = () => command.updates.flatMap(update => {
      const node = envelope.nodes[update.id];
      return node?.workspaceId === workspaceId && node.boardId === boardId ? [node] : [];
    });
    if (readOnly && consumeTaskPersistenceReadbackFault('unavailable-once')) throw new Error('local-test schedule readback unavailable');
    if (readOnly || receipt) return { status: receipt ? 'applied' as const : 'not-applied' as const, nodes: canonical() };
    for (const guard of command.guards ?? []) {
      const source = envelope.nodes[guard.id];
      if (!source || source.workspaceId !== guard.workspaceId || source.boardId !== guard.boardId
        || !sameScheduleSnapshot(scheduleSnapshot(source), guard.expected)) throw Object.assign(new Error('TARGET_CHANGED'), { code: 'TARGET_CHANGED' });
    }
    if (consumeTaskNodeFault('batch-once')) throw new Error('local-test schedule group rejected');
    const before = canonical();
    for (const update of command.updates) {
      const node = before.find(task => task.id === update.id);
      if (!node || node.isArchived || !sameScheduleSnapshot(scheduleSnapshot(node), update.expected)) {
        throw Object.assign(new Error('TARGET_CHANGED'), { code: 'TARGET_CHANGED' });
      }
      const next = { ...scheduleSnapshot(node), ...update.data };
      if (next.startDate && next.endDate && next.startDate > next.endDate) throw new Error('INVALID_SCHEDULE_DATES');
    }
    for (const update of command.updates) {
      const node = envelope.nodes[update.id];
      const after: TaskNode = { ...node, startDate: update.data.startDate === null ? undefined : update.data.startDate ?? node.startDate,
        endDate: update.data.endDate === null ? undefined : update.data.endDate ?? node.endDate,
        status: (update.data.status ?? node.status) as TaskNode['status'], updatedAt: Date.now() };
      envelope.nodes[update.id] = after;
      if (sameScheduleSnapshot(scheduleSnapshot(node), scheduleSnapshot(after))) continue;
      const log = (eventType: ActivityEvent['eventType'], from: Record<string, unknown>, to: Record<string, unknown>) => {
        if (!canLogActivity) return;
        envelope.activities.push({ id: `${command.operationId}:${update.id}:${eventType}`, workspaceId, boardId, actorId: accountId,
          eventType, entityTable: 'wbs_items', entityId: update.id, createdAt: Date.now(),
          payload: { source: 'dependency_schedule', operationId: command.operationId, taskId: node.id, taskTitle: node.title, before: from, after: to } });
      };
      if (node.startDate !== after.startDate || node.endDate !== after.endDate) log('task_dates_changed',
        { startDate: node.startDate ?? null, endDate: node.endDate ?? null }, { startDate: after.startDate ?? null, endDate: after.endDate ?? null });
      if (node.status !== after.status) log('task_status_changed', { status: node.status }, { status: after.status });
    }
    envelope.receipts[receiptId] = fingerprint;
    envelope.activities = envelope.activities.slice(-1000);
    if (consumeTaskPersistenceFault('timeout-no-commit-once')) return new Promise<never>(() => {});
    // One storage assignment commits tasks, activity and receipt in the simulator.
    const serialized = JSON.stringify(envelope);
    localStorage.setItem(NODES_KEY, serialized);
    if (localStorage.getItem(NODES_KEY) !== serialized) throw new Error('LOCAL_SCHEDULE_WRITE_FAILED');
    if (consumeTaskPersistenceFault('timeout-commit-once')) return new Promise<never>(() => {});
    return { status: 'applied' as const, nodes: canonical() };
  },
  commitBoardOrder: async (command: BoardTaskOrderCommand, canEdit: boolean) => {
    const nodes = readNodes();
    const result = projectBoardTaskOrder(command, Object.values(nodes), canEdit);
    if (command.kind === 'create' && consumeSecondTaskNodeCreateFault()) {
      throw new Error('local-test injected second task create rejection');
    }
    if (consumeTaskNodeFault('batch-once')) throw new Error('測試故障：任務排序儲存失敗。');
    for (const patch of result.nodes) {
      const node = command.kind === 'create' && command.node.id === patch.id ? command.node : nodes[patch.id];
      nodes[patch.id] = { ...node, ...patch };
    }
    writeNodes(nodes);
    return result;
  },

  listByProject: async (workspaceId: string, boardId: string): Promise<TaskNode[]> => {
    if (consumeTaskPersistenceReadbackFault('unavailable-once')) {
      throw new Error('local-test injected persistence readback unavailability');
    }
    return Object.values(readNodes())
      .filter(node => node.workspaceId === workspaceId && node.boardId === boardId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },

  create: async (_workspaceId: string, _boardId: string, node: TaskNode): Promise<TaskNode> => {
    if (consumeSecondTaskNodeCreateFault()) {
      throw new Error('local-test injected second task create rejection');
    }
    writeNodes({ ...readNodes(), [node.id]: node });
    return node;
  },

  update: async (_workspaceId: string, _boardId: string, nodeId: string, updates: Partial<TaskNode>): Promise<void> => {
    const nodes = readNodes();
    if (!nodes[nodeId]) return;
    recordTaskPersistenceAttempt(nodeId, updates);
    if (consumeTaskPersistenceFault('reject-once') || consumeTaskNodeFault('update-once')) {
      throw new Error('local-test injected task persistence rejection');
    }
    const nextNodes = {
      ...nodes,
      [nodeId]: { ...nodes[nodeId], ...updates, updatedAt: Date.now() },
    };
    if (consumeTaskPersistenceFault('timeout-commit-once')) {
      writeNodes(nextNodes);
      return new Promise<void>(() => {});
    }
    if (consumeTaskPersistenceFault('delay-response-once')) {
      writeNodes(nextNodes);
      return new Promise<void>((resolve) => {
        window.setTimeout(resolve, 750);
      });
    }
    if (consumeTaskPersistenceFault('timeout-no-commit-once')) {
      return new Promise<void>(() => {});
    }
    writeNodes(nextNodes);
  },

  compareAndSetNotes: async (
    _workspaceId: string,
    _boardId: string,
    nodeId: string,
    expected: TaskNotePersistenceSnapshot,
    next: TaskNotePersistenceSnapshot,
  ): Promise<TaskNoteCompareAndSetResult> => {
    const nodes = readNodes();
    const currentNode = nodes[nodeId];
    if (!currentNode) throw new Error('Task note compare-and-set target does not exist.');
    recordTaskPersistenceAttempt(nodeId, {
      detailNotes: next.detailNotes,
      description: next.description ?? undefined,
    });
    if (consumeTaskPersistenceFault('reject-once') || consumeTaskNodeFault('update-once')) {
      throw new Error('local-test injected task persistence rejection');
    }

    const current = taskNoteSnapshotFromNode(currentNode);
    if (!areTaskNoteSnapshotsEqual(current, expected)) {
      return { status: 'conflict', snapshot: current };
    }

    const persisted: TaskNotePersistenceSnapshot = {
      detailNotes: next.detailNotes,
      description: next.description,
      updatedAt: Date.now(),
    };
    const nextNodes = {
      ...nodes,
      [nodeId]: {
        ...currentNode,
        detailNotes: persisted.detailNotes,
        description: persisted.description ?? undefined,
        updatedAt: persisted.updatedAt,
      },
    };
    if (consumeTaskPersistenceFault('timeout-commit-once')) {
      writeNodes(nextNodes);
      return new Promise<TaskNoteCompareAndSetResult>(() => {});
    }
    if (consumeTaskPersistenceFault('delay-response-once')) {
      writeNodes(nextNodes);
      return new Promise<TaskNoteCompareAndSetResult>((resolve) => {
        window.setTimeout(() => resolve({ status: 'persisted', snapshot: persisted }), 750);
      });
    }
    if (consumeTaskPersistenceFault('timeout-no-commit-once')) {
      return new Promise<TaskNoteCompareAndSetResult>(() => {});
    }
    writeNodes(nextNodes);
    return { status: 'persisted', snapshot: persisted };
  },

  delete: async (_workspaceId: string, _boardId: string, nodeId: string): Promise<void> => {
    const nodes = readNodes();
    delete nodes[nodeId];
    writeNodes(nodes);
  },

  batchUpdate: async (_workspaceId: string, _boardId: string, updates: { id: string; data: Partial<TaskNode> }[]): Promise<void> => {
    if (consumeTaskNodeFault('batch-once')) {
      throw new Error('測試故障：任務批次儲存失敗。');
    }
    const nodes = readNodes();
    if (consumeTaskNodeFault('batch-partial-once')) {
      const [first] = updates;
      if (first && nodes[first.id]) {
        nodes[first.id] = { ...nodes[first.id], ...first.data, updatedAt: Date.now() };
        writeNodes(nodes);
      }
      throw new Error('local-test injected partial task batch rejection');
    }
    updates.forEach(update => {
      if (!nodes[update.id]) return;
      nodes[update.id] = { ...nodes[update.id], ...update.data, updatedAt: Date.now() };
    });
    if (consumeTaskPersistenceFault('timeout-commit-once')) {
      writeNodes(nodes);
      return new Promise<void>(() => {});
    }
    if (consumeTaskPersistenceFault('delay-response-once')) {
      writeNodes(nodes);
      return new Promise<void>((resolve) => {
        window.setTimeout(resolve, 750);
      });
    }
    if (consumeTaskPersistenceFault('timeout-no-commit-once')) {
      return new Promise<void>(() => {});
    }
    writeNodes(nodes);
  },

  replaceAllByProject: async (_workspaceId: string, _boardId: string, nodes: TaskNode[]): Promise<void> => {
    writeNodes(Object.fromEntries(nodes.map(node => [node.id, node])));
  },
};

export const localTestDependencyService = {
  create: async (_workspaceId: string, _boardId: string, dependency: Omit<Dependency, 'id'>): Promise<Dependency> => {
    const created = { ...dependency, id: createId('local_dep') } as Dependency;
    writeDependencies([...readDependencies(), created]);
    return created;
  },

  set: async (_workspaceId: string, _boardId: string, dependency: Dependency): Promise<Dependency> => {
    writeDependencies([
      ...readDependencies().filter(item => item.id !== dependency.id),
      dependency,
    ]);
    return dependency;
  },

  update: async (_workspaceId: string, _boardId: string, dependencyId: string, updates: Partial<Dependency>): Promise<void> => {
    writeDependencies(readDependencies().map(dep =>
      dep.id === dependencyId ? { ...dep, ...updates } : dep
    ));
  },

  delete: async (_workspaceId: string, _boardId: string, dependencyId: string): Promise<void> => {
    writeDependencies(readDependencies().filter(dep => dep.id !== dependencyId));
  },

  deleteAllByProject: async (): Promise<void> => {
    writeDependencies([]);
  },
};

export const localTestTagService = {
  listByWorkspace: async (workspaceId: string): Promise<TaskTag[]> =>
    readTags()
      .filter(tag => tag.workspaceId === workspaceId)
      .sort((a, b) => a.order - b.order),

  create: async (workspaceId: string, tag: TaskTag): Promise<TaskTag> => {
    const created = { ...tag, workspaceId };
    writeTags([...readTags().filter(item => item.id !== created.id), created]);
    return created;
  },

  update: async (workspaceId: string, tagId: string, updates: Partial<TaskTag>): Promise<void> => {
    writeTags(readTags().map(tag =>
      tag.workspaceId === workspaceId && tag.id === tagId ? { ...tag, ...updates, updatedAt: Date.now() } : tag
    ));
  },

  delete: async (workspaceId: string, tagId: string): Promise<void> => {
    writeTags(readTags().filter(tag => !(tag.workspaceId === workspaceId && tag.id === tagId)));
    const nodes = readNodes();
    const updatedNodes = Object.fromEntries(
      Object.entries(nodes).map(([nodeId, node]) => [
        nodeId,
        node.workspaceId === workspaceId
          ? { ...node, tagIds: (node.tagIds || []).filter(id => id !== tagId), updatedAt: Date.now() }
          : node,
      ])
    ) as Record<string, TaskNode>;
    writeNodes(updatedNodes);
  },

  setNodeTags: async (_workspaceId: string, _boardId: string, nodeId: string, tagIds: string[]): Promise<void> => {
    const nodes = readNodes();
    if (!nodes[nodeId]) return;
    writeNodes({
      ...nodes,
      [nodeId]: { ...nodes[nodeId], tagIds, updatedAt: Date.now() },
    });
  },
};

export const localTestRecordService = {
  listByProject: async (workspaceId: string, boardId: string): Promise<EditableKnowledgeRecord[]> =>
    readKnowledgeRecords()
      .filter((record): record is EditableKnowledgeRecord => record.workspaceId === workspaceId && record.boardId === boardId && record.status !== 'archived')
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),

  listByNode: async (
    workspaceId: string,
    boardId: string,
    nodeId: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<EditableKnowledgeRecord[]> =>
    readKnowledgeRecords()
      .filter((record): record is EditableKnowledgeRecord =>
        record.workspaceId === workspaceId &&
        record.boardId === boardId &&
        (options.includeArchived || record.status !== 'archived') &&
        record.taskLinks.some(link => link.nodeId === nodeId)
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),

  upsert: async (workspaceId: string, boardId: string, input: KnowledgeRecordInput): Promise<EditableKnowledgeRecord> => {
    const now = Date.now();
    const records = readKnowledgeRecords();
    const existing = input.id ? records.find(record => record.id === input.id) : undefined;
    const existingEditable = existing;
    const recordId = existing?.id || input.id || createId('local_record');
    const actorId = readCurrentLocalUserId();
    const record: EditableKnowledgeRecord = {
      ...(existingEditable || {}),
      id: recordId,
      workspaceId,
      boardId,
      type: input.type,
      title: input.title,
      content: input.content,
      status: input.status,
      visibility: input.visibility,
      participantsText: input.participantsText,
      occurredAt: input.occurredAt,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      recordedBy: input.recordedBy ?? actorId,
      metadata: input.metadata,
      createdBy: existing?.createdBy ?? actorId,
      updatedBy: actorId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ragEnabled: input.status === 'published' && input.visibility !== 'private',
      taskLinks: input.taskLinks.map((link, index) => ({
        id: `${recordId}_link_${link.nodeId}_${link.role}_${index}`,
        recordId,
        workspaceId,
        boardId,
        nodeId: link.nodeId,
        role: link.role,
        createdAt: now,
      })),
    };

    writeKnowledgeRecords([
      record,
      ...records.filter(item => item.id !== record.id),
    ]);
    return record;
  },

  checkpointDraft: async (_workspaceId: string, _boardId: string, _input: MeetingDraftCheckpointInput): Promise<MeetingDraftCheckpointResult> => {
    throw new MeetingDraftCheckpointError('transient', '會議雲端 checkpoint 已停用；請使用本機 recovery。');
  },

  delete: async (workspaceId: string, boardId: string, recordId: string): Promise<void> => {
    const now = Date.now();
    writeKnowledgeRecords(readKnowledgeRecords().map(record =>
      record.workspaceId === workspaceId && record.boardId === boardId && record.id === recordId
        ? { ...record, status: 'archived', updatedAt: now }
        : record
    ));
  },
};

export const localTestEventLogService = {
  logActivity: async (event: Omit<ActivityEvent, 'id' | 'actorId' | 'createdAt'>): Promise<void> => {
    const now = Date.now();
    const saved: ActivityEvent = {
      ...event,
      id: createId('local_activity'),
      actorId: readCurrentLocalUserId(),
      createdAt: now,
    };
    writeActivityEvents([saved, ...readActivityEvents()].slice(0, 1000));
  },

  listActivity: async (query: {
    workspaceId: string;
    boardId?: string | null;
    scope: 'workspace' | 'board';
    startedAt: number;
    endedAt: number;
    startBoundary?: 'inclusive' | 'exclusive';
    eventTypes?: string[];
  }): Promise<ActivityEvent[]> => {
    const eventTypeSet = query.eventTypes?.length ? new Set(query.eventTypes) : null;
    return readActivityEvents()
      .filter(event => event.workspaceId === query.workspaceId)
      .filter(event => query.scope === 'workspace' || event.boardId === query.boardId)
      .filter(event => !eventTypeSet || eventTypeSet.has(event.eventType))
      .filter(event => {
        const createdAt = event.createdAt ?? 0;
        const afterStart = query.startBoundary === 'exclusive' ? createdAt > query.startedAt : createdAt >= query.startedAt;
        return afterStart && createdAt <= query.endedAt;
      })
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  },
};

export const localTestStorage = {
  readWorkspaces,
  writeWorkspaces,
  readNodes,
  writeNodes,
  readDependencies,
  writeDependencies,
  readTags,
  writeTags,
  readBoardMembers,
  writeBoardMembers,
  readBoardInvites,
  writeBoardInvites,
  readBoardRolePermissions,
  writeBoardRolePermissions,
  readKnowledgeRecords,
  writeKnowledgeRecords,
  readActivityEvents,
  writeActivityEvents,
};
