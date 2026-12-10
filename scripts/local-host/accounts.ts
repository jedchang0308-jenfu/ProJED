import type { Client } from 'pg';
import { DEFAULT_PERMISSIONS } from '../../server/collaborationWrite.js';

export const people = [
  { key: 'admin', label: 'ProJED 測試管理員', id: 'c96c64e0-a303-4c85-99b7-f3c356209901', role: 'owner' },
  { key: 'viewer', label: '唯讀成員', id: 'c96c64e0-a303-4c85-99b7-f3c356209902', role: 'viewer' },
  { key: 'outsider', label: '其他工作區人員', id: 'c96c64e0-a303-4c85-99b7-f3c356209903', role: null },
] as const;

export interface CentralPerson {
  identitySubject: string;
  principalId: string;
  employeeId: string;
  localUserId: string;
  label: string;
  mappingRevision: string;
  authEpoch: number;
  role: 'owner' | 'viewer' | null;
}

export async function seedCentralPeople(client: Client, entries: CentralPerson[], pendingAuthority=false) {
  for (const person of entries) {
    if (!/^[a-zA-Z0-9:._-]{1,255}$/.test(person.identitySubject)
      || !/^[a-zA-Z0-9:._-]{1,255}$/.test(person.principalId)
      || typeof person.employeeId!=='string'||!person.employeeId.trim()||person.employeeId.length>255
      || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(person.localUserId)
      || !/^[1-9][0-9]{0,18}$/.test(person.mappingRevision)
      || !Number.isSafeInteger(person.authEpoch) || person.authEpoch < 0
      || !['owner','viewer',null].includes(person.role)) throw Error('Invalid explicit central account mapping.');
    const subject = 'projed:central-test:' + person.identitySubject;
    const existing = await client.query('SELECT * FROM projed_local.people WHERE subject=$1',[subject]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      if (row.local_user_id !== person.localUserId || row.principal_id !== person.principalId
        || row.identity_subject!==person.identitySubject||(row.employee_id!==null&&row.employee_id!==person.employeeId)
        || (!pendingAuthority&&(row.mapping_revision !== person.mappingRevision || Number(row.auth_epoch) !== person.authEpoch))) {
        throw Error('Central mapping changed. Apply owner revocation before updating its local binding.');
      }
      if(row.employee_id===null){
        if((await client.query("SELECT 1 FROM projed_core.app_sessions WHERE local_user_id=$1 AND identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2') LIMIT 1",[person.localUserId])).rowCount)throw Error('Legacy identity requires an explicit established-binding migration.');
        await client.query('UPDATE projed_local.people SET employee_id=$1 WHERE subject=$2 AND employee_id IS NULL AND authority_bound=false',[person.employeeId,subject]);
      }
      continue;
    }
    await client.query('INSERT INTO projed_core.profiles(id,display_name) VALUES($1,$2)',[person.localUserId,person.label]);
    await client.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES($1,true,1)',[person.localUserId]);
    await client.query(`INSERT INTO projed_local.people(subject,local_user_id,label,source,identity_subject,principal_id,mapping_revision,auth_epoch,employee_id,authority_bound)
      VALUES($1,$2,$3,'central-test',$4,$5,$6,$7,$8,$9)`,
      [subject,person.localUserId,person.label,person.identitySubject,person.principalId,person.mappingRevision,person.authEpoch,person.employeeId,!pendingAuthority]);
    if (person.role) {
      const workspace = '64d753a4-7471-45eb-9ec1-8ba0907755a1', board = '64d753a4-7471-45eb-9ec1-8ba0907755a2';
      await client.query("INSERT INTO projed_core.tenant_members(tenant_id,user_id,role,status) VALUES($1,$2,$3,'active')",[workspace,person.localUserId,person.role]);
      await client.query('INSERT INTO projed_core.project_members(tenant_id,project_id,user_id,role) VALUES($1,$2,$3,$4)',[workspace,board,person.localUserId,person.role]);
      await client.query('INSERT INTO projed_core.actor_scope_access(local_user_id,tenant_id,active,scope_revision) VALUES($1,$2,true,1)',[person.localUserId,workspace]);
    }
  }
}
export async function seedLocalWorkspace(client: Client) {
  const workspace = '64d753a4-7471-45eb-9ec1-8ba0907755a1';
  const board = '64d753a4-7471-45eb-9ec1-8ba0907755a2';
  for (const person of people) {
    await client.query('INSERT INTO projed_core.profiles(id,email,display_name) VALUES($1,$2,$3)',
      [person.id, person.key + '@projed.invalid', person.label]);
    await client.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES($1,true,1)', [person.id]);
    await client.query("INSERT INTO projed_local.people(subject,local_user_id,label,source,application_system_admin) VALUES($1,$2,$3,'standalone',$4)",
      ['projed:standalone:' + person.key, person.id, person.label,person.key === 'admin']);
  }
  await client.query('INSERT INTO projed_core.tenants(id,legacy_workspace_id,title,owner_id) VALUES($1::uuid,$1::uuid::text,$2,$3)',
    [workspace, '開發工作區', people[0].id]);
  await client.query('INSERT INTO projed_core.projects(id,tenant_id,legacy_board_id,title) VALUES($1::uuid,$2,$1::uuid::text,$3)',
    [board, workspace, '共用測試看板']);
  for (const person of people) {
    if (!person.role) continue;
    await client.query("INSERT INTO projed_core.tenant_members(tenant_id,user_id,role,status) VALUES($1,$2,$3,'active')",
      [workspace, person.id, person.role]);
    await client.query('INSERT INTO projed_core.project_members(tenant_id,project_id,user_id,role) VALUES($1,$2,$3,$4)',
      [workspace, board, person.id, person.role]);
    await client.query('INSERT INTO projed_core.actor_scope_access(local_user_id,tenant_id,project_id,active,scope_revision) VALUES($1,$2,NULL,true,1)',
      [person.id, workspace]);
  }
  for (const [role, capabilities] of Object.entries(DEFAULT_PERMISSIONS)) {
    await client.query('INSERT INTO projed_core.board_role_permissions(tenant_id,project_id,role,capabilities) VALUES($1,$2,$3,$4)',
      [workspace, board, role, capabilities]);
  }
  await client.query('INSERT INTO projed_core.resource_revisions(tenant_id,project_id,revision) VALUES($1,NULL,1),($1,$2,1)', [workspace, board]);
}
