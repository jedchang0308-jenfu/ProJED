import type {
  Board,
  BoardInvite,
  BoardInviteAcceptInput,
  BoardInviteCreateInput,
  BoardMember,
  BoardRolePermissionMatrix,
  BoardWorkspaceTransferPreview,
  CollaborationRole,
  Workspace,
} from '../../types';
import {
  parseHttpBoard,
  parseHttpBoardMember,
  parseHttpRolePermissions,
  parseHttpWorkspace,
} from './domainReadAdapter';
import { HttpApiClient } from './httpApiClient';
import { hasOwn, record, requiredData, requiredItems } from './adapterValues';
import { boardPath, ref, workspacePath } from './resourcePath';

export interface ResourceRevision {
  workspaceId: string;
  boardId?: string;
  revision: string;
  updatedAt: number;
}

export interface ProJetCollaborationAdapter {
  createWorkspace(title?: string, signal?: AbortSignal): Promise<Workspace>;
  updateWorkspace(workspaceRef: string, updates: Pick<Partial<Workspace>, 'title' | 'order'>, signal?: AbortSignal): Promise<Workspace>;
  deleteWorkspace(workspaceRef: string, signal?: AbortSignal): Promise<void>;
  createBoard(workspaceRef: string, title?: string, signal?: AbortSignal): Promise<Board>;
  updateBoard(workspaceRef: string, boardRef: string, updates: Pick<Partial<Board>, 'title' | 'order'>, signal?: AbortSignal): Promise<Board>;
  deleteBoard(workspaceRef: string, boardRef: string, signal?: AbortSignal): Promise<void>;
  previewBoardTransfer(
    workspaceRef: string,
    boardRef: string,
    targetWorkspaceId: string,
    signal?: AbortSignal,
  ): Promise<BoardWorkspaceTransferPreview>;
  moveBoardToWorkspace(
    workspaceRef: string,
    boardRef: string,
    targetWorkspaceId: string,
    expectedBoardTitle: string,
    signal?: AbortSignal,
  ): Promise<BoardWorkspaceTransferPreview>;
  upsertBoardMember(
    workspaceRef: string,
    boardRef: string,
    userId: string,
    role: CollaborationRole,
    signal?: AbortSignal,
  ): Promise<BoardMember>;
  removeBoardMember(workspaceRef: string, boardRef: string, userId: string, signal?: AbortSignal): Promise<boolean>;
  updateRolePermissions(
    workspaceRef: string,
    boardRef: string,
    permissions: BoardRolePermissionMatrix,
    signal?: AbortSignal,
  ): Promise<BoardRolePermissionMatrix>;
  listPendingInvites(workspaceRef: string, boardRef: string, signal?: AbortSignal): Promise<BoardInvite[]>;
  createInvite(
    workspaceRef: string,
    boardRef: string,
    input: BoardInviteCreateInput,
    signal?: AbortSignal,
  ): Promise<BoardInvite>;
  revokeInvite(workspaceRef: string, boardRef: string, inviteId: string, signal?: AbortSignal): Promise<{ externalNotificationPending: boolean }>;
  acceptInvite(input: BoardInviteAcceptInput, signal?: AbortSignal): Promise<BoardInvite>;
  loadInitialScope(signal?: AbortSignal): Promise<{ revisions: ResourceRevision[]; workspaces?: Workspace[] }>;
  listResourceRevisions(signal?: AbortSignal): Promise<ResourceRevision[]>;
}

