import assert from 'node:assert/strict';
import test from 'node:test';
import { readEmployeeLink, hasEmployeeSession } from '../../../server/employeeLinks.js';
import type { ActorQueryPort, ServerActorV1 } from '../../../server/actorTransaction.js';
import type { PoolClient } from 'pg';
import { captureSessionPermissions } from '../../../server/sessionPermissions.js';
import { PROJED_ADMINISTRATION_VERSION, PROJED_ADMINISTRATION_PROFILE, PROJED_ADMINISTRATION_SHA256,
  type ApplicationAdministratorGrant } from '../../../server/applicationAdministration.js';

const identity = { principalId: 'existing-personal-principal', googleSubject: 'immutable-google-subject' };
const row = { contract_version: 'orgmaster.projed-employee-relationship.v1', principal_id: identity.principalId,
  google_subject: identity.googleSubject, employee_id: 'existing-employee', status: 'ACTIVE', revision: '2',relationship_source:'CENTRAL',valid_until:null };
function client(rows: unknown[], available = true) {
  let reads = 0;
  return { query: async (_sql: string, values?: unknown[]) => {
    reads++;
    if (reads === 1) return { rows: [{ available }] };
    assert.deepEqual(values, [identity.principalId, identity.googleSubject]);
    return { rows };
  } } as unknown as PoolClient;
}
test('a verified employee relation retains the immutable personal Principal and Google subject', async () => {
  assert.deepEqual(await readEmployeeLink(client([row]), identity), { ...identity, employeeId: row.employee_id, revision: '2' });
});
test('absent contracts and missing identity pairs fail closed; centrally absent employment confers no employee access', async () => {
  await assert.rejects(readEmployeeLink(client([], false), identity), {code:'IDENTITY_STATE_UNAVAILABLE'});
  await assert.rejects(readEmployeeLink(client([]), identity), {code:'IDENTITY_STATE_UNAVAILABLE'});
  assert.equal(await readEmployeeLink(client([{ ...row, employee_id:null, status: 'NONE',revision:null,relationship_source:null }]), identity), null);
});
test('ambiguous, mismatched and malformed owner records fail closed', async () => {
  for (const rows of [[row, row], [{ ...row, principal_id: 'other' }], [{ ...row, google_subject: 'other' }],
    [{ ...row, contract_version: 'unknown' }], [{ ...row, revision: '0' }], [{ ...row, revision: '9223372036854775808' }],
    [{...row,status:'CONFLICT'}],[{...row,relationship_source:'APP_PROFILE'}],[{...row,valid_until:'invalid'}]]) {
    await assert.rejects(readEmployeeLink(client(rows), identity), { code: 'IDENTITY_STATE_UNAVAILABLE' });
  }
});
test('a published contract transport error cannot downgrade to an unverified grant', async () => {
  const database = { query: async () => { throw new Error('database unavailable'); } } as unknown as PoolClient;
  await assert.rejects(readEmployeeLink(database, identity), /database unavailable/);
});
test('invite acceptance uses a bound Session snapshot, not just a personal actor label', async () => {
  let calls = 0;
  const port = { query: async (_sql: string, values: unknown[]) => { calls++; assert.deepEqual(values.slice(0, 2), [identity.principalId, identity.googleSubject]); assert.equal(values[2], 'a'.repeat(64)); return { rows: [{ allowed: true }] }; } } as unknown as ActorQueryPort;
  const actor = { ...identity, principalKind: 'personal', sessionTokenHash: 'a'.repeat(64) } as ServerActorV1;
  assert.equal(await hasEmployeeSession(port, { ...actor, sessionTokenHash: undefined }), false);
  assert.equal(await hasEmployeeSession(port, actor), true);
  assert.equal(await hasEmployeeSession(port, { ...actor, principalKind: 'employee' }), true);
  assert.equal(calls, 2);
});

test('immutable employee kind does not substitute for central employment, and external revocation still denies an employee',async()=>{
 for(const scenario of ['absent','active','revoked'] as const){
  const database={query:async(sql:string)=>{
   if(sql.includes('to_regprocedure'))return {rows:[{available:true}]};
   if(sql.includes('read_projed_employee_relationship_v1'))return {rows:[scenario==='absent'?{...row,employee_id:null,status:'NONE',revision:null,relationship_source:null}:row]};
   if(sql.includes('FROM projed_core.tenants'))return {rows:[]};
   if(sql.includes('FROM projed_core.projects'))return {rows:[{id:'existing-member-board',workspace_id:'workspace',board_role:'member',inherited_role:null,owns_workspace:false,created_board:false,capabilities:['read_board'],external_invite_id:null,external_revoked_at:scenario==='revoked'?new Date():null}]};
   throw Error('Unexpected central employment query');
  }} as unknown as PoolClient;
  const snapshot=await captureSessionPermissions(database,{...identity,principalKind:'employee'});
  assert.equal(Boolean(snapshot.boards['existing-member-board']),scenario==='active');
 }
});

