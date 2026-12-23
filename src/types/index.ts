import type { SerializedEditorState } from 'lexical';
import type {
  TaskInteractionLocation,
  TaskInteractionSurfaceId,
} from '../interactions/task/types.js';

// Core scalar types
export type TaskStatus = 'todo' | 'in_progress' | 'delayed' | 'completed' | 'unsure' | 'onhold';
export type DependencySide = 'start' | 'end';
export type ViewMode = 'home' | 'list' | 'mindmap' | 'board' | 'goal' | 'gantt' | 'calendar' | 'records' | 'calendar_subscriptions' | 'settings' | 'recycle_bin';
export type DialogType = 'confirm' | 'prompt' | 'action';
export type DialogActionVariant = 'primary' | 'secondary' | 'danger';
export type DragType = 'move' | 'left' | 'right';
export type TagColor = 'green' | 'yellow' | 'orange' | 'red' | 'purple' | 'blue' | 'sky' | 'lime' | 'pink' | 'black' | 'gray';
export type CollaborationRole = 'owner' | 'admin' | 'project_manager' | 'member' | 'viewer';
export type MembershipStatus = 'active' | 'invited' | 'suspended';
export type BoardInviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type KnowledgeRecordType = 'meeting' | 'work_log';
export type EditableKnowledgeRecordType = KnowledgeRecordType;
export type KnowledgeRecordStatus = 'draft' | 'published' | 'archived';
export type KnowledgeRecordVisibility = 'private' | 'project' | 'tenant';
export type RecordTaskLinkRole = 'main' | 'related' | 'decision' | 'blocker' | 'follow_up';
export type InboxItemType = 'todo' | 'someday' | 'note';
export type InboxItemCaptureStatus = 'untriaged' | 'today' | 'completed' | 'archived';
export type InboxItemSyncStatus = 'pending' | 'synced' | 'failed';
export type CollaborationScope = 'workspace' | 'board';
export type PermissionCapability =
  | 'read_workspace'
  | 'manage_workspace_settings'
  | 'manage_workspace_members'
  | 'create_board'
  | 'delete_workspace'
  | 'read_board'
  | 'edit_board_settings'
  | 'move_board_between_workspaces'
  | 'manage_board_members'
  | 'create_task'
  | 'edit_task'
  | 'move_task'
  | 'delete_task'
  | 'manage_task_reference'
  | 'assign_task'
  | 'create_dependency'
  | 'delete_dependency'
  | 'read_activity'
  | 'write_activity'
  | 'read_audit'
  | 'write_audit';

export const COLLABORATION_ROLES = ['owner', 'admin', 'project_manager', 'member', 'viewer'] as const satisfies readonly CollaborationRole[];

export const WORKSPACE_ROLE_CAPABILITIES = {
  owner: [
    'read_workspace',
    'manage_workspace_settings',
    'manage_workspace_members',
    'create_board',
    'delete_workspace',
    'read_activity',
    'read_audit',
    'write_audit',
  ],
  admin: [
    'read_workspace',
    'manage_workspace_settings',
    'manage_workspace_members',
    'create_board',
    'read_activity',
    'read_audit',
    'write_audit',
  ],
  project_manager: ['read_workspace', 'create_board', 'read_activity'],
  member: ['read_workspace', 'read_activity'],
  viewer: ['read_workspace', 'read_activity'],
} as const satisfies Record<CollaborationRole, readonly PermissionCapability[]>;

