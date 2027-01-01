import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { captureSessionPermissions } from '../../../server/sessionPermissions.js';
import {
  PROJED_ADMINISTRATION_VERSION,PROJED_ADMINISTRATION_PROFILE,PROJED_ADMINISTRATION_SHA256,
  validateApplicationAdministrator,readApplicationAdministrator,
} from '../../../server/applicationAdministration.js';

const identity = {principalId:'principal-admin',employeeId:'employee-admin'};
function grant(now = Date.now()) {
  return {contract_version:'orgmaster.projed-application-administrators.v1',administration_version:'2',
    grant_id:'77833b75-3584-49b2-9b1c-6ae325e3906c',application_id:'projed',principal_id:identity.principalId,
    employee_id:identity.employeeId,role_code:'application_system_admin',subject_kind:'principal',
    basis:'manual',scope_kind:'global',status:'active',valid_from:new Date(now-1000),valid_until:null,
    catalog_version:PROJED_ADMINISTRATION_VERSION,catalog_content_sha256:PROJED_ADMINISTRATION_SHA256,
    stable_role_id:PROJED_ADMINISTRATION_PROFILE,role_definition_hash:PROJED_ADMINISTRATION_SHA256,published_at:new Date(now-1000)};
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key,canonical((value as Record<string,unknown>)[key])]));
  return value;
}

test('an immutable personal Principal resolves its explicit App grant from the typed owner projection',async() => {
  const client={query:async(_sql:string,values:unknown[])=>{
    assert.deepEqual(values,[identity.principalId,null]);return {rows:[grant()]};
  }} as unknown as PoolClient;
  const administration=await readApplicationAdministrator(client,{principalId:identity.principalId,employeeId:null});
  assert.equal(administration?.principalId,identity.principalId);
  assert.equal(administration?.employeeId,identity.employeeId);
  assert.equal(administration?.roleCode,'application_system_admin');
});

test('personal identity without an exact single ProJED projection gains no administration',async() => {
  const read=(rows:unknown[])=>readApplicationAdministrator({query:async()=>({rows})} as unknown as PoolClient,
    {principalId:identity.principalId,employeeId:null});
  assert.equal(await read([]),null);
  for(const rows of [[grant(),grant()],[{...grant(),principal_id:'other'}],[{...grant(),application_id:'ai-pdm'}],
    [{...grant(),employee_id:''}],[{...grant(),status:'revoked'}]])await assert.rejects(read(rows));
});
test('ProJED full-access definition is pinned to its canonical content',() => {
  const source = JSON.parse(readFileSync('config/access-control/projed-administrative-capability-definition.v1.json','utf8'));
  assert.equal(createHash('sha256').update(JSON.stringify(canonical(source))).digest('hex'),PROJED_ADMINISTRATION_SHA256);
  assert.equal(source.allApplicationCapabilities,true);
  assert.deepEqual(source.businessCapabilities,['*']);
  assert.equal(validateApplicationAdministrator(grant(),identity).applicationId,'projed');
});
test('a raw platform label or another app grant cannot replace the effective ProJet projection',() => {
  for (const row of [{...grant(),role_code:'platform_super_admin'},{...grant(),application_id:'ai-pdm'},
    {...grant(),principal_id:'other-person'},{...grant(),employee_id:'other-employee'},
    {...grant(),scope_kind:'workspace'},{...grant(),basis:'inferred'}]) {
    assert.throws(() => validateApplicationAdministrator(row,identity));
  }
});
test('old definitions, disabled and expired grants fail closed',() => {
  for (const row of [{...grant(),status:'revoked'},{...grant(),role_definition_hash:'0'.repeat(64)},
    {...grant(),catalog_version:'old-v1'},{...grant(),valid_until:new Date(Date.now()-1)},
    {...grant(),valid_from:new Date(Date.now()+60000)}]) {
    assert.throws(() => validateApplicationAdministrator(row,identity));
  }
  assert.throws(() => validateApplicationAdministrator(grant(),{...identity,employeeId:null}));
});

test('administrator identity remains bound without conferring private board access',async () => {
  const admin=validateApplicationAdministrator(grant(),identity);
  const actor={principalId:identity.principalId,principalKind:'employee' as const,googleSubject:'verified'};
  let calls=0;
  const client={query:async()=>{calls++;return {rows:[]}}} as unknown as PoolClient;
  for (const invalid of [{...admin,principalId:'other'}, {...admin,expiresAtMs:Date.now()-1}]) {
    await assert.rejects(captureSessionPermissions(client,actor,invalid,'local'),/not current for this actor/);
  }
  assert.equal(calls,0);
  const full=await captureSessionPermissions(client,actor,admin,'local');
  assert.equal(full.applicationAdministration?.grantId,admin.grantId);
  assert.equal(full.applicationAdministration?.expiresAtMs,admin.expiresAtMs);
  assert.ok(!('roleCode' in full.applicationAdministration!));
  assert.deepEqual(full.boards,{});
});
