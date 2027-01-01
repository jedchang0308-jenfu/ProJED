import { createHash, randomUUID } from 'node:crypto';

import type { ActorQueryPort, ServerActorV1 } from './actorTransaction.js';
import { EXTERNAL_QUALIFICATION_VERSION, requireExternalQualification, type ExternalInvitation } from './externalBoardInvites.js';
import { hasEmployeeSession } from './employeeLinks.js';
import type { DomainBoardInvite } from './collaborationRead.js';
import {
  COLLABORATION_ROLES,
  DomainReadRepository,
  PERMISSION_CAPABILITIES,
  type CollaborationRole,
  type DomainBoardMember,
  type DomainRolePermissionMatrix,
  type DomainWorkspace,
  resolveBoard,
  resolveWorkspace,
} from './domainRead.js';
import { KernelError } from './errors.js';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = new Set<string>(COLLABORATION_ROLES);
const INVITE_ROLES = new Set<CollaborationRole>(['admin', 'project_manager', 'member', 'viewer']);
const CAPABILITIES = new Set<string>(PERMISSION_CAPABILITIES);
const MAX_INVITE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_PERMISSIONS: DomainRolePermissionMatrix = {
  owner: [...PERMISSION_CAPABILITIES],
  admin: [...PERMISSION_CAPABILITIES],
  project_manager: [
    'read_board', 'edit_board_settings', 'move_board_between_workspaces', 'manage_board_members',
    'create_task', 'edit_task', 'move_task', 'delete_task', 'manage_task_reference', 'assign_task',
    'create_dependency', 'delete_dependency', 'read_activity', 'write_activity',
  ],
  member: [
    'read_board', 'create_task', 'edit_task', 'move_task', 'delete_task',
    'manage_task_reference', 'assign_task', 'create_dependency', 'read_activity', 'write_activity',
  ],
  viewer: ['read_board', 'read_activity'],
};

export interface WorkspaceCreateInput { title?: string }
export interface WorkspaceUpdateInput { title?: string; order?: number | null }
export interface BoardCreateInput { title?: string }
export interface BoardUpdateInput { title?: string; order?: number | null }
export interface BoardTransferInput { targetWorkspaceId: string; expectedBoardTitle: string }
export interface BoardTransferPreview {
  blocked: boolean;
  reasons: string[];
  sourceWorkspaceId: string;
  sourceWorkspaceTitle: string | null;
  targetWorkspaceId: string;
  targetWorkspaceTitle: string | null;
  boardId: string;
  boardTitle: string;
  transferLocked: false;
  counts: {
    targetActiveMembers: number;
    preservedMembers: number;
    removedMembers: number;
    tasks: number;
    dependencies: number;
    tagsToMap: number;
    documents: number;
    records: number;
    pendingInvitesToRevoke: number;
    ragDocumentsToResync: number;
    revokedInvites?: number;
    remappedTags?: number;
    ragJobsCreated?: 0;
  };
}
export interface BoardInviteCreate {
  message?: string;
  rotate?: { id: string; version: number };
  external?: boolean;
  email: string;
  tokenHash: string;
  expiresAt: number;
  defaultRole?: CollaborationRole;
}
const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

function invalid(message: string, status = 400): never {
  throw new KernelError('DOMAIN_DATA_INVALID', message, status);
}

function notFound(): never {
  throw new KernelError('RESOURCE_NOT_FOUND', 'Resource is unavailable', 404);
}

function title(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 500) invalid(`${label} is invalid`);
  return value;
}

function finiteOrNull(value: unknown, label: string): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid(`${label} is invalid`);
  return value;
}

function role(value: unknown, invite = false): CollaborationRole {
  if (typeof value !== 'string' || !ROLES.has(value) || (invite && !INVITE_ROLES.has(value as CollaborationRole))) {
    invalid('role is invalid');
  }
  return value as CollaborationRole;
}

function email(value: unknown): string {
  if (typeof value !== 'string') invalid('email is invalid');
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 320 || !EMAIL_RE.test(normalized)) invalid('email is invalid');
  return normalized;
}

function milliseconds(value: string | null): number | undefined {
  if (value === null) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new KernelError('DOMAIN_DATA_INVALID', 'Timestamp is invalid', 503);
  return parsed;
}

function mapInvite(row: {
  link_version: number; external: boolean; id: string; legacy_workspace_id: string; legacy_board_id: string; email: string;
  invited_by: string | null; status: DomainBoardInvite['status']; default_role: CollaborationRole;
  expires_at_ms: string; accepted_at_ms: string | null; revoked_at_ms: string | null;
  created_at_ms: string; updated_at_ms: string;
}): DomainBoardInvite {
  const acceptedAt = milliseconds(row.accepted_at_ms);
  const revokedAt = milliseconds(row.revoked_at_ms);
  return {
    id: row.id,
    workspaceId: row.legacy_workspace_id,
    boardId: row.legacy_board_id,
    email: row.email, linkVersion: row.link_version, external: row.external,
    ...(row.invited_by ? { invitedBy: row.invited_by } : {}),
    status: row.status,
    defaultRole: row.default_role,
    expiresAt: milliseconds(row.expires_at_ms)!,
    ...(acceptedAt === undefined ? {} : { acceptedAt }),
    ...(revokedAt === undefined ? {} : { revokedAt }),
    createdAt: milliseconds(row.created_at_ms)!,
    updatedAt: milliseconds(row.updated_at_ms)!,
  };
}

async function currentProfile(port: ActorQueryPort): Promise<{ id: string; email: string | null; displayName: string | null }> {
  const result = await port.query<{ id: string; email: string | null; display_name: string | null }>(`
    SELECT id::text AS id, email, display_name
      FROM projed_core.profiles
     WHERE id = projed_core.current_actor_user_id_v1()
  `);
  if (result.rows.length !== 1) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
  return {
    id: result.rows[0]!.id,
    email: result.rows[0]!.email,
    displayName: result.rows[0]!.display_name,
  };
}

async function assertWorkspaceCapability(port: ActorQueryPort, tenantId: string, capability: string): Promise<void> {
  const result = await port.query<{ allowed: boolean }>(`
    SELECT projed_core.actor_has_workspace_capability_v1($1::uuid, $2::text) AS allowed
  `, [tenantId, capability]);
  if (result.rows[0]?.allowed !== true) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
}

async function bumpRevision(port: ActorQueryPort, tenantId: string, projectId: string | null): Promise<void> {
  const result = await port.query(`
    UPDATE projed_core.resource_revisions
       SET revision = revision + 1, updated_at = now()
     WHERE tenant_id = $1::uuid AND project_id IS NOT DISTINCT FROM $2::uuid
       AND revision < 9223372036854775807
  `, [tenantId, projectId]);
  if (result.rowCount !== 1) throw new KernelError('DB_BOUNDARY_INVALID', 'Resource revision is unavailable', 503);
}

function validateMatrix(value: unknown): DomainRolePermissionMatrix {
  if (!isRecord(value) || Object.keys(value).length !== COLLABORATION_ROLES.length
      || Object.keys(value).some(key => !ROLES.has(key))) invalid('role permission matrix is invalid');
  const result = {} as DomainRolePermissionMatrix;
  for (const collaborationRole of COLLABORATION_ROLES) {
    const configured = value[collaborationRole];
    if (!Array.isArray(configured) || configured.some(item => typeof item !== 'string' || !CAPABILITIES.has(item))) {
      invalid('role permission matrix is invalid');
    }
    result[collaborationRole] = [...new Set(configured as string[])];
  }
  const owner = new Set(result.owner);
  if (owner.size !== PERMISSION_CAPABILITIES.length || PERMISSION_CAPABILITIES.some(item => !owner.has(item))) {
    invalid('owner permissions are fixed');
  }
  return result;
}