export const BOARD_ROLE_CAPABILITIES = {
  owner: [
    'read_board',
    'edit_board_settings',
    'move_board_between_workspaces',
    'manage_board_members',
    'create_task',
    'edit_task',
    'move_task',
    'delete_task',
    'manage_task_reference',
    'assign_task',
    'create_dependency',
    'delete_dependency',
    'read_activity',
    'write_activity',
    'read_audit',
    'write_audit',
  ],
  admin: [
    'read_board',
    'edit_board_settings',
    'move_board_between_workspaces',
    'manage_board_members',
    'create_task',
    'edit_task',
    'move_task',
    'delete_task',
    'manage_task_reference',
    'assign_task',
    'create_dependency',
    'delete_dependency',
    'read_activity',
    'write_activity',
    'read_audit',
    'write_audit',
  ],
  project_manager: [
    'read_board',
    'edit_board_settings',
    'move_board_between_workspaces',
    'manage_board_members',
    'create_task',
    'edit_task',
    'move_task',
    'delete_task',
    'manage_task_reference',
    'assign_task',
    'create_dependency',
    'delete_dependency',
    'read_activity',
    'write_activity',
  ],
  member: [
    'read_board',
    'create_task',
    'edit_task',
    'move_task',
    'delete_task',
    'manage_task_reference',
    'assign_task',
    'create_dependency',
    'read_activity',
    'write_activity',
  ],
  viewer: ['read_board', 'read_activity'],
} as const satisfies Record<CollaborationRole, readonly PermissionCapability[]>;

export type BoardRolePermissionMatrix = Record<CollaborationRole, PermissionCapability[]>;

export const BOARD_PERMISSION_CAPABILITIES: PermissionCapability[] = Array.from(
  new Set(COLLABORATION_ROLES.flatMap(role => BOARD_ROLE_CAPABILITIES[role]))
);

export const createDefaultBoardRolePermissionMatrix = (): BoardRolePermissionMatrix => ({
  owner: [...BOARD_ROLE_CAPABILITIES.owner],
  admin: [...BOARD_ROLE_CAPABILITIES.admin],
  project_manager: [...BOARD_ROLE_CAPABILITIES.project_manager],
  member: [...BOARD_ROLE_CAPABILITIES.member],
  viewer: [...BOARD_ROLE_CAPABILITIES.viewer],
});

export const normalizeBoardRolePermissionMatrix = (
  matrix?: Partial<Record<CollaborationRole, readonly PermissionCapability[] | null>>
): BoardRolePermissionMatrix => {
  const defaults = createDefaultBoardRolePermissionMatrix();
  const allowedCapabilities = new Set<PermissionCapability>(BOARD_PERMISSION_CAPABILITIES);

  return COLLABORATION_ROLES.reduce((result, role) => {
    if (role === 'owner') {
      result[role] = defaults.owner;
      return result;
    }

    const configured = matrix?.[role];
    result[role] = configured
      ? Array.from(new Set(configured.filter(capability => allowedCapabilities.has(capability))))
      : defaults[role];
    return result;
  }, {} as BoardRolePermissionMatrix);
};

// Kept for old deep links and modal state. New task editing should prefer TaskNode ids.
export type EditableItemType = 'list' | 'card' | 'checklist' | 'checklistitem' | 'tasknode';

export interface CollaborationMemberProfile {
  id: string;
  email: string | null;
  displayName: string | null;
}

export interface WorkspaceMember {
  workspaceId: string;
  userId: string;
  role: CollaborationRole;
  status: MembershipStatus;
  profile?: CollaborationMemberProfile;
  createdAt?: number;
  updatedAt?: number;
}

export interface BoardMember {
  workspaceId: string;
  boardId: string;
  userId: string;
  role: CollaborationRole;
  profile?: CollaborationMemberProfile;
  createdAt?: number;
  updatedAt?: number;
}

