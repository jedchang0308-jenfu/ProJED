import type { ActorQueryPort } from './actorTransaction.js';
import { KernelError } from './errors.js';

export const COLLABORATION_ROLES = ['owner', 'admin', 'project_manager', 'member', 'viewer'] as const;
export type CollaborationRole = typeof COLLABORATION_ROLES[number];

export const PERMISSION_CAPABILITIES = [
  'read_board', 'edit_board_settings', 'move_board_between_workspaces', 'manage_board_members',
  'create_task', 'edit_task', 'move_task', 'delete_task', 'manage_task_reference', 'assign_task',
  'create_dependency', 'delete_dependency', 'read_activity', 'write_activity', 'read_audit', 'write_audit',
] as const;
export type PermissionCapability = typeof PERMISSION_CAPABILITIES[number];
const PERMISSION_SET = new Set<string>(PERMISSION_CAPABILITIES);
const TASK_NOTE_NODE_TYPES = new Set(['root', 'paragraph', 'heading', 'list', 'listitem', 'link', 'text', 'linebreak']);

export interface WorkspaceIdentity {
  id: string;
  legacyWorkspaceId: string;
}

export interface BoardIdentity {
  id: string;
  legacyBoardId: string;
  tenantId: string;
  legacyWorkspaceId: string;
}

export interface DomainWorkspace {
  id: string;
  title: string;
  boards: Array<{ id: string; title: string; dependencies: []; order?: number; createdAt: number; sessionCapabilities?: string[] }>;
  sessionCapabilities?: string[];
  ownerId?: string;
  order?: number;
  createdAt: number;
}

export interface DomainWorkspaceMember {
  workspaceId: string;
  userId: string;
  role: CollaborationRole;
  status: 'active' | 'invited' | 'suspended';
  profile: { id: string; email: string | null; displayName: string | null };
  createdAt: number;
  updatedAt: number;
}

export interface DomainBoardMember {
  workspaceId: string;
  boardId: string;
  userId: string;
  role: CollaborationRole;
  profile: { id: string; email: string | null; displayName: string | null };
  createdAt: number;
  updatedAt: number;
}

export type DomainRolePermissionMatrix = Record<CollaborationRole, string[]>;

export interface DomainTask {
  id: string;
  storageId: string;
  workspaceId: string;
  boardId: string;
  parentId: string | null;
  title: string;
  detailNotes: unknown[];
  description?: string;
  status: 'todo' | 'in_progress' | 'delayed' | 'completed' | 'unsure' | 'onhold';
  assigneeIds: string[];
  assigneeId?: string;
  collaboratorIds: string[];
  tagIds: string[];
  startDate?: string;
  endDate?: string;
  isDurationLocked?: boolean;
  nodeType?: 'group' | 'milestone' | 'task';
  kanbanStageId?: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  isArchived: boolean;
}

export interface DomainDependency {
  id: string;
  fromId: string;
  fromSide: 'start' | 'end';
  toId: string;
  toSide: 'start' | 'end';
  offset?: number;
}

export interface DomainTaskTag {
  id: string;
  storageId: string;
  workspaceId: string;
  name: string;
  color: 'green' | 'yellow' | 'orange' | 'red' | 'purple' | 'blue' | 'sky' | 'lime' | 'pink' | 'black' | 'gray';
  order: number;
  createdAt: number;
  updatedAt: number;
}

function notFound(): never {
  throw new KernelError('RESOURCE_NOT_FOUND', 'Resource is unavailable', 404);
}

function domainInvalid(message: string): never {
  throw new KernelError('DOMAIN_DATA_INVALID', message, 503);
}

function milliseconds(value: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) domainInvalid('Domain timestamp is invalid');
  return parsed;
}

