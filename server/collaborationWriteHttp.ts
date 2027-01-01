import type { IncomingMessage } from 'node:http';

import { runActorTransaction } from './actorTransaction.js';
import {
  CollaborationWriteRepository,
  type BoardCreateInput,
  type BoardInviteCreate,
  type BoardTransferInput,
  type BoardUpdateInput,
  type WorkspaceCreateInput,
  type WorkspaceUpdateInput,
} from './collaborationWrite.js';
import type { RuntimeConfig } from './config.js';
import type { RuntimeDatabase } from './db.js';
import type { CollaborationRole } from './domainRead.js';
import type { TrustedSessionActorResolver } from './domainReadHttp.js';
import { isSameOriginWrite, readJsonBody } from './domainWriteHttp.js';
import { asKernelError, KernelError } from './errors.js';
import { assertExpectedActor } from './expectedActorHttp.js';
import { resolveBoard } from './domainRead.js';
import type { ExternalInvitation, ExternalInvitationPublisher } from './externalBoardInvites.js';

export interface CollaborationWriteHttpResult {
  readonly matched: boolean;
  readonly status?: number;
  readonly body?: unknown;
}

type Operation =
  | { kind:'handoff' }
  | { kind: 'workspace-create' }
  | { kind: 'workspace-update' | 'workspace-delete' | 'board-create'; workspaceRef: string }
  | { kind: 'board-update' | 'board-delete' | 'permissions-update' | 'invite-create'; workspaceRef: string; boardRef: string }
  | { kind: 'board-transfer-preview' | 'board-transfer'; workspaceRef: string; boardRef: string }
  | { kind: 'member-upsert' | 'member-delete'; workspaceRef: string; boardRef: string; itemRef: string }
  | { kind: 'invite-revoke'; workspaceRef: string; boardRef: string; itemRef: string }
  | { kind: 'invite-accept' | 'invite-status' | 'invite-letter' | 'inbox' | 'inbox-accept' | 'inbox-status' | 'inbox-decline' };

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

function segment(value: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  return decoded.length > 0 && decoded.length <= 512 && decoded !== '.' && decoded !== '..'
    && !decoded.includes('/') && !decoded.includes('\\') && !hasControlCharacter(decoded)
    ? decoded
    : null;
}

function operationFor(rawUrl: string | undefined, method: string | undefined): Operation | null {
  if (!rawUrl || rawUrl.length > 8 * 1024 || rawUrl.includes('?') || rawUrl.includes('#') || rawUrl.includes('\\')) return null;
  if (rawUrl === '/api/v1/workspaces' && method === 'POST') return { kind: 'workspace-create' };
  if (method === 'POST') {
    if (rawUrl === '/api/v1/board-handoffs') return {kind:'handoff'};
    if (rawUrl === '/api/v1/invites:letter') return { kind: 'invite-letter' };
    if (rawUrl === '/api/v1/invites:inbox') return { kind: 'inbox' };
    if (rawUrl === '/api/v1/invites:join') return { kind: 'inbox-accept' };
    if (rawUrl === '/api/v1/invites:lookup') return { kind: 'inbox-status' };
    if (rawUrl === '/api/v1/invites:decline') return { kind: 'inbox-decline' };
  }
  if (rawUrl === '/api/v1/invites:status' && method === 'POST') return { kind: 'invite-status' };
  if (rawUrl === '/api/v1/invites:accept' && method === 'POST') return { kind: 'invite-accept' };
  const parts = rawUrl.split('/');
  if (parts[0] !== '' || parts[1] !== 'api' || parts[2] !== 'v1' || parts[3] !== 'workspaces') return null;
  const workspaceRef = segment(parts[4] ?? '');
  if (!workspaceRef) return null;
  if (parts.length === 5) {
    if (method === 'PATCH') return { kind: 'workspace-update', workspaceRef };
    if (method === 'DELETE') return { kind: 'workspace-delete', workspaceRef };
    return null;
  }
  if (parts.length === 6 && parts[5] === 'boards' && method === 'POST') return { kind: 'board-create', workspaceRef };
  if (parts.length < 7 || parts[5] !== 'boards') return null;
  const boardRef = segment(parts[6] ?? '');
  if (!boardRef) return null;
  if (parts.length === 7) {
    if (method === 'PATCH') return { kind: 'board-update', workspaceRef, boardRef };
    if (method === 'DELETE') return { kind: 'board-delete', workspaceRef, boardRef };
    return null;
  }
  if (parts.length === 8 && parts[7] === 'role-permissions' && method === 'PUT') {
    return { kind: 'permissions-update', workspaceRef, boardRef };
  }
  if (parts.length === 8 && parts[7] === 'invites' && method === 'POST') {
    return { kind: 'invite-create', workspaceRef, boardRef };
  }
  if (parts.length === 8 && parts[7] === 'transfer:preview' && method === 'POST') {
    return { kind: 'board-transfer-preview', workspaceRef, boardRef };
  }
  if (parts.length === 8 && parts[7] === 'transfer' && method === 'POST') {
    return { kind: 'board-transfer', workspaceRef, boardRef };
  }
  const itemRef = segment(parts[8] ?? '');
  if (!itemRef || parts.length !== 9) return null;
  if (parts[7] === 'members') {
    if (method === 'PUT') return { kind: 'member-upsert', workspaceRef, boardRef, itemRef };
    if (method === 'DELETE') return { kind: 'member-delete', workspaceRef, boardRef, itemRef };
  }
  if (parts[7] === 'invites' && method === 'DELETE') {
    return { kind: 'invite-revoke', workspaceRef, boardRef, itemRef };
  }
  return null;
}