function parseInvite(value: unknown): BoardInvite {
  const row = record(value, 'INVITE');
  if (typeof row.status !== 'string' || !['pending', 'accepted', 'revoked', 'expired'].includes(row.status)) {
    throw new Error('HTTP_API_INVALID_INVITE_STATUS');
  }
  if (typeof row.defaultRole !== 'string' || !['admin', 'project_manager', 'member', 'viewer'].includes(row.defaultRole)) {
    throw new Error('HTTP_API_INVALID_INVITE_ROLE');
  }
  for (const field of ['id', 'workspaceId', 'boardId', 'email'] as const) {
    if (typeof row[field] !== 'string' || row[field] === '') throw new Error(`HTTP_API_INVALID_INVITE_${field.toUpperCase()}`);
  }
  for (const field of ['expiresAt', 'createdAt', 'updatedAt'] as const) {
    if (!Number.isSafeInteger(row[field]) || Number(row[field]) < 0) throw new Error(`HTTP_API_INVALID_INVITE_${field.toUpperCase()}`);
  }
  for (const field of ['acceptedAt', 'revokedAt'] as const) {
    if (row[field] !== undefined && (!Number.isSafeInteger(row[field]) || Number(row[field]) < 0)) {
      throw new Error(`HTTP_API_INVALID_INVITE_${field.toUpperCase()}`);
    }
  }
  return row as unknown as BoardInvite;
}

function parseRevision(value: unknown): ResourceRevision {
  const row = record(value, 'REVISION');
  if (typeof row.workspaceId !== 'string' || row.workspaceId === ''
      || (row.boardId !== undefined && (typeof row.boardId !== 'string' || row.boardId === ''))
      || typeof row.revision !== 'string' || !/^[1-9][0-9]{0,18}$/.test(row.revision)
      || !Number.isSafeInteger(row.updatedAt) || Number(row.updatedAt) < 0) {
    throw new Error('HTTP_API_INVALID_REVISION');
  }
  return row as unknown as ResourceRevision;
}

function parseBoardTransferPreview(value: unknown): BoardWorkspaceTransferPreview {
  const row = record(value, 'BOARD_TRANSFER');
  const counts = record(row.counts, 'BOARD_TRANSFER_COUNTS');
  if (typeof row.blocked !== 'boolean' || !Array.isArray(row.reasons)
      || row.reasons.some(reason => typeof reason !== 'string')
      || typeof row.sourceWorkspaceId !== 'string' || row.sourceWorkspaceId === ''
      || typeof row.targetWorkspaceId !== 'string' || row.targetWorkspaceId === ''
      || typeof row.boardId !== 'string' || row.boardId === ''
      || typeof row.boardTitle !== 'string' || row.boardTitle === '') {
    throw new Error('HTTP_API_INVALID_BOARD_TRANSFER');
  }
  for (const value of Object.values(counts)) {
    if (!Number.isSafeInteger(value) || Number(value) < 0) {
      throw new Error('HTTP_API_INVALID_BOARD_TRANSFER_COUNTS');
    }
  }
  return row as unknown as BoardWorkspaceTransferPreview;
}

function sparseUpdate(value: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(fields.filter(field => hasOwn(value, field)).map(field => [field, value[field]]));
}