test('a personal App administrator retains both verified employee linkage and full App authority in one snapshot', async () => {
  const administration: ApplicationAdministratorGrant = { applicationId:'projed',roleCode:'application_system_admin',
    principalId:identity.principalId,employeeId:row.employee_id,grantId:'exact-app-grant',administrationVersion:'12',
    definitionVersion:PROJED_ADMINISTRATION_VERSION,profileId:PROJED_ADMINISTRATION_PROFILE,
    definitionSha256:PROJED_ADMINISTRATION_SHA256,expiresAtMs:Number.MAX_SAFE_INTEGER };
  let primed=false,employeeReads=0;
  const database={query:async(sql:string,values?:unknown[])=>{
    if(sql.includes('set_config')){assert.deepEqual(JSON.parse(values![0] as string).applicationAdministration,administration);primed=true;return {rows:[]};}
    assert.equal(primed,true,'App authority is available before scope capture');
    if(sql.includes('to_regprocedure'))return {rows:[{available:true}]};
    if(sql.includes('read_projed_employee_relationship_v1')){employeeReads++;assert.deepEqual(values,[identity.principalId,identity.googleSubject]);return {rows:[row]};}
    if(sql.includes('FROM projed_core.tenants')){assert.equal(values![1],true);return {rows:[{id:'workspace',role:'admin',capabilities:['read_workspace','create_board']}]};}
    if(sql.includes('FROM projed_core.projects'))return {rows:[{id:'private-board',workspace_id:'workspace',owns_workspace:false,created_board:false,board_role:null,external_invite_id:null}]};
    throw Error('Unexpected permission capture query');
  }} as unknown as PoolClient;
  const snapshot=await captureSessionPermissions(database,{...identity,principalKind:'personal'},administration);
  assert.deepEqual(snapshot.applicationAdministration,administration);
  assert.deepEqual(snapshot.employeeLink,{...identity,employeeId:row.employee_id,revision:'2'});
  const board=snapshot.boards['private-board'];assert.ok(board);
  assert.equal(board.role,'admin');
  assert.ok(board.capabilities.includes('edit_task'));
  assert.ok(board.capabilities.includes('configure_permissions'));
  assert.equal(employeeReads,1);
});


test('invitation lifetime requires both an explicitly qualified actor and the same persisted local mode; bounded source expiry remains required',async()=>{
  const base={...identity,principalKind:'personal',sessionTokenHash:'a'.repeat(64),contextId:'context',localUserId:'user'} as ServerActorV1;
  for(const [policy,mode,qualified] of [[undefined,undefined,false],['local-unbounded',undefined,false],['local-unbounded','solo',true],['local-unbounded','joint',true]] as const){
    let calls=0;
    const port={query:async(sql:string,values:unknown[])=>{
      calls++;assert.equal(values[5],qualified);assert.equal(values[6],mode??null);
      assert.match(sql,/local_session_policy='source-bound' AND session_version IN \(1,2,4\)/);
      assert.match(sql,/session_version=4 AND expires_at_ms IS NULL/);
      assert.match(sql,/expires_at_ms>extract\(epoch FROM clock_timestamp\(\)\)\*1000/);
      assert.match(sql,/\$6::boolean AND session_version=3 AND local_session_policy='local-unbounded'/);
      assert.match(sql,/local_session_mode=\$7::text/);
      assert.match(sql,/revoked_at_ms IS NULL/);
      assert.match(sql,/context_id=\$4::uuid AND local_user_id=\$5::uuid/);
      assert.match(sql,/jsonb_typeof\(permission_snapshot #> '\{employeeLink,validUntilMs\}'\)='number'/);
      assert.doesNotMatch(sql,/FROM (orgmaster_contract|platform_contract)/);
      return {rows:[{allowed:true}]};
    }} as unknown as ActorQueryPort;
    assert.equal(await hasEmployeeSession(port,{...base,localSessionPolicy:policy,localSessionMode:mode}),true);assert.equal(calls,1);
  }
  for(const rows of [[],[{allowed:false}],[{allowed:true},{allowed:true}],[{allowed:'true'}]]){
    const port={query:async()=>({rows})} as unknown as ActorQueryPort;
    assert.equal(await hasEmployeeSession(port,base),false);
  }
});

test('employee name belongs to the active employee and is Chinese', async () => {
  for (const [employee_id, employee_name, expected] of [
    [row.employee_id, '王小明', '王小明'], ['other', '王小明', undefined], [row.employee_id, 'Jed', undefined],
  ]) {
    const responses = [[{available:true, has_name:true}], [row], [{employee_id, employee_name}]];
    const port = {query: async () => ({rows:responses.shift()})} as unknown as PoolClient;
    assert.equal((await readEmployeeLink(port, identity))?.employeeName, expected);
  }
});
