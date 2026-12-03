import type { PoolClient } from 'pg';
import {
  readApplicationAdministratorForPrincipal,PROJED_ADMINISTRATION_PROFILE,PROJED_ADMINISTRATION_SHA256,
  PROJED_ADMINISTRATION_VERSION,type ApplicationAdministratorGrant,
} from '../../server/applicationAdministration.js';

/** Resolve current local appointment facts for an already authenticated UUID. */
export async function readLocalCalendarAdministration(client: PoolClient,ownerUserId: string): Promise<ApplicationAdministratorGrant|null> {
  const result = await client.query(`SELECT person.*,guard.revision::text FROM projed_local.people person
    JOIN projed_core.account_authorization_guards guard ON guard.local_user_id=person.local_user_id
    WHERE person.local_user_id=$1 AND guard.active`,[ownerUserId]);
  if (result.rows.length !== 1) return null;
  const row = result.rows[0];
  if (row.source === 'central-test') {
    const grant = await readApplicationAdministratorForPrincipal(client,row.principal_id);
    return grant ? {...grant,actorPrincipalId:row.subject} : null;
  }
  if (row.source !== 'standalone' || row.application_system_admin !== true) return null;
  return {applicationId:'projed',roleCode:'application_system_admin',principalId:row.subject,
    employeeId:row.subject,grantId:row.subject,administrationVersion:row.revision,definitionVersion:PROJED_ADMINISTRATION_VERSION,
    profileId:PROJED_ADMINISTRATION_PROFILE,definitionSha256:PROJED_ADMINISTRATION_SHA256,expiresAtMs:Number.MAX_SAFE_INTEGER};
}