function isCollaborationShape(rawUrl: string | undefined): boolean {
  if (rawUrl === '/api/v1/workspaces' || rawUrl === '/api/v1/invites:accept' || rawUrl === '/api/v1/invites:status') return true;
  if (!rawUrl || rawUrl.includes('?') || rawUrl.includes('#') || rawUrl.includes('\\')) return false;
  const parts = rawUrl.split('/');
  if (parts[0] !== '' || parts[1] !== 'api' || parts[2] !== 'v1' || parts[3] !== 'workspaces'
      || !segment(parts[4] ?? '')) return false;
  if (parts.length === 5) return true;
  if (parts[5] !== 'boards') return false;
  if (parts.length === 6) return true;
  if (!segment(parts[6] ?? '')) return false;
  if (parts.length === 7) return true;
  if (!['members', 'role-permissions', 'invites', 'transfer:preview', 'transfer'].includes(parts[7] ?? '')) return false;
  return parts.length === 8 || (parts.length === 9 && Boolean(segment(parts[8] ?? '')));
}

function errorResult(error: unknown, requestId: string): CollaborationWriteHttpResult {
  const kernelError = asKernelError(error);
  return {
    matched: true,
    status: kernelError.httpStatus,
    body: { error: {
      code: kernelError.code,
      requestId,
      retryable: kernelError.httpStatus === 429 || kernelError.httpStatus >= 500,
    } },
  };
}

