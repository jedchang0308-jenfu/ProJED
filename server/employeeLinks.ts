import type { PoolClient } from 'pg';
import type { ActorQueryPort, ServerActorV1 } from './actorTransaction.js';
import { KernelError } from './errors.js';

type EmployeeLink = { employeeName?: string; principalId: string; googleSubject: string; employeeId: string; revision: string; validUntilMs?: number };

/** Resolve once at login (and for machine Calendar's current-rights capture).
 * Central employment is authoritative for every immutable Principal kind.
 * Missing contracts, conflicting employment and malformed data fail closed.
 */
export async function readEmployeeLink(client: Pick<PoolClient, 'query'>, identity: { principalId: string; googleSubject: string }): Promise<EmployeeLink | null> {
  const available = await client.query("SELECT to_regprocedure('orgmaster_contract.read_projed_employee_relationship_v1(text,text)') IS NOT NULL AS available, has_function_privilege(to_regprocedure('orgmaster_contract.read_projed_employee_name_v1(text,text)'), 'EXECUTE') AS has_name");
  if (available.rows[0]?.available !== true) throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'Central employment contract is unavailable', 503);
  const result = await client.query(`SELECT contract_version,principal_id,google_subject,employee_id,status,relationship_source,revision::text,valid_until
    FROM orgmaster_contract.read_projed_employee_relationship_v1($1::text,$2::text)`, [identity.principalId, identity.googleSubject]);
  const row = result.rows[0];
  if (result.rows.length !== 1 || row.contract_version !== 'orgmaster.projed-employee-relationship.v1'
    || row.principal_id !== identity.principalId || row.google_subject !== identity.googleSubject
    || !['ACTIVE', 'NONE'].includes(row.status)
    || (row.status === 'ACTIVE'
      ? typeof row.employee_id !== 'string' || !row.employee_id || row.employee_id.length > 255
        || !['CENTRAL','CONFIRMED_LINK'].includes(row.relationship_source)
        || !/^[1-9][0-9]{0,18}$/.test(row.revision) || BigInt(row.revision) > 9_223_372_036_854_775_807n
      : row.employee_id !== null || row.relationship_source !== null || row.revision !== null)
    || row.valid_until !== null && !Number.isFinite(new Date(row.valid_until).getTime())) {
    throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'Employee relation cannot be confirmed', 503);
  }
  const validUntilMs = row.valid_until === null ? undefined : new Date(row.valid_until).getTime();
  let employeeName: string | undefined;
  if (row.status === 'ACTIVE' && available.rows[0]?.has_name === true) {
    const names = await client.query('SELECT employee_id, employee_name FROM orgmaster_contract.read_projed_employee_name_v1($1::text,$2::text)', [identity.principalId, identity.googleSubject]);
    const name = names.rows[0]?.employee_name?.trim();
    if (names.rows.length === 1 && names.rows[0].employee_id === row.employee_id &&
        name && name.length <= 120 && /\p{Script=Han}/u.test(name) && /^[\p{Script=Han}\p{Zs}·・‧]+$/u.test(name)) employeeName = name;
  }
  return row.status === 'ACTIVE' ? { principalId: row.principal_id, googleSubject: row.google_subject,
    ...(employeeName ? {employeeName} : {}), employeeId: row.employee_id, revision: row.revision, ...(validUntilMs === undefined ? {} : {validUntilMs}) } : null;
}

/** Invite writes use the already captured server Session, never a browser flag
 * or a new upstream admission decision. Relationship changes revoke its guard.
 */
export async function hasEmployeeSession(port: ActorQueryPort, actor?: ServerActorV1): Promise<boolean> {
  if (!actor?.principalId || !actor.sessionTokenHash) return false;
  const result = await port.query<{ allowed: boolean }>(`SELECT COALESCE(
    permission_snapshot #>> '{localEmployeePrincipalId}' = $1 OR (
    permission_snapshot #>> '{employeeLink,principalId}' = $1
    AND permission_snapshot #>> '{employeeLink,googleSubject}' = $2
    AND CASE
      WHEN permission_snapshot #> '{employeeLink,validUntilMs}' IS NULL THEN true
      WHEN jsonb_typeof(permission_snapshot #> '{employeeLink,validUntilMs}')='number'
        THEN (permission_snapshot #>> '{employeeLink,validUntilMs}')::numeric>extract(epoch FROM clock_timestamp())*1000
      ELSE false END),false) AS allowed
    FROM projed_core.app_sessions
    WHERE token_hash=$3 AND context_id=$4::uuid AND local_user_id=$5::uuid
      AND identity->>'principalId'=$1 AND revoked_at_ms IS NULL
      AND ((local_session_policy='source-bound' AND session_version IN (1,2,4)
        AND ((session_version=4 AND expires_at_ms IS NULL) OR expires_at_ms>extract(epoch FROM clock_timestamp())*1000)) OR (
        $6::boolean AND session_version=3 AND local_session_policy='local-unbounded'
        AND local_session_mode=$7::text))`,
  [actor.principalId, actor.googleSubject ?? '', actor.sessionTokenHash, actor.contextId, actor.localUserId,
    actor.localSessionPolicy==='local-unbounded'&&(actor.localSessionMode==='solo'||actor.localSessionMode==='joint'),
    actor.localSessionMode??null]);
  return result.rows.length === 1 && result.rows[0]?.allowed === true;
}
