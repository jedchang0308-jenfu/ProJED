import type { PoolClient } from 'pg';
import { PERMISSION_CAPABILITIES } from './domainRead.js';
import { EXTERNAL_QUALIFICATION_VERSION } from './externalBoardInvites.js';
import type { ProducerVerifiedIdentity } from './identityConsumer.js';
import type { ApplicationAdministratorGrant } from './applicationAdministration.js';
import { readEmployeeLink } from './employeeLinks.js';
import { KernelError } from './errors.js';

interface PermissionScope {
  role: string | null;
  capabilities: string[];
}
interface BoardScope extends PermissionScope {
  workspaceId: string;
  inheritedRole: string | null;
  approvedRole?: string;
}

// Human login captures once; machine Calendar reads rebuild current rights.
// Both hold the same app mutex as grants and revocations.
export async function captureSessionPermissions(client: PoolClient, identity: Pick<ProducerVerifiedIdentity, 'principalId' | 'principalKind' | 'googleSubject'>,
  administration?: ApplicationAdministratorGrant | null, authority: 'central' | 'local' = 'central') {
  if (administration) {
    // Keep the grant deadline and renewal checks separate from board access.
    if ((administration.actorPrincipalId ?? administration.principalId) !== identity.principalId
      || !Number.isSafeInteger(administration.expiresAtMs) || administration.expiresAtMs <= Date.now()) {
      throw new KernelError('IDENTITY_INVALID','Application administration is not current for this actor',401);
    }
  }
  const workspaces: Record<string, PermissionScope> = {};
  const boards: Record<string, BoardScope> = {};
  const employeeLink = authority === 'central' ? await readEmployeeLink(client, identity) : null;
  const employeeAccess = authority === 'local' ? identity.principalKind === 'employee' : employeeLink !== null;
  const workspaceRows = await client.query<{ id: string; role: string; capabilities: string[] }>(`
    SELECT tenant.id::text, member.role AS role, ARRAY(
      SELECT capability FROM unnest($1::text[]) capability
       WHERE projed_core.actor_has_workspace_capability_v1(tenant.id, capability)
      UNION ALL SELECT 'write_tags' WHERE projed_core.actor_can_write_tags_v1(tenant.id)
    ) AS capabilities
      FROM projed_core.tenants tenant
      LEFT JOIN projed_core.tenant_members member ON member.tenant_id=tenant.id
       AND member.user_id=projed_core.current_actor_user_id_v1() AND member.status='active'
     WHERE projed_core.actor_has_workspace_capability_v1(tenant.id,'read_workspace')
       AND ($2::boolean OR tenant.owner_id=member.user_id)
  `, [['read_workspace','manage_workspace_settings','manage_workspace_members','create_board',
    'delete_workspace','read_activity','read_audit','write_audit'], employeeAccess]);
  for (const row of workspaceRows.rows) workspaces[row.id] = { role: row.role, capabilities: row.capabilities };

  const boardRows = await client.query<{
    id: string; workspace_id: string; board_role: string | null;
    capabilities: string[]; owns_workspace: boolean; created_board: boolean; external_invite_id: string | null;
    approved_role: string | null; direct_capabilities: string[] | null; approved_capabilities: string[] | null;
    external_revoked_at: Date | null;
  }>(`
    SELECT board.id::text, board.tenant_id::text AS workspace_id, direct.role AS board_role,
           tenant.owner_id=actor.id AS owns_workspace,
           board.created_by=actor.id AS created_board,
           invite.id::text AS external_invite_id, invite.default_role AS approved_role,invite.external_access_revoked_at AS external_revoked_at,
           direct_matrix.capabilities AS direct_capabilities, invite_matrix.capabilities AS approved_capabilities,
           ARRAY(
             SELECT capability FROM unnest($1::text[]) capability
              WHERE capability=ANY(direct_matrix.capabilities)
                AND (capability <> 'manage_board_members' OR direct.role='owner')
                AND projed_core.actor_has_board_capability_v1(board.tenant_id,board.id,capability)
             UNION ALL SELECT 'configure_permissions'
              WHERE direct.role='owner'
                AND projed_core.actor_can_configure_role_permissions_v1(board.tenant_id,board.id)
           ) AS capabilities
      FROM projed_core.projects board JOIN projed_core.tenants tenant ON tenant.id=board.tenant_id
      CROSS JOIN (SELECT projed_core.current_actor_user_id_v1() AS id OFFSET 0) actor
      JOIN projed_core.project_members direct ON direct.project_id=board.id
       AND direct.user_id=actor.id
      JOIN projed_core.tenant_members workspace_member ON workspace_member.tenant_id=board.tenant_id
       AND workspace_member.user_id=actor.id AND workspace_member.status='active'
      LEFT JOIN LATERAL (SELECT candidate.* FROM projed_core.board_invites candidate
       WHERE candidate.project_id=board.id AND candidate.tenant_id=board.tenant_id
        AND candidate.external_recipient_user_id=direct.user_id AND candidate.external_recipient_principal_id=$2
        AND candidate.status='accepted'
       ORDER BY (candidate.external_access_revoked_at IS NULL) DESC,candidate.accepted_at DESC,candidate.id LIMIT 1) invite ON true
      JOIN projed_core.board_role_permissions direct_matrix ON direct_matrix.project_id=board.id AND direct_matrix.role=direct.role
      LEFT JOIN projed_core.board_role_permissions invite_matrix ON invite_matrix.project_id=board.id AND invite_matrix.role=invite.default_role
  `, [[...PERMISSION_CAPABILITIES], identity.principalId]);
  const external = boardRows.rows.filter(row => !row.owns_workspace
    && !row.external_revoked_at && row.external_invite_id && row.approved_role);
  const approved = new Set<typeof external[number]>();
  if (external.length) {
    // One round trip. Correlate by input position, never by board alone.
    // Exactly one matching contract row is required even for repeated IDs.
    const result = await client.query<{position: number}>(`
      SELECT candidate.ordinality::int AS position
      FROM unnest($1::text[], $5::text[], $6::text[]) WITH ORDINALITY
        AS candidate(invitation_id, board_id, role, ordinality)
      WHERE 1 = (
        SELECT count(*) FROM orgmaster_contract.read_projed_external_qualification_v1(candidate.invitation_id, $2::text) q
         WHERE q.contract_version=$3 AND q.invitation_id=candidate.invitation_id
           AND q.principal_id=$2 AND q.google_subject=$4
           AND q.board_id=candidate.board_id AND q.role=candidate.role AND q.status='ACTIVE'
      )
    `, [external.map(row => row.external_invite_id), identity.principalId, EXTERNAL_QUALIFICATION_VERSION,
      identity.googleSubject, external.map(row => row.id), external.map(row => row.approved_role)]);
    for (const {position} of result.rows) approved.add(external[position - 1]!);
  }
  for (const row of boardRows.rows) {
    if (!row.board_role || !row.capabilities.includes('read_board')) continue;
    const ownsBoard = row.board_role === 'owner' && row.created_board;
    if (row.external_revoked_at) continue;
    if (!row.owns_workspace && (row.external_invite_id || !employeeAccess && !ownsBoard)) {
      if (!row.external_invite_id || !row.approved_role) continue;
      if (!approved.has(row)) continue;
      const allowed = row.capabilities.filter(capability => row.direct_capabilities?.includes(capability)
        && row.approved_capabilities?.includes(capability));
      if (!allowed.includes('read_board')) continue;
      boards[row.id] = { workspaceId: row.workspace_id, role: row.board_role, inheritedRole: null,
        approvedRole: row.approved_role, capabilities: allowed };
      continue;
    }
    boards[row.id] = { workspaceId: row.workspace_id, role: row.board_role,
      inheritedRole: null,
      capabilities: row.capabilities };
  }
  return { version: 1, boardAccessPolicy: 2, ...(authority === 'local' && employeeAccess ? {localEmployeePrincipalId:identity.principalId} : {}),
    // Store only the identity continuity fields. Never turn an administrative
    // assignment into an RLS grant, including when triggers rebind this snapshot.
    ...(administration ? {applicationAdministration:{
      grantId: administration.grantId, administrationVersion: administration.administrationVersion,
      definitionSha256: administration.definitionSha256, expiresAtMs: administration.expiresAtMs,
    }} : {}),
    workspaces, boards, ...(employeeLink ? { employeeLink } : {}), visibleWorkspaces: [...new Set([
    ...Object.keys(workspaces), ...Object.values(boards).map(board => board.workspaceId),
  ])] };
}