export interface BoardInvite {
  linkVersion?: number;
  external?: boolean;
  externalNotificationPending?: boolean;
  withdrawalPending?: boolean;
  id: string;
  workspaceId: string;
  boardId: string;
  email: string;
  invitedBy?: string | null;
  status: BoardInviteStatus;
  defaultRole: CollaborationRole;
  expiresAt: number;
  acceptedAt?: number;
  revokedAt?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface BoardInviteCreateInput {
  message?: string;
  rotate?: { id: string; version: number };
  external?: boolean;
  email: string;
  tokenHash: string;
  expiresAt: number;
  defaultRole?: CollaborationRole;
}

export interface BoardInviteAcceptInput {
  token: string;
  userId: string;
  email: string | null;
  displayName?: string | null;
}

export interface CurrentBoardAccess {
  canInviteExternal?: boolean;
  canConfigureRolePermissions?: boolean;
  workspaceId: string;
  boardId: string;
  workspaceRole?: CollaborationRole;
  boardRole?: CollaborationRole;
  capabilities: PermissionCapability[];
}

export interface BoardWorkspaceTransferPreview {
  blocked: boolean;
  reasons: string[];
  sourceWorkspaceId: string;
  sourceWorkspaceTitle?: string | null;
  targetWorkspaceId: string;
  targetWorkspaceTitle?: string | null;
  boardId: string;
  boardTitle: string;
  transferLocked?: boolean;
  counts: {
    targetActiveMembers?: number;
    preservedMembers?: number;
    removedMembers?: number;
    tasks?: number;
    dependencies?: number;
    tagsToMap?: number;
    documents?: number;
    records?: number;
    pendingInvitesToRevoke?: number;
    ragDocumentsToResync?: number;
    revokedInvites?: number;
    remappedTags?: number;
    ragJobsCreated?: number;
  };
}

export interface InboxItem {
  id: string;
  title: string;
  note?: string;
  itemType: InboxItemType;
  captureStatus: InboxItemCaptureStatus;
  syncStatus: InboxItemSyncStatus;
  createdBy?: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt?: number | null;
  archivedAt?: number | null;
  suggestedDueDate?: string | null;
  confirmedDueDate?: string | null;
  promotedTaskNodeId?: string | null;
}

export type ActivityEventType =
  | 'task_created'
  | 'task_assigned'
  | 'task_collaborators_changed'
  | 'task_status_changed'
  | 'task_moved'
  | 'task_dates_changed'
  | 'task_archived'
  | 'task_collected'
  | 'task_restored'
  | 'task_tags_changed'
  | 'dependency_created'
  | 'dependency_updated'
  | 'dependency_deleted'
  | 'project_workspace_transferred';

export type AuditAction =
  | 'invite_created'
  | 'invite_revoked'
  | 'invite_accepted'
  | 'member_invited'
  | 'member_removed'
  | 'member_role_changed'
  | 'board_deleted'
  | 'workspace_deleted'
  | 'board_workspace_transferred';

export interface ActivityEvent {
  id?: string;
  workspaceId: string;
  boardId?: string | null;
  actorId?: string | null;
  eventType: ActivityEventType;
  entityTable: string;
  entityId?: string | null;
  payload: Record<string, unknown>;
  createdAt?: number;
}

export interface ActivityEventListQuery {
  workspaceId: string;
  boardId?: string | null;
  scope: CollaborationScope;
  startedAt: number;
  endedAt: number;
  /** Defaults to inclusive for legacy work-log imports; meetings use exclusive. */
  startBoundary?: 'inclusive' | 'exclusive';
  eventTypes?: ActivityEventType[];
}

export interface RecordTaskLink {
  id: string;
  recordId: string;
  workspaceId: string;
  boardId: string;
  nodeId: string;
  role: RecordTaskLinkRole;
  createdAt?: number;
}

export interface KnowledgeRecordBase {
  id: string;
  workspaceId: string;
  boardId: string;
  title: string;
  content: string;
  status: KnowledgeRecordStatus;
  visibility: KnowledgeRecordVisibility;
  participantsText?: string;
  occurredAt?: number;
  startedAt?: number;
  endedAt?: number;
  recordedBy?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: number;
  updatedAt?: number;
  ragEnabled?: boolean;
  sourceDocumentId?: string | null;
  metadata?: Record<string, unknown>;
  taskLinks: RecordTaskLink[];
}

export interface EditableKnowledgeRecord extends KnowledgeRecordBase {
  type: EditableKnowledgeRecordType;
}

export type KnowledgeRecord = EditableKnowledgeRecord;

export interface KnowledgeRecordInput {
  id?: string;
  type: EditableKnowledgeRecordType;
  title: string;
  content: string;
  status: KnowledgeRecordStatus;
  visibility: KnowledgeRecordVisibility;
  participantsText?: string;
  occurredAt?: number;
  startedAt?: number;
  endedAt?: number;
  recordedBy?: string | null;
  metadata?: Record<string, unknown>;
  taskLinks: Array<Pick<RecordTaskLink, 'nodeId' | 'role'>>;
}

export type MeetingTaskActivityInput = {
  eventType: string;
  nodeId: string;
  title: string;
  occurredAt?: number;
  payload?: Record<string, unknown>;
};

export type MeetingTaskActivity = Required<Omit<MeetingTaskActivityInput, 'payload'>> & {
  payload: Record<string, unknown>;
  summary: string;
};

export interface MeetingDraftRecoverySnapshot {
  schemaVersion: 1 | 2;
  scopeKey: string;
  ownerUserId: string;
  workspaceId: string;
  boardId: string;
  draftId: string;
  savedAt: number;
  writeSequence?: number;
  localSignature: string;
  /** @deprecated v1 only; never written by the v2 writer. */
  remoteSignature?: string | null;
  /** @deprecated v1 only; normalized in memory to canonicalBaselineSignature. */
  baselineSignature?: string | null;
  canonicalBaselineSignature?: string | null;
  contentCursorOffset: number | null;
  draft: KnowledgeRecordInput;
  meetingActivities: MeetingTaskActivity[];
  appendedMeetingActivityIds: string[];
}

export type MeetingDraftRecoverySnapshotV2 = MeetingDraftRecoverySnapshot & {
  schemaVersion: 2;
  writeSequence: number;
  canonicalBaselineSignature: string | null;
};

export type MeetingDraftRecoveryLocalStatus = 'idle' | 'saving' | 'saved' | 'degraded' | 'error';
export type MeetingDraftRecoveryCloudStatus = 'idle' | 'scheduled' | 'saving' | 'saved' | 'paused' | 'conflict' | 'error';

export interface MeetingDraftRecoveryState {
  localStatus: MeetingDraftRecoveryLocalStatus;
  cloudStatus: MeetingDraftRecoveryCloudStatus;
  localSavedAt: number | null;
  cloudSavedAt: number | null;
  message: string | null;
  restoredAt: number | null;
  conflictSnapshot: MeetingDraftRecoverySnapshot | null;
  /**
   * A recoverable local meeting draft discovered at app startup. It must not
   * open meeting mode by itself; the user explicitly chooses when to restore.
   */
  pendingSnapshot: MeetingDraftRecoverySnapshot | null;
}

export interface MeetingDraftCheckpointInput {
  ownerUserId: string;
  workspaceId: string;
  boardId: string;
  record: KnowledgeRecordInput;
  meetingActivities: MeetingTaskActivity[];
  appendedMeetingActivityIds: string[];
  localSignature: string;
  remoteSignature: string | null;
}

export interface MeetingDraftCheckpointResult {
  recordId: string;
  confirmedAt: number;
  remoteSignature: string;
}

export interface AuditLogEntry {
  id?: string;
  workspaceId: string;
  boardId?: string | null;
  actorId?: string | null;
  action: AuditAction;
  entityTable: string;
  entityId?: string | null;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  createdAt?: number;
}

// WBS data model: adjacency-list tree scoped to a board.
export interface TaskNode {
  id: string;
  storageId?: string;
  workspaceId: string;
  boardId: string;
  parentId: string | null;