export function createCollaborationWriteHttpDispatcher(
  config: RuntimeConfig,
  database: RuntimeDatabase,
  resolveActor?: TrustedSessionActorResolver,
  repository = new CollaborationWriteRepository(),
  publishExternal?: ExternalInvitationPublisher,
) {
  return async (request: IncomingMessage, requestId: string): Promise<CollaborationWriteHttpResult> => {
    if (request.method === 'GET' || request.method === 'HEAD') return { matched: false };
    const operation = operationFor(request.url, request.method);
    if (!operation) {
      return isCollaborationShape(request.url)
        ? { matched: true, status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED', requestId, retryable: false } } }
        : { matched: false };
    }
    if (!resolveActor) {
      request.resume();
      return { matched: true, status: 404, body: { error: { code: 'ENDPOINT_UNAVAILABLE', requestId, retryable: false } } };
    }
    if (!isSameOriginWrite(request)) {
      request.resume();
      return { matched: true, status: 403, body: { error: { code: 'ACCESS_DENIED', requestId, retryable: false } } };
    }
    try {
      const actor = await resolveActor(request);
      assertExpectedActor(request, actor);
      const body = request.method === 'DELETE' ? {} : await readJsonBody(request);
      const inbox = operation.kind.startsWith('inbox');
      const inboxId = inbox && operation.kind !== 'inbox' ? body.id : undefined;
      if (inbox && (Object.keys(body).length !== (operation.kind === 'inbox' ? 0 : 1)
        || (operation.kind !== 'inbox' && typeof inboxId !== 'string'))) {
        throw new KernelError('DOMAIN_DATA_INVALID', 'Invalid inbox request', 400);
      }
      const id = typeof inboxId === 'string' ? inboxId : undefined;
      if ((inbox || operation.kind === 'invite-letter' || operation.kind === 'invite-accept' || operation.kind === 'invite-status') && config.env === 'managed' && !actor.principalKind) {
        throw new KernelError('IDENTITY_INVALID', 'Recipient identity is unavailable', 403);
      }
      if ((operation.kind === 'invite-accept' || operation.kind === 'inbox-accept') && (actor.principalKind || publishExternal)) {
        const invite = await runActorTransaction(database, config, actor,
          port => repository.externalInvitationForRecipient(port, body.token, actor, id));
        if (invite) {
          if (!publishExternal || !actor.googleSubject) {
            throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'External qualification service is unavailable', 503);
          }
          await publishExternal({ action: 'submit', ...invite });
          await publishExternal({ action: 'bind', requestId: invite.requestId, principalId: actor.principalId, googleSubject: actor.googleSubject });
        }
      }
      let handoffs: unknown;
      let withdrawals: string[] = [];
      let notification: Parameters<ExternalInvitationPublisher>[0] | undefined;
      const data = await runActorTransaction(database, config, actor, async (port) => {
        switch (operation.kind) {
          case 'workspace-create': return repository.createWorkspace(port, body as WorkspaceCreateInput);
          case 'workspace-update': return repository.updateWorkspace(port, operation.workspaceRef, body as WorkspaceUpdateInput);
          case 'workspace-delete': return repository.deleteWorkspace(port, operation.workspaceRef);
          case 'board-create': return repository.createBoard(port, operation.workspaceRef, body as BoardCreateInput);
          case 'board-update': return repository.updateBoard(port, operation.workspaceRef, operation.boardRef, body as BoardUpdateInput);
          case 'board-delete': return repository.deleteBoard(port, operation.workspaceRef, operation.boardRef);
          case 'board-transfer-preview': {
            if (typeof body.targetWorkspaceId !== 'string') {
              throw new KernelError('DOMAIN_DATA_INVALID', 'targetWorkspaceId is required', 400);
            }
            return repository.previewBoardTransfer(
              port, operation.workspaceRef, operation.boardRef, body.targetWorkspaceId,
            );
          }
          case 'board-transfer': return repository.moveBoardToWorkspace(
            port, operation.workspaceRef, operation.boardRef, body as unknown as BoardTransferInput,
          );
          case 'member-upsert': {
            if (typeof body.role !== 'string') throw new KernelError('DOMAIN_DATA_INVALID', 'role is required', 400);
            return repository.upsertBoardMember(
              port, operation.workspaceRef, operation.boardRef, operation.itemRef, body.role as CollaborationRole,
            );
          }
          case 'member-delete':
            withdrawals = await repository.removeBoardMember(
              port, operation.workspaceRef, operation.boardRef, operation.itemRef,
            );
            return null;
          case 'permissions-update': {
            if (!Object.prototype.hasOwnProperty.call(body, 'permissions')) {
              throw new KernelError('DOMAIN_DATA_INVALID', 'permissions are required', 400);
            }
            return repository.updateRolePermissions(port, operation.workspaceRef, operation.boardRef, body.permissions);
          }
          case 'invite-create': {
            if (body.external === true && !body.rotate && !publishExternal) {
              throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'External qualification service is unavailable', 503);
            }
            const invite = await repository.createInvite(port, operation.workspaceRef, operation.boardRef, body as unknown as BoardInviteCreate);
            if (body.external === true && !body.rotate) {
              const board = await resolveBoard(port, operation.workspaceRef, operation.boardRef);
              const application: ExternalInvitation = {
                requestId: invite.id, invitationId: invite.id, inviterPrincipalId: actor.principalId,
                boardId: board.id, role: invite.defaultRole, expiresAt: new Date(invite.expiresAt).toISOString(),
                contactEmail: invite.email, company: '', note: '',
              };
              notification = { action: 'submit', ...application };
            }
            return invite;
          }
          case 'invite-revoke':
            if (await repository.revokeInvite(port, operation.workspaceRef, operation.boardRef, operation.itemRef)) {
              notification = { action: 'withdraw', requestId: operation.itemRef };
            }
            return null;
          case 'handoff': return repository.handoff(port,body);
          case 'inbox':
            handoffs = await repository.receivedHandoffs(port);
            return repository.inbox(port, actor);
          case 'inbox-decline':
            if (await repository.decline(port, id!)) notification = {action:'withdraw', requestId:id!};
            return null;
          case 'inbox-status':
          case 'invite-letter': return repository.inviteStatus(port, body.token, id, true);
          case 'invite-status': return repository.inviteStatus(port, body.token);
          case 'inbox-accept':
          case 'invite-accept': return repository.acceptInvite(port, body.token, actor, id);
        }
      });
      // Only committed rows supply request IDs. A missing ACK never restores local access.
      if (withdrawals.length) {
        const pending: string[] = [];
        for (const requestId of withdrawals) {
          try {
            if (!publishExternal) throw new Error('External qualification publisher is unavailable');
            await publishExternal({ action: 'withdraw', requestId });
          } catch { pending.push(requestId); }
        }
        if (pending.length) return { matched: true, status: 200,
          body: { data: null, externalNotificationPending: true, pendingWithdrawals: pending } };
      }
      if (notification) {
        try {
          if (!publishExternal) throw new Error('External qualification publisher is unavailable');
          await publishExternal(notification);
        }
        catch {
          return { matched: true, status: operation.kind === 'invite-create' ? 201 : 200,
            body: { data: data ?? null, externalNotificationPending: true } };
        }
      }
      const created = operation.kind === 'workspace-create' || operation.kind === 'board-create' || operation.kind === 'invite-create';
      return { matched: true, status: created ? 201 : 200, body: { data: data ?? null, ...(handoffs ? {handoffs} : {}) } };
    } catch (error) {
      return errorResult(error, requestId);
    }
  };
}