export function createHttpCollaborationAdapter(client: HttpApiClient): ProJetCollaborationAdapter {
  return {
    async createWorkspace(title, signal) {
      const response = await client.request<unknown>('/api/v1/workspaces', {
        method: 'POST', body: title === undefined ? {} : { title }, signal,
      });
      return parseHttpWorkspace(requiredData(response, 'WORKSPACE_CREATE'));
    },
    async updateWorkspace(workspaceRef, updates, signal) {
      const response = await client.request<unknown>(workspacePath(workspaceRef), {
        method: 'PATCH', body: sparseUpdate(updates as Record<string, unknown>, ['title', 'order']), signal,
      });
      return parseHttpWorkspace(requiredData(response, 'WORKSPACE_UPDATE'));
    },
    async deleteWorkspace(workspaceRef, signal) {
      await client.request<unknown>(workspacePath(workspaceRef), { method: 'DELETE', signal });
    },
    async createBoard(workspaceRef, title, signal) {
      const response = await client.request<unknown>(`${workspacePath(workspaceRef)}/boards`, {
        method: 'POST', body: title === undefined ? {} : { title }, signal,
      });
      return parseHttpBoard(requiredData(response, 'BOARD_CREATE'));
    },
    async updateBoard(workspaceRef, boardRef, updates, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef), {
        method: 'PATCH', body: sparseUpdate(updates as Record<string, unknown>, ['title', 'order']), signal,
      });
      return parseHttpBoard(requiredData(response, 'BOARD_UPDATE'));
    },
    async deleteBoard(workspaceRef, boardRef, signal) {
      await client.request<unknown>(boardPath(workspaceRef, boardRef), { method: 'DELETE', signal });
    },
    async previewBoardTransfer(workspaceRef, boardRef, targetWorkspaceId, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'transfer:preview'), {
        method: 'POST', body: { targetWorkspaceId }, signal,
      });
      return parseBoardTransferPreview(requiredData(response, 'BOARD_TRANSFER_PREVIEW'));
    },
    async moveBoardToWorkspace(workspaceRef, boardRef, targetWorkspaceId, expectedBoardTitle, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'transfer'), {
        method: 'POST', body: { targetWorkspaceId, expectedBoardTitle }, signal,
      });
      return parseBoardTransferPreview(requiredData(response, 'BOARD_TRANSFER'));
    },
    async upsertBoardMember(workspaceRef, boardRef, userId, role, signal) {
      const response = await client.request<unknown>(boardPath(
        workspaceRef, boardRef, `members/${ref(userId, 'USER_ID')}`,
      ), { method: 'PUT', body: { role }, signal });
      return parseHttpBoardMember(requiredData(response, 'MEMBER_UPSERT'));
    },
    async removeBoardMember(workspaceRef, boardRef, userId, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, `members/${ref(userId, 'USER_ID')}`), {
        method: 'DELETE', signal,
      });
      return record(response, 'MEMBER_DELETE').externalNotificationPending === true;
    },
    async updateRolePermissions(workspaceRef, boardRef, permissions, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'role-permissions'), {
        method: 'PUT', body: { permissions }, signal,
      });
      return parseHttpRolePermissions(response);
    },
    async listPendingInvites(workspaceRef, boardRef, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'invites'), { signal });
      return requiredItems(response, 'INVITES').map(parseInvite);
    },
    async createInvite(workspaceRef, boardRef, input, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, 'invites'), {
        method: 'POST', body: input, signal,
      });
      const invite = parseInvite(requiredData(response, 'INVITE_CREATE'));
      return record(response, 'INVITE_CREATE').externalNotificationPending === true
        ? { ...invite, externalNotificationPending: true } : invite;
    },
    async revokeInvite(workspaceRef, boardRef, inviteId, signal) {
      const response = await client.request<unknown>(boardPath(workspaceRef, boardRef, `invites/${ref(inviteId, 'INVITE_ID')}`), {
        method: 'DELETE', signal,
      });
      return { externalNotificationPending: record(response, 'INVITE_REVOKE').externalNotificationPending === true };
    },
    async acceptInvite(input, signal) {
      const response = await client.request<unknown>('/api/v1/invites:accept', {
        method: 'POST', body: { token: input.token }, signal,
      });
      return parseInvite(requiredData(response, 'INVITE_ACCEPT'));
    },
    async loadInitialScope(signal) {
      const response = await client.request<unknown>('/api/v1/scope-revisions', { signal, includeWorkspaces: true });
      const revisions = requiredItems(response, 'REVISIONS').map(parseRevision);
      const index = record(response, 'REVISIONS').workspaces;
      // A compatible older server returns only revisions. The caller will
      // then fetch the workspace list in the original order.
      if (index === undefined) return { revisions };
      if (!Array.isArray(index)) throw new Error('HTTP_API_INVALID_WORKSPACES_DATA');
      return { revisions, workspaces: index.map(parseHttpWorkspace) };
    },
    async listResourceRevisions(signal) {
      const response = await client.request<unknown>('/api/v1/scope-revisions', { signal });
      return requiredItems(response, 'REVISIONS').map(parseRevision);
    },
  };
}