  title: string;
  detailNotes?: TaskDetailNote[];
  description?: string;
  status: TaskStatus;
  /** Canonical multi-person primary assignment. assigneeId is kept as the first-id compatibility alias. */
  assigneeIds?: string[];
  assigneeId?: string;
  collaboratorIds?: string[];
  tagIds?: string[];

  startDate?: string;
  endDate?: string;
  isDurationLocked?: boolean;

  nodeType?: 'group' | 'milestone' | 'task';

  // Optional compatibility metadata for board/kanban presentation only.
  kanbanStageId?: string;
  /** Ephemeral projection marker; never persist this presentation-only flag. */
  isTrackingReference?: boolean;
  /** Ephemeral placement identity for projection-only drag/click handling. */
  trackingReferenceId?: string;
  /** Ephemeral parent placement identity for projection-only drag handling. */
  trackingReferenceParentPlacementId?: string | null;
  /** Ephemeral canonical task identity when a placement-scoped projection uses its own id. */
  canonicalTaskId?: string;

  order: number;
  createdAt?: number;
  updatedAt?: number;
  isArchived?: boolean;
}

export interface TaskDetailNote {
  id: string;
  title: string;
  content: string;
  richContent?: TaskDetailNoteRichContent;
}

export interface TaskDetailNoteRichContent {
  schema: 'task-note.lexical-v1';
  editorState: SerializedEditorState;
}

/** Provider-stable task-note payload used for field-level compare-and-set writes. */
export interface TaskNotePersistenceSnapshot {
  detailNotes: TaskDetailNote[];
  description: string | null;
  updatedAt?: number;
}

export type TaskNoteCompareAndSetResult =
  | { status: 'persisted'; snapshot: TaskNotePersistenceSnapshot }
  | { status: 'conflict'; snapshot: TaskNotePersistenceSnapshot; requestId?: string };

/** Volatile meeting capture contract. These values must never be persisted in a draft snapshot. */
export type MeetingLiveFieldKey =
  | 'created'
  | 'title'
  | 'description'
  | `detailNote:${string}`
  | 'status'
  | 'dates'
  | 'assignees'
  | 'collaborators'
  | 'tags'
  | 'archived';

export type MeetingLiveDates = {
  startDate: string | null;
  endDate: string | null;
  isDurationLocked: boolean;
};

export type MeetingLiveCreatedValue = {
  title: string;
  status: TaskStatus;
  dates: MeetingLiveDates;
  assigneeIds: string[];
  collaboratorIds: string[];
  tagIds: string[];
  isArchived: boolean;
};

export type MeetingLiveTextFragment = {
  text: string;
  originalLength: number;
  truncated: boolean;
  fingerprint: `sha256:${string}`;
};

export type MeetingLiveContentValue = {
  kind: 'content_delta';
  baselineHash: `sha256:${string}`;
  latestHash: `sha256:${string}`;
  addedFragments: MeetingLiveTextFragment[];
  removedFragments: MeetingLiveTextFragment[];
};

export type MeetingLiveAggregateValue =
  | { kind: 'scalar'; baseline: string | boolean | null; latest: string | boolean | null }
  | { kind: 'id_list'; baseline: string[]; latest: string[] }
  | { kind: 'dates'; baseline: MeetingLiveDates; latest: MeetingLiveDates }
  | { kind: 'created'; latest: MeetingLiveCreatedValue }
  | MeetingLiveContentValue;

export type MeetingLiveProjectionAnchor = {
  lineIndex: number;
  exactText: string;
  fingerprint: `sha256:${string}`;
  generation: number;
};

export type MeetingLiveFieldAggregate = {
  key: string;
  segmentId: string;
  nodeId: string;
  fieldKey: MeetingLiveFieldKey;
  taskTitle: string;
  value: MeetingLiveAggregateValue;
  firstConfirmedAt: number;
  lastConfirmedAt: number;
  lastCommitSequence: number;
  appliedMutationIds: string[];
  projection: MeetingLiveProjectionAnchor | null;
};

export type MeetingLiveCaptureSegment = {
  id: string;
  draftId: string;
  boardId: string;
  startedAt: number;
  closedAt: number | null;
  nextDispatchSequence: number;
};

export type MeetingLiveCaptureRuntime = {
  segment: MeetingLiveCaptureSegment;
  aggregates: Map<string, MeetingLiveFieldAggregate>;
  plaintextBaselines: Map<string, string>;
  appliedMutationIds: Set<string>;
  pendingMutationIds: Set<string>;
  nextCommitSequence: number;
};

export interface TaskTag {
  id: string;
  workspaceId: string;
  name: string;
  color: TagColor;
  order: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface KanbanViewConfig {
  id: string;
  boardId: string;
  stages: Array<{
    id: string;
    name: string;
    order: number;
  }>;
}

export interface Dependency {
  id: string;
  fromId: string;
  fromSide: DependencySide;
  toId: string;
  toSide: DependencySide;
  offset?: number;
}

export interface Board {
  sessionCapabilities?: PermissionCapability[];
  id: string;
  title: string;
  /** @deprecated Dependencies are stored in useWbsStore / Firestore dependencies collection. */
  dependencies: Dependency[];
  order?: number;
  createdAt?: number;
}

export interface Workspace {
  sessionCapabilities?: PermissionCapability[];
  id: string;
  title: string;
  boards: Board[];
  ownerId?: string;
  members?: string[];
  order?: number;
  createdAt?: number;
}

export interface FirestoreUser {
  employeeName?: string;
  uid: string;
  email: string | null;
  displayName: string | null;
  createdAt?: number;
}

export interface AuthState {
  user: FirestoreUser | null;
  loading: boolean;
  sessionCheckUnavailable?: boolean;
  signingIn: boolean;
  error: string | null;
}

export interface AuthActions {
  signInWithGoogle: (rememberDevice?: boolean, accountSelection?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
}

export type AuthStore = AuthState & AuthActions;

export interface EditingItem {
  type: EditableItemType;
  itemId: string;
  listId: string;
  boardId: string;
  workspaceId: string;
  [key: string]: unknown;
}

export type StatusFilters = Record<TaskStatus, boolean>;

export type BoardContextMenuState =
  | {
      kind: 'task';
      isOpen: boolean;
      x: number;
      y: number;
      nodeId: string;
      title: string;
      /** Placement-only context; when set, this row is a tracking projection. */
      trackingReferenceId?: string;
      taskPlacementContext?: import('../interactions/task/types.js').TaskPlacementInteractionContext;
      interactionLocation?: TaskInteractionLocation;
      surfaceId?: TaskInteractionSurfaceId;
      interactionId?: string;
    }
  | {
      kind: 'workspace';
      isOpen: boolean;
      x: number;
      y: number;
      workspaceId: string;
      title: string;
    }
  | {
      kind: 'sidebar';
      isOpen: boolean;
      x: number;
      y: number;
      title: string;
    }
  | {
      kind: 'board';
      isOpen: boolean;
      x: number;
      y: number;
      workspaceId: string;
      boardId: string;
      title: string;
    };

export interface PendingBoardTitleEdit {
  workspaceId: string;
  boardId: string;
}

export interface BoardState {
    workspaceLoadAccountId: string | null;
    workspaceLoadStatus: 'loading' | 'ready' | 'error';
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeBoardId: string | null;
  currentView: ViewMode;
  isSidebarOpen: boolean;
  managingWorkspaces: boolean;
  editingItem: EditingItem | null;
  showDependencies: boolean;
  showStartDate: boolean;
  showTags: boolean;
  showTagNames: boolean;

