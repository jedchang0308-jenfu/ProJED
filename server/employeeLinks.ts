import type { PoolClient } from 'pg';
import type { ActorQueryPort, ServerActorV1 } from './actorTransaction.js';
import { KernelError } from './errors.js';

type EmployeeLink = { principalId: string; googleSubject: string; employeeId: string; revision: string };

/** Resolve once at login (and for machine Calendar's current-rights capture).
 * An older owner without the additive contract supplies no employee relation.
 * A published contract that fails or returns inconsistent data fails closed.
 */
export async function readEmployeeLink(client: Pick<PoolClient, 'query'>, identity: { principalId: string; googleSubject: string }): Promise<EmployeeLink | null> {
  const available = await client.query("SELECT to_regprocedure('orgmaster_contract.read_projed_employee_link_v1(text,text)') IS NOT NULL AS available");
  if (available.rows[0]?.available !== true) return null;
  const result = await client.query(`SELECT contract_version,principal_id,google_subject,employee_id,status,revision::text
    FROM orgmaster_contract.read_projed_employee_link_v1($1::text,$2::text)`, [identity.principalId, identity.googleSubject]);
  if (!result.rows.length) return null;
  const row = result.rows[0];
  if (result.rows.length !== 1 || row.contract_version !== 'orgmaster.projed-employee-link.v1'
    || row.principal_id !== identity.principalId || row.google_subject !== identity.googleSubject
    || typeof row.employee_id !== 'string' || !row.employee_id || row.employee_id.length > 255
    || !['ACTIVE', 'INACTIVE'].includes(row.status) || !/^[1-9][0-9]{0,18}$/.test(row.revision)
    || BigInt(row.revision) > 9_223_372_036_854_775_807n) {
    throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'Employee relation cannot be confirmed', 503);
  }
  return row.status === 'ACTIVE' ? { principalId: row.principal_id, googleSubject: row.google_subject,
    employeeId: row.employee_id, revision: row.revision } : null;
}

/** Invite writes use the already captured server Session, never a browser flag
 * or a new upstream admission decision. Relationship changes revoke its guard.
 */
export async function hasEmployeeSession(port: ActorQueryPort, actor?: ServerActorV1): Promise<boolean> {
  if (actor?.principalKind === 'employee') return true;
  if (!actor?.googleSubject || !actor.sessionTokenHash) return false;
  const result = await port.query<{ allowed: boolean }>(`SELECT COALESCE(
    permission_snapshot #>> '{employeeLink,principalId}' = $1
    AND permission_snapshot #>> '{employeeLink,googleSubject}' = $2,false) AS allowed
    FROM projed_core.app_sessions
    WHERE token_hash=$3 AND context_id=$4::uuid AND local_user_id=$5::uuid
      AND identity->>'principalId'=$1 AND revoked_at_ms IS NULL
      AND expires_at_ms>extract(epoch FROM clock_timestamp())*1000`,
  [actor.principalId, actor.googleSubject, actor.sessionTokenHash, actor.contextId, actor.localUserId]);
  return result.rows.length === 1 && result.rows[0]?.allowed === true;
}