export class CollaborationWriteRepository {
  constructor(private readonly readRepository = new DomainReadRepository()) {}

  async createWorkspace(port: ActorQueryPort, input: WorkspaceCreateInput): Promise<DomainWorkspace> {
    if (!isRecord(input) || Object.keys(input).some(key => key !== 'title')) invalid('workspace input is invalid');
    const profile = await currentProfile(port);
    const id = randomUUID();
    const workspaceTitle = input.title === undefined ? '未命名工作區' : title(input.title, 'workspace title');
    await port.query(`
      INSERT INTO projed_core.tenants(id, legacy_workspace_id, title, owner_id)
      VALUES ($1::uuid, $1, $2, $3::uuid)
    `, [id, workspaceTitle, profile.id]);
    await port.authorizeWorkspaceBootstrap(id);
    await port.query(`
      INSERT INTO projed_core.tenant_members(
        tenant_id, user_id, role, status, member_email, member_display_name
      ) VALUES ($1::uuid, $2::uuid, 'owner', 'active', $3, $4)
    `, [id, profile.id, profile.email, profile.displayName]);
    await port.query(`
      INSERT INTO projed_core.actor_scope_access(local_user_id, tenant_id, project_id, active, scope_revision)
      VALUES ($1::uuid, $2::uuid, NULL, true, 1)
    `, [profile.id, id]);
    await port.query(`
      INSERT INTO projed_core.resource_revisions(tenant_id, project_id) VALUES ($1::uuid, NULL)
    `, [id]);
    const created = (await this.readRepository.listWorkspaces(port)).find(workspace => workspace.id === id);
    if (!created) notFound();
    return created;
  }

  async updateWorkspace(
    port: ActorQueryPort,
    workspaceRef: string,
    updates: WorkspaceUpdateInput,
  ): Promise<DomainWorkspace> {
    if (!isRecord(updates) || Object.keys(updates).some(key => !['title', 'order'].includes(key))) {
      invalid('workspace update is invalid');
    }
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertWorkspaceCapability(port, workspace.id, 'manage_workspace_settings');
    const columns: string[] = [];
    const values: unknown[] = [workspace.id];
    if (hasOwn(updates, 'title')) {
      values.push(title(updates.title, 'workspace title'));
      columns.push(`title = $${values.length}`);
    }
    if (hasOwn(updates, 'order')) {
      values.push(finiteOrNull(updates.order, 'workspace order'));
      columns.push(`sort_order = $${values.length}`);
    }
    if (columns.length) {
      columns.push('updated_at = now()');
      await port.query(`UPDATE projed_core.tenants SET ${columns.join(', ')} WHERE id = $1::uuid`, values);
      await bumpRevision(port, workspace.id, null);
    }
    const result = (await this.readRepository.listWorkspaces(port)).find(item => item.id === workspace.legacyWorkspaceId);
    if (!result) notFound();
    return result;
  }

  async deleteWorkspace(port: ActorQueryPort, workspaceRef: string): Promise<void> {
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertWorkspaceCapability(port, workspace.id, 'delete_workspace');
    const result = await port.query('DELETE FROM projed_core.tenants WHERE id = $1::uuid', [workspace.id]);
    if (result.rowCount !== 1) notFound();
  }

  async createBoard(
    port: ActorQueryPort,
    workspaceRef: string,
    input: BoardCreateInput,
  ): Promise<DomainWorkspace['boards'][number]> {
    if (!isRecord(input) || Object.keys(input).some(key => key !== 'title')) invalid('board input is invalid');
    const workspace = await resolveWorkspace(port, workspaceRef);
    await assertWorkspaceCapability(port, workspace.id, 'create_board');
    const profile = await currentProfile(port);
    const creatorRole: CollaborationRole = 'owner';
    const id = randomUUID();
    const boardTitle = input.title === undefined ? '未命名看板' : title(input.title, 'board title');
    await port.query(`
      INSERT INTO projed_core.projects(id, tenant_id, legacy_board_id, title, sort_order, created_by)
      VALUES ($1::uuid, $2::uuid, $1, $3, $4, $5::uuid)
    `, [id, workspace.id, boardTitle, Date.now(), profile.id]);
    await port.authorizeBoardMutation(workspace.id, id, 'bootstrap');
    for (const collaborationRole of COLLABORATION_ROLES) {
      await port.query(`
        INSERT INTO projed_core.board_role_permissions(tenant_id, project_id, role, capabilities)
        VALUES ($1::uuid, $2::uuid, $3, $4::text[])
      `, [workspace.id, id, collaborationRole, DEFAULT_PERMISSIONS[collaborationRole]]);
    }
    await port.query(`
      INSERT INTO projed_core.project_members(
        tenant_id, project_id, user_id, role, member_email, member_display_name
      ) SELECT $1::uuid, $2::uuid, $3::uuid, $4, $5, $6
        WHERE EXISTS(SELECT 1 FROM projed_core.tenant_members WHERE tenant_id=$1::uuid AND user_id=$3::uuid AND status='active')
    `, [workspace.id, id, profile.id, creatorRole, profile.email, profile.displayName]);
    await port.query(`
      INSERT INTO projed_core.actor_scope_access(local_user_id, tenant_id, project_id, active, scope_revision)
      SELECT $1::uuid, $2::uuid, $3::uuid, true, 1
        WHERE EXISTS(SELECT 1 FROM projed_core.tenant_members WHERE tenant_id=$2::uuid AND user_id=$1::uuid AND status='active')
      ON CONFLICT DO NOTHING
    `, [profile.id, workspace.id, id]);
    await port.query(`
      INSERT INTO projed_core.resource_revisions(tenant_id, project_id) VALUES ($1::uuid, $2::uuid)
    `, [workspace.id, id]);
    await bumpRevision(port, workspace.id, null);
    const result = (await this.readRepository.listWorkspaces(port))
      .find(item => item.id === workspace.legacyWorkspaceId)?.boards.find(board => board.id === id);
    if (!result) notFound();
    return result;
  }

  async updateBoard(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    updates: BoardUpdateInput,
  ): Promise<DomainWorkspace['boards'][number]> {
    if (!isRecord(updates) || Object.keys(updates).some(key => !['title', 'order'].includes(key))) {
      invalid('board update is invalid');
    }
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const columns: string[] = [];
    const values: unknown[] = [board.tenantId, board.id];
    if (hasOwn(updates, 'title')) {
      values.push(title(updates.title, 'board title'));
      columns.push(`title = $${values.length}`);
    }
    if (hasOwn(updates, 'order')) {
      values.push(finiteOrNull(updates.order, 'board order'));
      columns.push(`sort_order = $${values.length}`);
    }
    if (columns.length) {
      columns.push('updated_at = now()');
      const result = await port.query(`
        UPDATE projed_core.projects SET ${columns.join(', ')}
         WHERE tenant_id = $1::uuid AND id = $2::uuid
      `, values);
      if (result.rowCount !== 1) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
      await bumpRevision(port, board.tenantId, board.id);
    }
    const result = (await this.readRepository.listWorkspaces(port))
      .find(item => item.id === board.legacyWorkspaceId)?.boards.find(item => item.id === board.legacyBoardId);
    if (!result) notFound();
    return result;
  }