  dependencySelection: { id: string; side: 'start' | 'end'; title: string } | null;
  contextMenuState: BoardContextMenuState | null;
  lastTaskInteractionLocation: TaskInteractionLocation | null;
  lastTaskInteractionSurfaceId: TaskInteractionSurfaceId | null;
  lastTaskInteractionId: string | null;
  selectedTaskId: string | null;
  pendingTitleEditNodeId: string | null;
  pendingTitleEditInitialValue: string | null;
  pendingWorkspaceTitleEditId: string | null;
  pendingWorkspaceCreateRequestId: number | null;
  pendingBoardTitleEdit: PendingBoardTitleEdit | null;
}

export interface BoardActions {
  setWorkspaces: (workspaces: Workspace[]) => void;
  setActiveWorkspace: (id: string) => void;
  setActiveBoard: (id: string) => void;
  setView: (view: ViewMode) => void;
  setSidebarOpen: (isOpen: boolean, manage?: boolean) => void;

  addWorkspace: (title?: string) => Promise<Workspace>;
  removeWorkspace: (wsId: string) => Promise<void>;
  updateWorkspaceTitle: (workspaceId: string, newTitle: string) => void;

  addBoard: (workspaceId: string, boardName: string) => string | void;
  removeBoard: (wsId: string, bId: string) => Promise<void>;
  updateBoardTitle: (workspaceId: string, boardId: string, newTitle: string) => void;
  moveBoardToWorkspace: (workspaceId: string, boardId: string, targetWorkspaceId: string, expectedBoardTitle: string) => Promise<void>;
  switchBoard: (workspaceId: string, boardId: string) => void;

