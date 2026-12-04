import type { PoolClient } from 'pg';
import { KernelError } from './errors.js';

export const PROJED_ADMINISTRATION_VERSION = 'projed.administration.2026-12-03.v1';
export const PROJED_ADMINISTRATION_PROFILE = 'projed-full-application-administration';
export const PROJED_ADMINISTRATION_SHA256 = '220d80443398909c4250e4d02e1b19ba7b4c6e03d06d11dd7daba6435a97f35c';
export interface ApplicationAdministratorGrant {
  applicationId: 'projed';
  roleCode: 'application_system_admin';
  principalId: string;
  actorPrincipalId?: string;
  employeeId: string;
  grantId: string;
  administrationVersion: string;
  definitionVersion: typeof PROJED_ADMINISTRATION_VERSION;
  profileId: typeof PROJED_ADMINISTRATION_PROFILE;
  definitionSha256: typeof PROJED_ADMINISTRATION_SHA256;
  expiresAtMs: number;
}
export type ApplicationAdministratorReader = (
  client: PoolClient,
  identity: {principalId:string;employeeId:string|null},
) => Promise<ApplicationAdministratorGrant | null>;

/** Reads only the exact app-scoped owner projection while creating a Session. */
export const readApplicationAdministrator: ApplicationAdministratorReader = async (client, identity) => {
  // A personal Principal remains immutable after an employee link is published.
  // The typed owner projection supplies the grant's Employee binding, as it does
  // for Calendar; a missing/ambiguous projection never confers administration.
  return readAdministratorProjection(client,identity.principalId,identity.employeeId ?? undefined);
};

/** Machine Calendar authority already resolved the current immutable Google/Principal pair. */
export async function readApplicationAdministratorForPrincipal(client: PoolClient,principalId: string) {
  return readAdministratorProjection(client,principalId);
}

async function readAdministratorProjection(client: PoolClient,principalId:string,employeeId?:string) {
  const result = await client.query(`
    SELECT contract_version,administration_version::text,grant_id::text,application_id,principal_id,employee_id,
      role_code,subject_kind,basis,scope_kind,status,valid_from,valid_until,catalog_version,
      catalog_content_sha256,stable_role_id,role_definition_hash,published_at
    FROM orgmaster_contract.v_projed_application_administrators_v1
    WHERE principal_id=$1 AND ($2::text IS NULL OR employee_id=$2) AND application_id='projed'
  `, [principalId,employeeId ?? null]);
  if (result.rows.length === 0) return null;
  if (result.rows.length !== 1) throw new KernelError('IDENTITY_STATE_UNAVAILABLE','Application administration is ambiguous',503);
  return validateApplicationAdministrator(result.rows[0],{principalId,employeeId:employeeId ?? result.rows[0].employee_id});
}

export function validateApplicationAdministrator(
  row: Record<string,unknown>, identity: {principalId:string;employeeId:string|null}, now = Date.now(),
): ApplicationAdministratorGrant {
  const instant = (value: unknown) => value instanceof Date ? value.getTime()
    : typeof value === 'string' ? Date.parse(value) : NaN;
  const starts = instant(row.valid_from), publication = instant(row.published_at);
  const expires = row.valid_until === null ? Number.MAX_SAFE_INTEGER : instant(row.valid_until);
  if (row.contract_version !== 'orgmaster.projed-application-administrators.v1'
    || row.application_id !== 'projed' || row.principal_id !== identity.principalId
    || row.employee_id !== identity.employeeId || typeof identity.employeeId !== 'string' || !identity.employeeId.trim()
    || row.role_code !== 'application_system_admin' || row.subject_kind !== 'principal'
    || row.basis !== 'manual' || row.scope_kind !== 'global' || row.status !== 'active'
    || row.catalog_version !== PROJED_ADMINISTRATION_VERSION || row.stable_role_id !== PROJED_ADMINISTRATION_PROFILE
    || row.catalog_content_sha256 !== PROJED_ADMINISTRATION_SHA256 || row.role_definition_hash !== PROJED_ADMINISTRATION_SHA256
    || typeof row.administration_version !== 'string' || !/^[1-9][0-9]{0,18}$/.test(row.administration_version)
    || BigInt(row.administration_version) > 9223372036854775807n
    || typeof row.grant_id !== 'string' || row.grant_id.length === 0
    || !Number.isSafeInteger(starts) || starts < 0 || starts > now || !Number.isSafeInteger(expires) || expires <= now
    || !Number.isSafeInteger(publication) || publication < 0 || publication > now) {
    throw new KernelError('IDENTITY_CONTRACT_UNAVAILABLE','Application administration definition or identity does not match',503);
  }
  return {applicationId:'projed',roleCode:'application_system_admin',principalId:identity.principalId,
    employeeId:identity.employeeId,grantId:row.grant_id,administrationVersion:row.administration_version,
    definitionVersion:PROJED_ADMINISTRATION_VERSION,profileId:PROJED_ADMINISTRATION_PROFILE,
    definitionSha256:PROJED_ADMINISTRATION_SHA256,expiresAtMs:expires};
}