function optionalNumber(value: number | null): number | undefined {
  return value === null ? undefined : value;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function validTaskNoteNode(value: unknown): boolean {
  const node = record(value);
  if (!node || typeof node.type !== 'string' || !TASK_NOTE_NODE_TYPES.has(node.type)) return false;
  return node.children === undefined
    || (Array.isArray(node.children) && node.children.every(validTaskNoteNode));
}

export function validTaskDetailNotes(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.every((entry) => {
    const note = record(entry);
    if (!note || typeof note.id !== 'string' || typeof note.title !== 'string' || typeof note.content !== 'string') {
      return false;
    }
    if (note.richContent === undefined) return true;
    const richContent = record(note.richContent);
    const editorState = record(richContent?.editorState);
    return richContent?.schema === 'task-note.lexical-v1'
      && validTaskNoteNode(editorState?.root)
      && record(editorState?.root)?.type === 'root';
  });
}

export async function resolveWorkspace(
  port: ActorQueryPort,
  workspaceRef: string,
  requireTenantScope = false,
): Promise<WorkspaceIdentity> {
  const result = await port.query<{ id: string; legacy_workspace_id: string }>(`
    SELECT tenant.id::text AS id, tenant.legacy_workspace_id
      FROM projed_core.tenants tenant
     WHERE (tenant.id::text = $1 OR tenant.legacy_workspace_id = $1)
       AND ($2::boolean = false
         OR projed_core.actor_has_workspace_capability_v1(tenant.id, 'manage_workspace_members'))
     LIMIT 2
  `, [workspaceRef, requireTenantScope]);
  if (result.rows.length !== 1) notFound();
  return { id: result.rows[0]!.id, legacyWorkspaceId: result.rows[0]!.legacy_workspace_id };
}

export async function resolveBoard(port: ActorQueryPort, workspaceRef: string, boardRef: string): Promise<BoardIdentity> {
  const workspace = await resolveWorkspace(port, workspaceRef);
  const result = await port.query<{ id: string; legacy_board_id: string; tenant_id: string }>(`
    SELECT project.id::text AS id, project.legacy_board_id, project.tenant_id::text AS tenant_id
      FROM projed_core.projects project
     WHERE project.tenant_id = $1::uuid
       AND (project.id::text = $2 OR project.legacy_board_id = $2)
     LIMIT 2
  `, [workspace.id, boardRef]);
  if (result.rows.length !== 1) notFound();
  return {
    id: result.rows[0]!.id,
    legacyBoardId: result.rows[0]!.legacy_board_id,
    tenantId: result.rows[0]!.tenant_id,
    legacyWorkspaceId: workspace.legacyWorkspaceId,
  };
}

export class DomainReadRepository {
  async getCurrentBoardAccess(port: ActorQueryPort, workspaceRef: string, boardRef: string) {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const result = await port.query<{
      workspace_role: CollaborationRole | null; board_role: CollaborationRole | null;
      capabilities: string[]; can_configure: boolean; can_invite_external: boolean;
    }>(`
      WITH bound AS (SELECT nullif(current_setting('projed.session_permissions',true),'')::jsonb AS permissions),
      scope AS (SELECT permissions->'workspaces'->$1::text AS workspace, permissions->'boards'->$2::text AS board FROM bound)
      SELECT CASE WHEN projed_core.actor_is_application_admin_v1() THEN 'admin' ELSE workspace->>'role' END AS workspace_role,
             CASE WHEN projed_core.actor_is_application_admin_v1() THEN 'admin' ELSE board->>'role' END AS board_role,
             CASE WHEN projed_core.actor_is_application_admin_v1() THEN $3::text[]
               ELSE ARRAY(SELECT jsonb_array_elements_text(workspace->'capabilities')
                   UNION SELECT jsonb_array_elements_text(board->'capabilities')) END AS capabilities,
             projed_core.actor_is_application_admin_v1() OR (board->'capabilities') ? 'configure_permissions' AS can_configure,
             projed_core.actor_is_application_admin_v1() OR coalesce(workspace->>'role'='owner',false) OR
               (coalesce(board->>'role'='owner',false) AND NOT (board ? 'approvedRole')) AS can_invite_external
        FROM scope WHERE projed_core.actor_is_application_admin_v1()
          OR (board->>'workspaceId'=$1 AND (board->'capabilities') ? 'read_board')
    `, [board.tenantId, board.id,[...PERMISSION_CAPABILITIES,'configure_permissions','write_tags']]);
    const access = result.rows[0];
    if (!access) notFound();
    return {
      workspaceId: board.legacyWorkspaceId, boardId: board.legacyBoardId,
      ...(access.workspace_role && { workspaceRole: access.workspace_role }),
      ...(access.board_role && { boardRole: access.board_role }),
      capabilities: access.capabilities.filter(cap => cap !== 'configure_permissions' && cap !== 'write_tags'),
      canConfigureRolePermissions: access.can_configure,
      canInviteExternal: access.can_invite_external,
    };
  }

  async listWorkspaces(port: ActorQueryPort): Promise<DomainWorkspace[]> {
    const tenants = await port.query<{
      id: string; legacy_workspace_id: string; title: string; owner_id: string | null;
      sort_order: number | null; created_at_ms: string; session_capabilities: string[] | null;
    }>(`
      SELECT id::text AS id, legacy_workspace_id, title, owner_id::text AS owner_id,
             sort_order, floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms,
             CASE WHEN projed_core.actor_is_application_admin_v1() THEN
               to_jsonb(ARRAY['read_workspace','manage_workspace_settings','manage_workspace_members','create_board',
                 'delete_workspace','read_activity','read_audit','write_audit','write_tags']::text[])
               ELSE nullif(current_setting('projed.session_permissions',true),'')::jsonb->'workspaces'->id::text->'capabilities' END AS session_capabilities
        FROM projed_core.tenants
       ORDER BY sort_order NULLS LAST, created_at, id
    `);
    if (tenants.rows.length === 0) return [];
    const projects = await port.query<{
      tenant_id: string; id: string; legacy_board_id: string; title: string;
      sort_order: number | null; created_at_ms: string; session_capabilities: string[] | null;
    }>(`
      SELECT tenant_id::text AS tenant_id, id::text AS id, legacy_board_id, title,
             sort_order, floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms,
             CASE WHEN projed_core.actor_is_application_admin_v1() THEN to_jsonb($1::text[])
               ELSE nullif(current_setting('projed.session_permissions',true),'')::jsonb->'boards'->id::text->'capabilities' END AS session_capabilities
        FROM projed_core.projects
       ORDER BY tenant_id, sort_order NULLS LAST, created_at, id
    `, [[...PERMISSION_CAPABILITIES]]);
    const boardsByTenant = new Map<string, DomainWorkspace['boards']>();
    for (const project of projects.rows) {
      const target = boardsByTenant.get(project.tenant_id) ?? [];
      target.push({
        id: project.legacy_board_id,
        title: project.title,
        ...(project.session_capabilities && { sessionCapabilities: project.session_capabilities.filter(cap => PERMISSION_SET.has(cap)) }),
        dependencies: [],
        ...(optionalNumber(project.sort_order) === undefined ? {} : { order: project.sort_order! }),
        createdAt: milliseconds(project.created_at_ms),
      });
      boardsByTenant.set(project.tenant_id, target);
    }
    return tenants.rows.map(tenant => ({
      id: tenant.legacy_workspace_id,
      title: tenant.title,
      ...(tenant.session_capabilities && { sessionCapabilities: tenant.session_capabilities.filter(cap => cap !== 'write_tags') }),
      boards: boardsByTenant.get(tenant.id) ?? [],
      ...(tenant.owner_id === null ? {} : { ownerId: tenant.owner_id }),
      ...(optionalNumber(tenant.sort_order) === undefined ? {} : { order: tenant.sort_order! }),
      createdAt: milliseconds(tenant.created_at_ms),
    }));
  }

  async listWorkspaceMembers(port: ActorQueryPort, workspaceRef: string): Promise<DomainWorkspaceMember[]> {
    const workspace = await resolveWorkspace(port, workspaceRef, true);
    const result = await port.query<{
      user_id: string; role: CollaborationRole; status: DomainWorkspaceMember['status'];
      member_email: string | null; member_display_name: string | null;
      created_at_ms: string; updated_at_ms: string;
    }>(`
      SELECT user_id::text AS user_id, role, status, member_email, member_display_name,
             floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms,
             floor(extract(epoch FROM updated_at) * 1000)::bigint::text AS updated_at_ms
        FROM projed_core.tenant_members
       WHERE tenant_id = $1::uuid
       ORDER BY created_at, user_id
    `, [workspace.id]);
    return result.rows.map(row => ({
      workspaceId: workspace.legacyWorkspaceId,
      userId: row.user_id,
      role: row.role,
      status: row.status,
      profile: { id: row.user_id, email: row.member_email, displayName: row.member_display_name },
      createdAt: milliseconds(row.created_at_ms),
      updatedAt: milliseconds(row.updated_at_ms),
    }));
  }

  async listBoardMembers(port: ActorQueryPort, workspaceRef: string, boardRef: string): Promise<DomainBoardMember[]> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const result = await port.query<{
      user_id: string; role: CollaborationRole; member_email: string | null; member_display_name: string | null;
      created_at_ms: string; updated_at_ms: string;
    }>(`
      SELECT user_id::text AS user_id, role, member_email, member_display_name,
             floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms,
             floor(extract(epoch FROM updated_at) * 1000)::bigint::text AS updated_at_ms
        FROM projed_core.project_members
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
       ORDER BY created_at, user_id
    `, [board.tenantId, board.id]);
    return result.rows.map(row => ({
      workspaceId: board.legacyWorkspaceId,
      boardId: board.legacyBoardId,
      userId: row.user_id,
      role: row.role,
      profile: { id: row.user_id, email: row.member_email, displayName: row.member_display_name },
      createdAt: milliseconds(row.created_at_ms),
      updatedAt: milliseconds(row.updated_at_ms),
    }));
  }

  async getBoardRolePermissions(
    port: ActorQueryPort,
    workspaceRef: string,
    boardRef: string,
  ): Promise<DomainRolePermissionMatrix> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const result = await port.query<{ role: CollaborationRole; capabilities: string[] }>(`
      SELECT role, capabilities
        FROM projed_core.board_role_permissions
       WHERE tenant_id = $1::uuid AND project_id = $2::uuid
       ORDER BY role
    `, [board.tenantId, board.id]);
    const matrix = Object.fromEntries(COLLABORATION_ROLES.map(role => [role, null])) as Record<CollaborationRole, string[] | null>;
    for (const row of result.rows) {
      if (!COLLABORATION_ROLES.includes(row.role) || matrix[row.role] !== null
          || !Array.isArray(row.capabilities) || row.capabilities.some(capability => !PERMISSION_SET.has(capability))) {
        domainInvalid('Board role permissions are invalid');
      }
      matrix[row.role] = [...new Set(row.capabilities)];
    }
    if (COLLABORATION_ROLES.some(role => matrix[role] === null)) domainInvalid('Board role permissions are incomplete');
    return matrix as DomainRolePermissionMatrix;
  }

  async listTasks(
    port: ActorQueryPort, workspaceRef: string, boardRef: string, taskIds?: readonly string[],
  ): Promise<DomainTask[]> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    return this.readBoardTasks(port, board, taskIds && { by: 'legacy', ids: taskIds });
  }

  // Writes already resolved the board and disambiguated legacy references from UUIDs.
  listTasksByStorageIds(port: ActorQueryPort, board: BoardIdentity, ids: readonly string[]): Promise<DomainTask[]> {
    return this.readBoardTasks(port, board, { by: 'storage', ids });
  }

  // Preserve native workspace, board and task ordering for stable AI cursors.
  // The actor transaction applies RLS to all three relations.
  listOpenBoardTasksForActor(port: ActorQueryPort, actorId: string): Promise<DomainTask[]> {
    return this.readBoardTasks(port, { actorId });
  }

  private async readBoardTasks(
    port: ActorQueryPort, scope: BoardIdentity | { actorId: string }, filter?: { by: 'legacy' | 'storage'; ids: readonly string[] },
  ): Promise<DomainTask[]> {
    const board = 'actorId' in scope ? null : scope;
    const result = await port.query<{
      legacy_workspace_id: string; legacy_board_id: string; storage_id: string; legacy_task_id: string; parent_storage_id: string | null; title: string;
      detail_notes: unknown; description: string | null; status: DomainTask['status']; assignee_ids: string[];
      collaborator_ids: string[]; start_date: string | null; end_date: string | null;
      duration_locked: boolean | null; node_type: DomainTask['nodeType'] | null; kanban_stage_id: string | null;
      sort_order: number; archived: boolean; created_at_ms: string; updated_at_ms: string;
    }>(`
      SELECT ${board ? '' : 'tenant.legacy_workspace_id, project.legacy_board_id,'} item.id::text AS storage_id, item.legacy_task_id,
             item.parent_id::text AS parent_storage_id, item.title, item.detail_notes,
             item.description, item.status, item.assignee_ids::text[], item.collaborator_ids::text[],
             to_char(item.start_date, 'YYYY-MM-DD') AS start_date,
             to_char(item.end_date, 'YYYY-MM-DD') AS end_date,
             item.duration_locked, item.node_type, item.kanban_stage_id, item.sort_order, item.archived,
             floor(extract(epoch FROM item.created_at) * 1000)::bigint::text AS created_at_ms,
             floor(extract(epoch FROM item.updated_at) * 1000)::bigint::text AS updated_at_ms
        FROM projed_core.wbs_items item
       ${board ? 'WHERE item.tenant_id = $1::uuid AND item.project_id = $2::uuid' : `
         JOIN projed_core.projects project ON project.id=item.project_id AND project.tenant_id=item.tenant_id
         JOIN projed_core.tenants tenant ON tenant.id=item.tenant_id
        WHERE $1::uuid = ANY(item.assignee_ids) AND item.status <> 'completed'`}
         ${!filter ? '' : filter.by === 'storage'
           ? 'AND item.id = ANY($3::uuid[])'
           : 'AND item.legacy_task_id = ANY($3::text[])'}
       ORDER BY ${board ? '' : 'tenant.sort_order NULLS LAST, tenant.created_at, tenant.id, project.sort_order NULLS LAST, project.created_at, project.id,'}
                item.sort_order, item.created_at, item.id
    `, 'actorId' in scope ? [scope.actorId] : filter ? [scope.tenantId, scope.id, filter.ids] : [scope.tenantId, scope.id]);
    // Load each RLS-protected relation once. A parent self-join and a
    // correlated tag aggregate amplify authorization work for every item.
    const parents = new Map(result.rows.map(row => [row.storage_id, row.legacy_task_id]));
    const missingParents = [...new Set(result.rows.flatMap(row =>
      row.parent_storage_id && !parents.has(row.parent_storage_id) ? [row.parent_storage_id] : []))];
    if (missingParents.length) {
      const rows = await port.query<{ id: string; legacy_task_id: string }>(`
        SELECT id::text, legacy_task_id FROM projed_core.wbs_items
         WHERE ${board ? 'tenant_id=$1::uuid AND project_id=$2::uuid AND id=ANY($3::uuid[])' : 'id=ANY($1::uuid[])'}
      `, board ? [board.tenantId, board.id, missingParents] : [missingParents]);
      for (const row of rows.rows) parents.set(row.id, row.legacy_task_id);
    }
    const tags = new Map<string, string[]>();
    if (result.rows.length) {
      const rows = await port.query<{ item_id: string; legacy_tag_id: string }>(`
        SELECT assignment.item_id::text, tag.legacy_tag_id
          FROM projed_core.wbs_item_tags assignment
          JOIN projed_core.task_tags tag
            ON tag.tenant_id=assignment.tenant_id AND tag.id=assignment.tag_id
         WHERE assignment.item_id=ANY($1::uuid[])
           ${board ? 'AND assignment.tenant_id=$2::uuid AND assignment.project_id=$3::uuid' : ''}
         ORDER BY assignment.item_id, tag.sort_order, tag.id
      `, [result.rows.map(row => row.storage_id), ...(board ? [board.tenantId, board.id] : [])]);
      for (const row of rows.rows) {
        const values = tags.get(row.item_id) ?? [];
        values.push(row.legacy_tag_id);
        tags.set(row.item_id, values);
      }
    }
    return result.rows.map(row => {
      if (!validTaskDetailNotes(row.detail_notes)) domainInvalid('Task detail notes are invalid');
      return {
        id: row.legacy_task_id,
        storageId: row.storage_id,
        workspaceId: board?.legacyWorkspaceId ?? row.legacy_workspace_id,
        boardId: board?.legacyBoardId ?? row.legacy_board_id,
        parentId: row.parent_storage_id ? parents.get(row.parent_storage_id) ?? null : null,
        title: row.title,
        detailNotes: row.detail_notes,
        ...(row.description === null ? {} : { description: row.description }),
        status: row.status,
        assigneeIds: row.assignee_ids,
        ...(row.assignee_ids[0] ? { assigneeId: row.assignee_ids[0] } : {}),
        collaboratorIds: row.collaborator_ids,
        tagIds: tags.get(row.storage_id) ?? [],
        ...(row.start_date === null ? {} : { startDate: row.start_date }),
        ...(row.end_date === null ? {} : { endDate: row.end_date }),
        ...(row.duration_locked === null ? {} : { isDurationLocked: row.duration_locked }),
        ...(row.node_type === null ? {} : { nodeType: row.node_type }),
        ...(row.kanban_stage_id === null ? {} : { kanbanStageId: row.kanban_stage_id }),
        order: row.sort_order,
        createdAt: milliseconds(row.created_at_ms),
        updatedAt: milliseconds(row.updated_at_ms),
        isArchived: row.archived,
      };
    });
  }

  async listTags(port: ActorQueryPort, workspaceRef: string): Promise<DomainTaskTag[]> {
    const workspace = await resolveWorkspace(port, workspaceRef);
    const result = await port.query<{
      storage_id: string; legacy_tag_id: string; name: string; color: DomainTaskTag['color'];
      sort_order: number; created_at_ms: string; updated_at_ms: string;
    }>(`
      SELECT id::text AS storage_id, legacy_tag_id, name, color, sort_order,
             floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms,
             floor(extract(epoch FROM updated_at) * 1000)::bigint::text AS updated_at_ms
        FROM projed_core.task_tags
       WHERE tenant_id = $1::uuid
       ORDER BY sort_order, id
    `, [workspace.id]);
    return result.rows.map(row => ({
      id: row.legacy_tag_id,
      storageId: row.storage_id,
      workspaceId: workspace.legacyWorkspaceId,
      name: row.name,
      color: row.color,
      order: row.sort_order,
      createdAt: milliseconds(row.created_at_ms),
      updatedAt: milliseconds(row.updated_at_ms),
    }));
  }

  async listDependencies(port: ActorQueryPort, workspaceRef: string, boardRef: string): Promise<DomainDependency[]> {
    const board = await resolveBoard(port, workspaceRef, boardRef);
    const result = await port.query<{
      legacy_dependency_id: string; from_legacy_id: string; from_side: DomainDependency['fromSide'];
      to_legacy_id: string; to_side: DomainDependency['toSide']; offset_value: number | null;
    }>(`
      SELECT dependency.legacy_dependency_id, source.legacy_task_id AS from_legacy_id,
             dependency.from_side, target.legacy_task_id AS to_legacy_id,
             dependency.to_side, dependency.offset_value
        FROM projed_core.wbs_dependencies dependency
        JOIN projed_core.wbs_items source
          ON source.tenant_id = dependency.tenant_id AND source.project_id = dependency.project_id
         AND source.id = dependency.from_id
        JOIN projed_core.wbs_items target
          ON target.tenant_id = dependency.tenant_id AND target.project_id = dependency.project_id
         AND target.id = dependency.to_id
       WHERE dependency.tenant_id = $1::uuid AND dependency.project_id = $2::uuid
       ORDER BY dependency.legacy_dependency_id
    `, [board.tenantId, board.id]);
    return result.rows.map(row => ({
      id: row.legacy_dependency_id,
      fromId: row.from_legacy_id,
      fromSide: row.from_side,
      toId: row.to_legacy_id,
      toSide: row.to_side,
      ...(row.offset_value === null ? {} : { offset: row.offset_value }),
    }));
  }
}