  getActiveBoard: () => Board | undefined;
  getActiveWorkspace: () => Workspace | undefined;

  showHome: () => void;
  openModal: (type: EditableItemType, itemId: string, listId: string, extra?: Record<string, unknown>) => void;
  closeModal: () => void;
  toggleDependencies: () => void;
  toggleStartDate: () => void;
  toggleTags: () => void;
  toggleTagNames: () => void;
  hydrateTaskDisplayPrefs: () => void;

  setDependencySelection: (state: { id: string; side: 'start' | 'end'; title: string } | null) => void;
  setContextMenuState: (state: BoardContextMenuState | null) => void;
  setSelectedTaskId: (nodeId: string | null) => void;
  setPendingTitleEditNodeId: (nodeId: string | null, initialValue?: string | null) => void;
  setPendingWorkspaceTitleEditId: (workspaceId: string | null) => void;
  requestCreateWorkspace: () => void;
  clearCreateWorkspaceRequest: () => void;
  setPendingBoardTitleEdit: (target: PendingBoardTitleEdit | null) => void;

  exportData: () => void;
  importData: (jsonData: string | object) => Promise<void>;
}

export type BoardStore = BoardState & BoardActions;

export interface UndoCommand {
  label: string;
  scope?: 'task' | 'board' | 'workspace' | 'record' | 'filter' | 'batch';
  entityIds?: string[];
  mergeKey?: string;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
}

export interface UndoStore {
  undoStack: UndoCommand[];
  redoStack: UndoCommand[];
  isApplying: boolean;
  pushUndo: (command: UndoCommand) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

export interface DialogStore {
  isOpen: boolean;
  type: DialogType;
  message: string;
  description: string;
  defaultValue: string;
  inputValue: string;
  actions: DialogAction[];
  resolvePromise: ((value: boolean | string | null) => void) | null;