  async deleteBoard(port: ActorQueryPort, workspaceRef: string, boardRef: string): Promise<void> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'edit-settings');
    const result = await port.query(`
      DELETE FROM projed_core.projects WHERE tenant_id = $1::uuid AND id = $2::uuid
    `, [board.tenantId, board.id]);
    if (result.rowCount !== 1) throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
    await bumpRevision(port, board.tenantId, null);
  }

  async upsertBoardMember(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    userId: string,
    requestedRole: CollaborationRole,
  ): Promise<DomainBoardMember> {
    if (!UUID_RE.test(userId)) invalid('userId is invalid');
    const normalizedRole = role(requestedRole);
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'manage-members');
    const target = await port.query<{
      user_id: string; status: string; member_email: string | null; member_display_name: string | null;
    }>(`
      SELECT user_id::text AS user_id, status, member_email, member_display_name
        FROM projed_core.tenant_members
       WHERE tenant_id = $1::uuid AND user_id = $2::uuid AND status = 'active'
    `, [board.tenantId, userId]);
    if (target.rows.length !== 1) notFound();
    const existing = await port.query<{ role: CollaborationRole }>(`
      SELECT role FROM projed_core.project_members
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND user_id = $3::uuid
    `, [board.tenantId, board.id, userId]);
    if (existing.rows[0]?.role === 'owner' && normalizedRole !== 'owner') {
      throw new KernelError('ACCESS_DENIED', 'Board owner cannot be demoted', 403);
    }
    if (normalizedRole === 'owner' && existing.rows[0]?.role !== 'owner') {
      throw new KernelError('ACCESS_DENIED', 'Membership editing cannot transfer ownership', 403);
    }
    if (existing.rows.length) {
      await port.query(`
        UPDATE projed_core.project_members
           SET role = $4, member_email = $5, member_display_name = $6, updated_at = now()
         WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND user_id = $3::uuid
      `, [board.tenantId, board.id, userId, normalizedRole, target.rows[0]!.member_email, target.rows[0]!.member_display_name]);
    } else {
      await port.query(`
        INSERT INTO projed_core.project_members(
          tenant_id, project_id, user_id, role, member_email, member_display_name
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)
      `, [board.tenantId, board.id, userId, normalizedRole, target.rows[0]!.member_email, target.rows[0]!.member_display_name]);
    }
    await port.query(`
      INSERT INTO projed_core.actor_scope_access(local_user_id, tenant_id, project_id, active, scope_revision)
      VALUES ($1::uuid, $2::uuid, $3::uuid, true, 1)
      ON CONFLICT (local_user_id, tenant_id, project_id) DO UPDATE
        SET active = true,
            scope_revision = projed_core.actor_scope_access.scope_revision + 1,
            updated_at = now()
    `, [userId, board.tenantId, board.id]);
    await bumpRevision(port, board.tenantId, board.id);
    const member = (await this.readRepository.listBoardMembers(port, workspaceRef, boardRef))
      .find(item => item.userId === userId);
    if (!member) notFound();
    return member;
  }

  async removeBoardMember(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    userId: string,
  ): Promise<string[]> {
    if (!UUID_RE.test(userId)) invalid('userId is invalid');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'manage-members');
    const existing = await port.query<{ role: CollaborationRole; self: boolean }>(`
      SELECT role, user_id = projed_core.current_actor_user_id_v1() AS self
        FROM projed_core.project_members
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND user_id = $3::uuid
    `, [board.tenantId, board.id, userId]);
    if (existing.rows.length !== 1) notFound();
    if (existing.rows[0]!.role === 'owner' || existing.rows[0]!.self) {
      throw new KernelError('ACCESS_DENIED', 'Board owner or current actor cannot be removed', 403);
    }
    const result = await port.query(`
      DELETE FROM projed_core.project_members
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND user_id = $3::uuid
    `, [board.tenantId, board.id, userId]);
    if (result.rowCount !== 1) notFound();
    if(await this.handoffReady(port)) await port.query(`
      UPDATE projed_core.board_handoffs SET status='cancelled'
       WHERE project_id=$1 AND recipient_id=$2 AND status='pending'
    `,[board.id,userId]);
    const removedScope = await port.query(`
      UPDATE projed_core.actor_scope_access
         SET active = false, scope_revision = scope_revision + 1, updated_at = clock_timestamp()
       WHERE local_user_id = $3::uuid AND tenant_id = $1::uuid AND project_id = $2::uuid
    `, [board.tenantId, board.id, userId]);
    if (removedScope.rowCount !== 1) throw new KernelError('DB_BOUNDARY_INVALID', 'Board member scope is missing', 503);
    const revoked = await port.query<{ id: string }>(`
      UPDATE projed_core.board_invites SET external_access_revoked_at = clock_timestamp()
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
         AND external_recipient_user_id = $3::uuid AND external_access_revoked_at IS NULL
       RETURNING id::text AS id
    `, [board.tenantId, board.id, userId]);
    await bumpRevision(port, board.tenantId, board.id);
    return revoked.rows.map(row => row.id);
  }

  async updateRolePermissions(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    value: unknown,
  ): Promise<DomainRolePermissionMatrix> {
    const permissions = validateMatrix(value);
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'configure-permissions');
    for (const collaborationRole of COLLABORATION_ROLES) {
      const result = await port.query(`
        UPDATE projed_core.board_role_permissions
           SET capabilities = $4::text[], updated_at = now()
         WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND role = $3
      `, [board.tenantId, board.id, collaborationRole, permissions[collaborationRole]]);
      if (result.rowCount !== 1) throw new KernelError('DB_BOUNDARY_INVALID', 'Board role permissions are incomplete', 503);
    }
    await bumpRevision(port, board.tenantId, board.id);
    return this.readRepository.getBoardRolePermissions(port, workspaceRef, boardRef);
  }

  async createInvite(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    input: BoardInviteCreate,
  ): Promise<DomainBoardInvite> {
    if (!isRecord(input) || Object.keys(input).some(key => !['email', 'tokenHash', 'expiresAt', 'defaultRole', 'external', 'rotate', 'message'].includes(key))
        || (input.external !== undefined && typeof input.external !== 'boolean')) {
      invalid('invite input is invalid');
    }
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'manage-members');
    const normalizedEmail = email(input.email);
    if (input.message !== undefined && (input.rotate !== undefined || typeof input.message !== 'string'
        || input.message.length > 500 || input.message.includes(String.fromCharCode(0)))) invalid('Invalid invitation message');
    const message = input.message?.trim() || null;
    if (input.external) {
      const owner = await port.query(`
        WITH bound AS (SELECT nullif(current_setting('projed.session_permissions',true),'')::jsonb AS permissions)
        SELECT 1 FROM bound WHERE CASE WHEN permissions IS NOT NULL
          THEN permissions->'boards'->($2::uuid)::text->>'role'='owner'
            AND NOT ((permissions->'boards'->($2::uuid)::text) ? 'approvedRole')
          ELSE EXISTS (SELECT 1 FROM projed_core.project_members WHERE tenant_id=$1::uuid
              AND project_id=$2::uuid AND user_id=projed_core.current_actor_user_id_v1() AND role='owner') END
      `, [board.tenantId, board.id]);
      if (!owner.rows.length) throw new KernelError('ACCESS_DENIED', 'External invitations require the resource owner', 403);
    }
    const defaultRole = role(input.defaultRole ?? 'member', true);
    if (!HASH_RE.test(input.tokenHash)) invalid('tokenHash is invalid');
    if (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= Date.now()
        || input.expiresAt > Date.now() + MAX_INVITE_AGE_MS) invalid('expiresAt is invalid');
    if (input.rotate !== undefined) {
      const rotation = input.rotate;
      if (!isRecord(rotation) || !UUID_RE.test(rotation.id) || !Number.isSafeInteger(rotation.version)
          || rotation.version < 0 || rotation.version >= 2147483647) invalid('Invalid link version');
      const changed = await port.query(`
        UPDATE projed_core.board_invites
           SET token_hash=$1, link_version=link_version+1, updated_at=clock_timestamp()
         WHERE id=$2::uuid AND tenant_id=$3::uuid AND project_id=$4::uuid AND email=$5
           AND default_role=$6 AND status='pending' AND expires_at>clock_timestamp()
           AND (external_inviter_principal_id IS NOT NULL)=$7 AND link_version=$8
           AND floor(extract(epoch FROM expires_at)*1000)::bigint=$9 AND token_hash<>$1
      `, [input.tokenHash, rotation.id, board.tenantId, board.id, normalizedEmail, defaultRole,
          input.external === true, rotation.version, input.expiresAt]);
      if (changed.rowCount !== 1) invalid('Invitation changed or expired', 409);
      await bumpRevision(port, board.tenantId, board.id);
      return this.getInvite(port, rotation.id);
    }
    const existing = await port.query(`
      SELECT id FROM projed_core.board_invites
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND email = $3 AND status = 'pending'
    `, [board.tenantId, board.id, normalizedEmail]);
    if (existing.rows.length) invalid('A pending invite already exists', 409);
    const id = randomUUID();
    try {
      await port.query(`
        INSERT INTO projed_core.board_invites(
          id, tenant_id, project_id, legacy_workspace_id, legacy_board_id,
          email, invited_by, status, default_role, token_hash, expires_at, external_inviter_principal_id,
          invitation_sender, invitation_title, invitation_message
        ) VALUES (
          $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, projed_core.current_actor_user_id_v1(),
          'pending', $7, $8, to_timestamp($9::double precision / 1000.0),
          CASE WHEN $10 THEN current_setting('projed.actor_principal_id') END,
          (SELECT display_name FROM projed_core.profiles WHERE id=projed_core.current_actor_user_id_v1()),
          CASE WHEN NOT $10 THEN (SELECT title FROM projed_core.projects WHERE id=$3::uuid) END, $11
        )
      `, [
        id, board.tenantId, board.id, board.legacyWorkspaceId, board.legacyBoardId,
        normalizedEmail, defaultRole, input.tokenHash, input.expiresAt, input.external === true, message,
      ]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') invalid('A pending invite already exists', 409);
      throw error;
    }
    await bumpRevision(port, board.tenantId, board.id);
    return this.getInvite(port, id);
  }

  async revokeInvite(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    inviteId: string,
  ): Promise<boolean> {
    if (!UUID_RE.test(inviteId)) invalid('inviteId is invalid');
    const board = await resolveBoard(port, workspaceRef, boardRef);
    await port.authorizeBoardMutation(board.tenantId, board.id, 'manage-members');
    const result = await port.query<{ external: boolean }>(`
      UPDATE projed_core.board_invites
         SET status = 'revoked', revoked_at = now(), updated_at = now()
       WHERE id = $3::uuid AND tenant_id = $1::uuid AND project_id = $2::uuid AND status = 'pending'
       RETURNING external_inviter_principal_id IS NOT NULL AS external
    `, [board.tenantId, board.id, inviteId]);
    if (result.rowCount !== 1) {
      const revoked = await port.query(`SELECT 1 FROM projed_core.board_invites
        WHERE tenant_id=$1::uuid AND project_id=$2::uuid AND id=$3::uuid
          AND external_inviter_principal_id IS NOT NULL
          AND (status='revoked' OR (status='accepted' AND external_recipient_user_id IS NOT NULL
            AND external_access_revoked_at IS NOT NULL))`, [board.tenantId, board.id, inviteId]);
      if (revoked.rowCount !== 1) notFound();
      return true;
    }
    await bumpRevision(port, board.tenantId, board.id);
    return result.rows[0]!.external;
  }

  private async handoffReady(port: ActorQueryPort) {
    // During a rolling upgrade the prior ledger must still serve ordinary invitations.
    return (await port.query("SELECT to_regclass('projed_core.board_handoffs') IS NOT NULL AS ready")).rows[0]?.ready===true;
  }

  async receivedHandoffs(port: ActorQueryPort) {
    if (!await this.handoffReady(port)) return [];
    return (await port.query(`
      SELECT h.id,p.title,m.member_display_name AS sender,h.keep_access AS "keepAccess",
             p.legacy_board_id AS "boardId",t.legacy_workspace_id AS "workspaceId"
        FROM projed_core.board_handoffs h
        JOIN projed_core.projects p ON p.id=h.project_id
        JOIN projed_core.tenants t ON t.id=p.tenant_id
        JOIN projed_core.project_members m ON m.project_id=p.id AND m.user_id=h.sender_id AND m.role='owner'
        JOIN projed_core.project_members recipient ON recipient.project_id=p.id AND recipient.user_id=h.recipient_id
       WHERE h.status='pending' AND h.recipient_id=projed_core.current_actor_user_id_v1()
       ORDER BY h.created_at,h.id
    `)).rows;
  }

  async handoff(port: ActorQueryPort, body: Record<string,unknown>) {
    const {action,id,workspaceId,boardId,recipientId,keepAccess}=body;
    if (!await this.handoffReady(port)) throw new KernelError('DB_BOUNDARY_INVALID','Handoff not available',503);
    if (action==='offer' || action==='pending') {
      if (typeof workspaceId!=='string' || typeof boardId!=='string') invalid('Missing board');
      const board=await resolveBoard(port,workspaceId,boardId);
      await port.authorizeBoardMutation(board.tenantId,board.id,'manage-members');
      const pending=(await port.query(`SELECT id,recipient_id AS "recipientId",keep_access AS "keepAccess"
        FROM projed_core.board_handoffs WHERE project_id=$1 AND status='pending'
        AND sender_id=projed_core.current_actor_user_id_v1()`,[board.id])).rows[0];
      if(action==='pending' && pending) return {pending,eligible:[]};
      if(pending) invalid('A transfer is pending',409);
      const eligible=(await port.query<{user_id:string}>(`
        SELECT m.user_id
          FROM projed_core.project_members m
          JOIN projed_core.tenant_members t ON t.tenant_id=m.tenant_id AND t.user_id=m.user_id
          JOIN projed_core.board_role_permissions r ON r.project_id=m.project_id AND r.role=m.role
         WHERE m.project_id=$1 AND t.status='active' AND m.role<>'owner'
           AND 'read_board'=ANY(r.capabilities)
           AND (SELECT count(*) FROM projed_core.project_members WHERE project_id=$1 AND role='owner')=1
           AND NOT EXISTS (SELECT FROM projed_core.board_invites i WHERE i.project_id=m.project_id
             AND i.external_recipient_user_id=m.user_id AND i.status='accepted' AND i.external_access_revoked_at IS NULL)
      `,[board.id])).rows.map(row=>row.user_id);
      if(action==='pending') return {pending:null,eligible};
      if(typeof recipientId!=='string'||!UUID_RE.test(recipientId)||typeof keepAccess!=='boolean') invalid('Invalid transfer');
      if(!eligible.includes(recipientId)) invalid('Ineligible recipient',409);
      const result=await port.query(`
        INSERT INTO projed_core.board_handoffs(id,project_id,sender_id,recipient_id,keep_access)
        VALUES ($1,$2,projed_core.current_actor_user_id_v1(),$3,$4)
        ON CONFLICT DO NOTHING RETURNING id,recipient_id AS "recipientId",keep_access AS "keepAccess"
      `,[randomUUID(),board.id,recipientId,keepAccess]);
      if(!result.rowCount) invalid('Ineligible recipient or pending transfer',409);
      return result.rows[0];
    }
    if(typeof id!=='string'||!UUID_RE.test(id)) invalid('Invalid handoff id');
    const status=action==='accept'?'accepted':action==='decline'?'declined':action==='cancel'?'cancelled':null;
    if(!status) invalid('Invalid action');
    const result=await port.query<{project_id:string}>(`
      UPDATE projed_core.board_handoffs SET status=$2
       WHERE id=$1 AND status='pending' AND projed_core.current_actor_user_id_v1()=
         CASE WHEN $2='cancelled' THEN sender_id ELSE recipient_id END
       RETURNING project_id
    `,[id,status]);
    if(!result.rowCount) invalid('Transfer no longer available',409);
    if(status==='accepted') {
      const projectId=result.rows[0]!.project_id;
      const project=(await port.query<{tenant_id:string}>('SELECT tenant_id FROM projed_core.projects WHERE id=$1',[projectId])).rows[0];
      if(!project) notFound();
      await bumpRevision(port,project.tenant_id,projectId);
    }
    return {status};
  }

  async inbox(port: ActorQueryPort, actor?: ServerActorV1) {
    const profile = await currentProfile(port);
    if (!profile.email) return [];
    const rows = await port.query<{
      id:string; sender:string|null; title:string|null; role:string; external:boolean; expires:string; created:string;
      approval?: 'PENDING' | 'ACTIVE';
    }>(`
      SELECT i.id::text, i.invitation_sender AS sender, i.invitation_title AS title,
             floor(extract(epoch FROM i.created_at)*1000)::bigint::text AS created,
             i.default_role AS role, i.external_inviter_principal_id IS NOT NULL AS external,
             floor(extract(epoch FROM i.expires_at)*1000)::bigint::text AS expires
        FROM projed_core.board_invites i
       WHERE i.email=$1 AND i.status='pending' AND i.expires_at>clock_timestamp()
         AND NOT EXISTS (
           SELECT 1 FROM projed_core.actor_scope_access s
            WHERE s.local_user_id=projed_core.current_actor_user_id_v1()
              AND s.tenant_id=i.tenant_id AND s.project_id=i.project_id
              AND NOT s.active AND s.updated_at>=i.created_at)
       ORDER BY i.created_at DESC, i.id
    `, [profile.email.trim().toLowerCase()]);
    // An unbound invitation is still actionable. Only project a waiting state
    // from one matching, bound qualification. Joining always rechecks authority.
    const ids = rows.rows.filter(row => row.external).map(row => row.id);
    if (!actor?.googleSubject || !ids.length) return rows.rows;
    const bound = await port.query<{id:string; status:string}>(`
      SELECT i.id::text AS id, min(q.status) AS status
        FROM projed_core.board_invites i
        CROSS JOIN LATERAL orgmaster_contract.read_projed_external_qualification_v1(i.id::text, $2::text) q
       WHERE i.id = ANY($1::uuid[]) AND i.status='pending'
         AND i.external_inviter_principal_id IS NOT NULL
         AND q.contract_version=$3 AND q.request_id=i.id AND q.invitation_id=i.id::text
         AND q.principal_id=$2 AND q.google_subject=$4
         AND q.board_id=i.project_id::text AND q.role=i.default_role
         AND q.expires_at=i.expires_at AND q.expires_at>clock_timestamp()
       GROUP BY i.id HAVING count(*)=1
    `, [ids,actor.principalId,EXTERNAL_QUALIFICATION_VERSION,actor.googleSubject]);
    const status = new Map(bound.rows.map(item => [item.id,item.status]));
    for (const row of rows.rows) {
      const approval = status.get(row.id);
      if (approval==='PENDING'||approval==='ACTIVE') row.approval=approval;
    }
    return rows.rows.filter(row => !['REJECTED','WITHDRAWN','INACTIVE'].includes(status.get(row.id) ?? ''));
  }

  async decline(port: ActorQueryPort, id: string) {
    const { invite } = await this.lookupInvite(port, undefined, false, id);
    if (invite.status !== 'revoked') {
      const result = await port.query(`
        UPDATE projed_core.board_invites SET status='revoked', revoked_at=now(), updated_at=now()
        WHERE id=$1::uuid AND status='pending' AND expires_at>clock_timestamp()
          AND email=$2
      `, [invite.id, invite.email]);
      if (result.rowCount !== 1) invalid('Invitation changed or expired',409);
    }
    return !!invite.external_inviter_principal_id;
  }

  private async lookupInvite(port: ActorQueryPort, token: unknown, lock: boolean, recordedInviteId?:string) {
    if(recordedInviteId!==undefined&&!UUID_RE.test(recordedInviteId))invalid('Recorded invite is invalid');
    if (recordedInviteId===undefined&&(typeof token !== 'string' || token.length < 16 || token.length > 512)) invalid('invite token is invalid');
    const tokenHash = recordedInviteId===undefined?createHash('sha256').update(token as string).digest('hex'):null;
    const profile = await currentProfile(port);
    if (!profile.email) throw new KernelError('ACCESS_DENIED', 'Verified actor email is required', 403);
    const result = await port.query<{
      id: string; tenant_id: string; project_id: string; email: string; status: DomainBoardInvite['status'];
      invitation_message:string|null; invitation_title:string|null; invitation_sender:string|null;
      default_role: CollaborationRole; expires_at_ms: string; external_inviter_principal_id: string | null;
    }>(`
      SELECT id::text AS id, tenant_id::text AS tenant_id, project_id::text AS project_id,
             email, status, default_role, external_inviter_principal_id,
             invitation_message, invitation_sender, invitation_title,
             floor(extract(epoch FROM expires_at) * 1000)::bigint::text AS expires_at_ms
        FROM projed_core.board_invites invite
       WHERE (invite.token_hash = $1 OR invite.id=$2::uuid)
         AND NOT EXISTS (
           SELECT 1 FROM projed_core.actor_scope_access scope
            WHERE scope.local_user_id = projed_core.current_actor_user_id_v1()
              AND scope.tenant_id = invite.tenant_id AND scope.project_id = invite.project_id
              AND NOT scope.active AND scope.updated_at >= invite.created_at
         )
       ${lock ? 'FOR UPDATE' : ''}
    `, [tokenHash,recordedInviteId??null]);
    if (result.rows.length !== 1) notFound();
    const invite = result.rows[0]!;
    if (invite.email !== profile.email.trim().toLowerCase()) throw new KernelError('ACCESS_DENIED', 'Invite email does not match actor', 403);
    return { invite, profile };
  }

  // Read without an UPDATE lock: recipient RLS allows locking only unexpired pending rows.
  async inviteStatus(port: ActorQueryPort, token: unknown, inboxId?: string, includeLetter = false) {
    const { invite } = await this.lookupInvite(port, token, false, inboxId);
    if (invite.status === 'accepted') {
      const { workspaceId, boardId } = await this.getInvite(port, invite.id);
      return { status: 'accepted', workspaceId, boardId };
    }
    if (invite.status !== 'pending') return { status: invite.status };
    if (Number(invite.expires_at_ms) <= Date.now()) return { status:'expired' };
    if (!includeLetter) return {status:'pending'};
    return { status:'pending', recipientEmail:invite.email, sender:invite.invitation_sender, title:invite.invitation_title,
      message:invite.invitation_message, role:invite.default_role, expires:Number(invite.expires_at_ms) };
  }

  private async pendingInvite(port: ActorQueryPort, token: unknown, recordedInviteId?:string) {
    const { invite, profile } = await this.lookupInvite(port, token, true, recordedInviteId);
    if (invite.status !== 'pending') invalid('Invite is no longer pending', 409);
    if (Number(invite.expires_at_ms) <= Date.now()) invalid('Invite has expired', 409);
    const external: ExternalInvitation | null = invite.external_inviter_principal_id ? {
      requestId: invite.id, invitationId: invite.id, inviterPrincipalId: invite.external_inviter_principal_id,
      boardId: invite.project_id, role: invite.default_role, expiresAt: new Date(Number(invite.expires_at_ms)).toISOString(),
      contactEmail: invite.email, company: '', note: '',
    } : null;
    return { invite, profile, external };
  }

  async externalInvitationForRecipient(port: ActorQueryPort, token: unknown, actor: ServerActorV1, inboxId?: string) {
    const { external } = await this.pendingInvite(port, token, inboxId);
    if (actor.principalKind === 'personal' && !external && !await hasEmployeeSession(port, actor)) {
      throw new KernelError('ACCESS_DENIED', 'Contact the owner for an external invitation', 403);
    }
    return external;
  }

  /** Server-only readback after an owned durable receipt proves the original
   * recipient token was checked. Reuses every current native recipient/status/
   * expiry/revocation predicate without persisting the bearer invitation token. */
  async externalInvitationForRecordedRecipient(port:ActorQueryPort,inviteId:string,actor:ServerActorV1){
    const {external}=await this.pendingInvite(port,undefined,inviteId);
    if(actor.principalKind==='personal'&&!external&&!await hasEmployeeSession(port,actor))
      throw new KernelError('ACCESS_DENIED','Contact the owner for an external invitation',403);
    return external;
  }

  async acceptInvite(port: ActorQueryPort, token: unknown, actor?: ServerActorV1, inboxId?: string): Promise<DomainBoardInvite> {
    const { invite, profile, external } = await this.pendingInvite(port, token, inboxId);
    if (external) {
      if (!actor?.googleSubject) throw new KernelError('ACCESS_DENIED', 'A verified recipient is required', 403);
      await requireExternalQualification(port, actor, external);
    } else if (actor?.principalKind === 'personal' && !await hasEmployeeSession(port, actor)) {
      throw new KernelError('ACCESS_DENIED', 'Contact the owner for an external invitation', 403);
    }
    const memberEmail = invite.email;
    await port.query(`
      INSERT INTO projed_core.tenant_members(
        tenant_id, user_id, role, status, member_email, member_display_name
      ) VALUES ($1::uuid, $2::uuid, 'member', 'active', $3, $4)
      ON CONFLICT (tenant_id, user_id) DO NOTHING
    `, [invite.tenant_id, profile.id, memberEmail, profile.displayName]);
    const activeAnchor = await port.query(`
      SELECT 1 FROM projed_core.tenant_members
       WHERE tenant_id = $1::uuid AND user_id = $2::uuid AND status = 'active'
    `, [invite.tenant_id, profile.id]);
    if (activeAnchor.rows.length !== 1) {
      throw new KernelError('ACCESS_DENIED', 'Workspace membership is unavailable', 403);
    }
    await port.query(`
      INSERT INTO projed_core.project_members(
        tenant_id, project_id, user_id, role, member_email, member_display_name
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)
      ON CONFLICT DO NOTHING
    `, [invite.tenant_id, invite.project_id, profile.id, invite.default_role, memberEmail, profile.displayName]);
    await port.query(`
      INSERT INTO projed_core.actor_scope_access(local_user_id, tenant_id, project_id, active, scope_revision)
      VALUES ($1::uuid, $2::uuid, $3::uuid, true, 1)
      ON CONFLICT (local_user_id, tenant_id, project_id) DO UPDATE
        SET active = true,
            scope_revision = projed_core.actor_scope_access.scope_revision + 1,
            updated_at = now()
    `, [profile.id, invite.tenant_id, invite.project_id]);
    const accepted = await port.query(`
      UPDATE projed_core.board_invites
         SET status = 'accepted', accepted_at = now(), updated_at = now(),
             external_recipient_principal_id = $2,
             external_recipient_user_id = $3::uuid
       WHERE id = $1::uuid AND status = 'pending' AND expires_at > clock_timestamp()
    `, [invite.id, external ? actor!.principalId : null, external ? profile.id : null]);
    if (accepted.rowCount !== 1) invalid('Invite is no longer pending', 409);
    return this.getInvite(port, invite.id);
  }

  async previewBoardTransfer(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    targetWorkspaceRef: string,
  ): Promise<BoardTransferPreview> {
    if (typeof targetWorkspaceRef !== 'string' || targetWorkspaceRef.trim() === '') {
      invalid('targetWorkspaceId is invalid');
    }
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const target = await resolveWorkspace(port, targetWorkspaceRef);
    const identity = await port.query<{
      source_title: string; target_title: string; board_title: string;
      source_manager: boolean; target_admin: boolean;
    }>(`
      SELECT source.title AS source_title, target.title AS target_title, project.title AS board_title,
             projed_core.actor_has_board_capability_v1(
               source.id, project.id, 'move_board_between_workspaces'
             ) AS source_manager,
             projed_core.actor_has_workspace_capability_v1(
               target.id, 'manage_workspace_settings'
             ) AS target_admin
        FROM projed_core.projects project
        JOIN projed_core.tenants source ON source.id = project.tenant_id
        JOIN projed_core.tenants target ON target.id = $3::uuid
       WHERE source.id = $1::uuid AND project.id = $2::uuid
    `, [board.tenantId, board.id, target.id]);
    if (identity.rows.length !== 1) notFound();
    const row = identity.rows[0]!;
    const reasons: string[] = [];
    if (board.tenantId === target.id) reasons.push('source_and_target_are_same');
    if (!row.source_manager) reasons.push('source_project_manager_required');
    if (!row.target_admin) reasons.push('target_workspace_admin_required');

    if (reasons.length > 0) {
      return {
        blocked: true,
        reasons,
        sourceWorkspaceId: board.legacyWorkspaceId,
        sourceWorkspaceTitle: row.source_title,
        targetWorkspaceId: target.legacyWorkspaceId,
        targetWorkspaceTitle: row.target_title,
        boardId: board.legacyBoardId,
        boardTitle: row.board_title,
        transferLocked: false,
        counts: {
          targetActiveMembers: 0, preservedMembers: 0, removedMembers: 0,
          tasks: 0, dependencies: 0, tagsToMap: 0, documents: 0, records: 0,
          pendingInvitesToRevoke: 0, ragDocumentsToResync: 0,
        },
      };
    }

    await port.authorizeBoardTransfer(board.tenantId, board.id, target.id);
    const counts = await port.query<{
      target_active_members: string; preserved_members: string; removed_members: string;
      tasks: string; dependencies: string; tags_to_map: string; records: string; pending_invites: string;
      documents: string; rag_documents: string;
      cross_board_tracking_references: string;
    }>(`
      SELECT
        (SELECT count(*)::text FROM projed_core.tenant_members
          WHERE tenant_id = $3::uuid AND status = 'active') AS target_active_members,
        (SELECT count(*)::text FROM projed_core.project_members member
          WHERE member.tenant_id = $1::uuid AND member.project_id = $2::uuid
            AND EXISTS (SELECT 1 FROM projed_core.tenant_members target_member
              WHERE target_member.tenant_id = $3::uuid AND target_member.user_id = member.user_id
                AND target_member.status = 'active')) AS preserved_members,
        (SELECT count(*)::text FROM projed_core.project_members member
          WHERE member.tenant_id = $1::uuid AND member.project_id = $2::uuid
            AND NOT EXISTS (SELECT 1 FROM projed_core.tenant_members target_member
              WHERE target_member.tenant_id = $3::uuid AND target_member.user_id = member.user_id
                AND target_member.status = 'active')) AS removed_members,
        (SELECT count(*)::text FROM projed_core.wbs_items
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid) AS tasks,
        (SELECT count(*)::text FROM projed_core.wbs_dependencies
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid) AS dependencies,
        (SELECT count(DISTINCT tag_id)::text FROM projed_core.wbs_item_tags
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid) AS tags_to_map,
        (SELECT count(*)::text FROM projed_core.knowledge_records
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid) AS records,
        (SELECT count(*)::text FROM projed_core.documents
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid) AS documents,
        (SELECT count(*)::text FROM projed_core.documents
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND rag_enabled) AS rag_documents,
        (SELECT count(*)::text FROM projed_core.board_invites
          WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND status = 'pending') AS pending_invites,
        (SELECT count(*)::text FROM projed_core.task_tracking_references reference
          WHERE reference.tenant_id = $1::uuid
            AND (reference.task_project_id = $2::uuid OR reference.target_project_id = $2::uuid)
            AND reference.task_project_id <> reference.target_project_id
            AND (
              reference.removed_at IS NULL
              OR EXISTS (
                SELECT 1 FROM projed_core.task_tracking_reference_staging staging
                 WHERE staging.tenant_id = reference.tenant_id
                   AND reference.id = ANY(staging.subtree_ids)
              )
            )) AS cross_board_tracking_references
    `, [board.tenantId, board.id, target.id]);
    const count = counts.rows[0]!;
    return {
      blocked: Number(count.cross_board_tracking_references) > 0,
      reasons: Number(count.cross_board_tracking_references) > 0
        ? ['cross_board_tracking_references_must_be_removed_or_staged_in_same_board']
        : [],
      sourceWorkspaceId: board.legacyWorkspaceId,
      sourceWorkspaceTitle: row.source_title,
      targetWorkspaceId: target.legacyWorkspaceId,
      targetWorkspaceTitle: row.target_title,
      boardId: board.legacyBoardId,
      boardTitle: row.board_title,
      transferLocked: false,
      counts: {
        targetActiveMembers: Number(count.target_active_members),
        preservedMembers: Number(count.preserved_members),
        removedMembers: Number(count.removed_members),
        tasks: Number(count.tasks),
        dependencies: Number(count.dependencies),
        tagsToMap: Number(count.tags_to_map),
        documents: Number(count.documents),
        records: Number(count.records),
        pendingInvitesToRevoke: Number(count.pending_invites),
        ragDocumentsToResync: Number(count.rag_documents),
      },
    };
  }

  async moveBoardToWorkspace(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
    input: BoardTransferInput,
  ): Promise<BoardTransferPreview> {
    if (!isRecord(input) || Object.keys(input).some(key => !['targetWorkspaceId', 'expectedBoardTitle'].includes(key))
        || typeof input.targetWorkspaceId !== 'string' || typeof input.expectedBoardTitle !== 'string') {
      invalid('board transfer input is invalid');
    }
    const preview = await this.previewBoardTransfer(port, workspaceRef, boardRef, input.targetWorkspaceId);
    if (preview.blocked) throw new KernelError('ACCESS_DENIED', 'Board transfer is not authorized', 403);
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const target = await resolveWorkspace(port, input.targetWorkspaceId);
    await port.authorizeBoardTransfer(board.tenantId, board.id, target.id);
    const locked = await port.query<{ title: string }>(`
      SELECT title FROM projed_core.projects
       WHERE tenant_id = $1::uuid AND id = $2::uuid
       FOR UPDATE
    `, [board.tenantId, board.id]);
    if (locked.rows.length !== 1) notFound();
    if (locked.rows[0]!.title !== input.expectedBoardTitle) {
      invalid('Board title confirmation does not match', 409);
    }

    const profile = await currentProfile(port);
    const targetMembership = await port.query<{
      user_id:string;role: CollaborationRole; member_email: string | null; member_display_name: string | null;
    }>(`
      SELECT user_id::text,role, member_email, member_display_name
        FROM projed_core.tenant_members
       WHERE tenant_id = $1::uuid AND user_id = $2::uuid AND status = 'active' AND role IN ('owner','admin')
    `, [target.id, profile.id]);
    if (targetMembership.rows.length !== 1 || !['owner', 'admin'].includes(targetMembership.rows[0]!.role)) {
      throw new KernelError('ACCESS_DENIED', 'Actor is not authorized', 403);
    }

    const assignments = await port.query<{
      item_id: string; tag_id: string; legacy_tag_id: string; name: string; color: string; sort_order: number;
    }>(`
      SELECT assignment.item_id::text AS item_id, tag.id::text AS tag_id,
             tag.legacy_tag_id, tag.name, tag.color, tag.sort_order
        FROM projed_core.wbs_item_tags assignment
        JOIN projed_core.task_tags tag
          ON tag.tenant_id = assignment.tenant_id AND tag.id = assignment.tag_id
       WHERE assignment.tenant_id = $1::uuid AND assignment.project_id = $2::uuid
       ORDER BY tag.sort_order, tag.id, assignment.item_id
    `, [board.tenantId, board.id]);
    const targetTags = await port.query<{
      id: string; legacy_tag_id: string; name: string; color: string;
    }>(`
      SELECT id::text AS id, legacy_tag_id, name, color
        FROM projed_core.task_tags WHERE tenant_id = $1::uuid
    `, [target.id]);
    const targetByLegacy = new Map(targetTags.rows.map(tag => [tag.legacy_tag_id, tag]));
    const targetBySemantic = new Map(targetTags.rows.map(tag => [`${tag.name.toLowerCase()}\u0000${tag.color}`, tag]));
    const usedLegacyIds = new Set(targetTags.rows.map(tag => tag.legacy_tag_id));
    const tagMap = new Map<string, string>();
    for (const sourceTag of new Map(assignments.rows.map(row => [row.tag_id, row])).values()) {
      const semanticKey = `${sourceTag.name.toLowerCase()}\u0000${sourceTag.color}`;
      const exact = targetByLegacy.get(sourceTag.legacy_tag_id);
      const semantic = targetBySemantic.get(semanticKey);
      if (exact && exact.name === sourceTag.name && exact.color === sourceTag.color) {
        tagMap.set(sourceTag.tag_id, exact.id);
        continue;
      }
      if (semantic) {
        tagMap.set(sourceTag.tag_id, semantic.id);
        continue;
      }
      let legacyTagId = sourceTag.legacy_tag_id;
      while (usedLegacyIds.has(legacyTagId)) {
        legacyTagId = `${sourceTag.legacy_tag_id.slice(0, 210)}-moved-${randomUUID().slice(0, 8)}`;
      }
      const targetTagId = randomUUID();
      await port.query(`
        INSERT INTO projed_core.task_tags(id, tenant_id, legacy_tag_id, name, color, sort_order)
        VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)
      `, [targetTagId, target.id, legacyTagId, sourceTag.name, sourceTag.color, sourceTag.sort_order]);
      usedLegacyIds.add(legacyTagId);
      targetBySemantic.set(semanticKey, {
        id: targetTagId, legacy_tag_id: legacyTagId, name: sourceTag.name, color: sourceTag.color,
      });
      tagMap.set(sourceTag.tag_id, targetTagId);
    }

    await port.query(`
      DELETE FROM projed_core.wbs_item_tags
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
    `, [board.tenantId, board.id]);
    await port.query(`
      DELETE FROM projed_core.actor_scope_access access
       WHERE access.tenant_id = $1::uuid AND access.project_id = $2::uuid
         AND NOT EXISTS (SELECT 1 FROM projed_core.tenant_members target_member
           WHERE target_member.tenant_id = $3::uuid AND target_member.user_id = access.local_user_id
             AND target_member.status = 'active')
    `, [board.tenantId, board.id, target.id]);
    await port.query(`
      DELETE FROM projed_core.project_members member
       WHERE member.tenant_id = $1::uuid AND member.project_id = $2::uuid
         AND NOT EXISTS (SELECT 1 FROM projed_core.tenant_members target_member
           WHERE target_member.tenant_id = $3::uuid AND target_member.user_id = member.user_id
             AND target_member.status = 'active')
    `, [board.tenantId, board.id, target.id]);
    const revoked = await port.query(`
      UPDATE projed_core.board_invites
         SET status = 'revoked', revoked_at = now(), updated_at = now()
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid AND status = 'pending'
    `, [board.tenantId, board.id]);
    const transferContext = await port.query<{ source_valid: boolean; target_valid: boolean }>(`
      SELECT projed_core.board_transfer_source_context_valid_v1($1::uuid, $2::uuid) AS source_valid,
             projed_core.board_transfer_target_context_valid_v1($3::uuid, $2::uuid) AS target_valid
    `, [board.tenantId, board.id, target.id]);
    if (!transferContext.rows[0]?.source_valid || !transferContext.rows[0]?.target_valid) {
      throw new KernelError('DB_BOUNDARY_INVALID', 'Board transfer context is unavailable', 503);
    }
    await port.query(`
      DELETE FROM projed_core.task_tracking_references reference
       WHERE reference.tenant_id = $1::uuid
         AND (reference.task_project_id = $2::uuid OR reference.target_project_id = $2::uuid)
         AND reference.task_project_id <> reference.target_project_id
         AND reference.removed_at IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM projed_core.task_tracking_reference_staging staging
            WHERE staging.tenant_id = reference.tenant_id
              AND reference.id = ANY(staging.subtree_ids)
         )
    `, [board.tenantId, board.id]);
    const moved = await (async () => {
      try {
        return await port.query(`
          UPDATE projed_core.projects
             SET tenant_id = $3::uuid, sort_order = extract(epoch FROM clock_timestamp()) * 1000, updated_at = now()
           WHERE tenant_id = $1::uuid AND id = $2::uuid
        `, [board.tenantId, board.id, target.id]);
      } catch (error) {
        if ((error as { code?: string; constraint?: string }).code === '23505'
            && (error as { constraint?: string }).constraint === 'projects_tenant_legacy_uq') {
          invalid('Target workspace already contains this board identifier', 409);
        }
        throw error;
      }
    })();
    if (moved.rowCount !== 1) throw new KernelError('ACCESS_DENIED', 'Board transfer is not authorized', 403);
    await port.query(`
      UPDATE projed_core.board_invites
         SET legacy_workspace_id = $3, updated_at = now()
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
    `, [target.id, board.id, target.legacyWorkspaceId]);

    // A workspace move must not silently grant the target administrator membership.
    const owner = await port.query(`
      SELECT 1 FROM projed_core.project_members
       WHERE tenant_id=$1::uuid AND project_id=$2::uuid AND role='owner'
       LIMIT 1
    `, [target.id, board.id]);
    if (!owner.rows.length) throw new KernelError('ACCESS_DENIED', 'Transfer must retain the board owner', 403);
    await port.query(`
      INSERT INTO projed_core.actor_scope_access(local_user_id, tenant_id, project_id, active, scope_revision)
      VALUES ($1::uuid, $2::uuid, $3::uuid, true, 1)
      ON CONFLICT (local_user_id, tenant_id, project_id) DO UPDATE
        SET active = true, scope_revision = projed_core.actor_scope_access.scope_revision + 1,
            updated_at = now()
    `, [profile.id, target.id, board.id]);
    for (const assignment of assignments.rows) {
      const targetTagId = tagMap.get(assignment.tag_id);
      if (!targetTagId) throw new KernelError('DB_BOUNDARY_INVALID', 'Tag mapping is unavailable', 503);
      await port.query(`
        INSERT INTO projed_core.wbs_item_tags(tenant_id, project_id, item_id, tag_id)
        VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid)
        ON CONFLICT DO NOTHING
      `, [target.id, board.id, assignment.item_id, targetTagId]);
    }

    await port.query(`
      INSERT INTO projed_core.activity_events(
        id, tenant_id, project_id, actor_id, event_type, entity_table, entity_id, entity_ref, payload
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, projed_core.current_actor_user_id_v1(),
        'project_workspace_transferred', 'projects', $3::uuid, $4,
        jsonb_build_object('sourceWorkspaceId', $5::text, 'targetWorkspaceId', $6::text)
      )
    `, [randomUUID(), target.id, board.id, board.legacyBoardId, board.legacyWorkspaceId, target.legacyWorkspaceId]);
    await port.query(`
      INSERT INTO projed_core.audit_logs(
        id, tenant_id, project_id, actor_id, action, entity_table, entity_id, entity_ref, before_data, after_data
      ) VALUES (
        $1::uuid, $2::uuid, NULL, projed_core.current_actor_user_id_v1(),
        'project_workspace_transferred_out', 'projects', $3::uuid, $4,
        jsonb_build_object('workspaceId', $5::text), jsonb_build_object('workspaceId', $6::text)
      ), (
        $7::uuid, $8::uuid, $3::uuid, projed_core.current_actor_user_id_v1(),
        'project_workspace_transferred_in', 'projects', $3::uuid, $4,
        jsonb_build_object('workspaceId', $5::text), jsonb_build_object('workspaceId', $6::text)
      )
    `, [
      randomUUID(), board.tenantId, board.id, board.legacyBoardId,
      board.legacyWorkspaceId, target.legacyWorkspaceId, randomUUID(), target.id,
    ]);
    await bumpRevision(port, board.tenantId, null);
    await bumpRevision(port, target.id, null);
    await bumpRevision(port, target.id, board.id);

    return {
      ...preview,
      sourceWorkspaceTitle: preview.sourceWorkspaceTitle,
      targetWorkspaceId: target.legacyWorkspaceId,
      counts: {
        ...preview.counts,
        revokedInvites: revoked.rowCount ?? 0,
        remappedTags: tagMap.size,
        ragJobsCreated: 0,
      },
    };
  }

  private async getInvite(port: ActorQueryPort, inviteId: string): Promise<DomainBoardInvite> {
    const result = await port.query<{
      link_version: number; external: boolean; id: string; legacy_workspace_id: string; legacy_board_id: string; email: string;
      invited_by: string | null; status: DomainBoardInvite['status']; default_role: CollaborationRole;
      expires_at_ms: string; accepted_at_ms: string | null; revoked_at_ms: string | null;
      created_at_ms: string; updated_at_ms: string;
    }>(`
      SELECT invite.link_version, invite.external_inviter_principal_id IS NOT NULL AS external, invite.id::text AS id, invite.legacy_workspace_id, invite.legacy_board_id,
             invite.email, invite.invited_by::text AS invited_by, invite.status, invite.default_role,
             floor(extract(epoch FROM invite.expires_at) * 1000)::bigint::text AS expires_at_ms,
             CASE WHEN invite.accepted_at IS NULL THEN NULL
               ELSE floor(extract(epoch FROM invite.accepted_at) * 1000)::bigint::text END AS accepted_at_ms,
             CASE WHEN invite.revoked_at IS NULL THEN NULL
               ELSE floor(extract(epoch FROM invite.revoked_at) * 1000)::bigint::text END AS revoked_at_ms,
             floor(extract(epoch FROM invite.created_at) * 1000)::bigint::text AS created_at_ms,
             floor(extract(epoch FROM invite.updated_at) * 1000)::bigint::text AS updated_at_ms
        FROM projed_core.board_invites invite
       WHERE invite.id = $1::uuid
    `, [inviteId]);
    if (result.rows.length !== 1) notFound();
    return mapInvite(result.rows[0]!);
  }
}