  setInputValue: (val: string) => void;
  showConfirm: (message: string) => Promise<boolean>;
  showPrompt: (message: string, defaultValue?: string) => Promise<string | null>;
  showActionDialog: (config: ActionDialogConfig) => Promise<string | null>;
  closeDialog: (result: boolean | string | null) => void;
}

export interface DialogAction {
  id: string;
  label: string;
  description?: string;
  variant?: DialogActionVariant;
}

export interface ActionDialogConfig {
  title: string;
  message?: string;
  actions: DialogAction[];
}

export interface TaskWithType {
  id: string;
  type: EditableItemType;
  startDate?: string;
  endDate?: string;
  listId?: string;
  cardId?: string;
  checklistId?: string;
  [key: string]: unknown;
}

export type OverriddenDates = Record<string, { startDate?: string; endDate?: string }>;

export interface CalendarSyncState {
  isConnected: boolean;
  isSyncing: boolean;
  lastSyncAt: number | null;
  error: string | null;
}

export interface SyncableItem {
  id: string;
  title: string;
  type: NonNullable<TaskNode['nodeType']>;
  status: TaskStatus;
  startDate?: string;
  endDate?: string;
  notes?: string;
}

export interface GoogleCalendarEvent {
  summary: string;
  description: string;
  start: { date: string };
  end: { date: string };
  colorId?: string;
  visibility?: 'default' | 'public' | 'private' | 'confidential';
}

export interface SyncResult {
  created: number;
  updated: number;
  deleted: number;
  skipped: number;
}
