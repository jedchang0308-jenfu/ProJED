const assert = require('node:assert/strict')
const {randomUUID} = require('node:crypto')
const {captureSessionPermissions} = require('../../../server/sessionPermissions.ts')
const {readApplicationAdministrator} = require('../../../server/applicationAdministration.ts')
const {PERMISSION_CAPABILITIES} = require('../../../server/domainRead.ts')

module.exports = async function verifyBoard({handle, admin}, client, identity, entry, transaction) {
  assert.equal(handle.targetClass, 'task-owned-local')
  assert.equal(handle.host, '127.0.0.1')
  const [owner,actor,workspace,board] = Array.from({length:4}, () => randomUUID())
  for (const id of [owner,actor]) {
    await admin.query('INSERT INTO projed_core.profiles(id,email,display_name) VALUES($1,$2,$2)',[id,id+'@example.invalid'])
    await admin.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES($1,true,1)',[id])
  }
  await admin.query('INSERT INTO projed_core.tenants(id,legacy_workspace_id,title,owner_id) VALUES($1,$2,$3,$4)',[workspace,workspace,'Other',owner])
  await admin.query("INSERT INTO projed_core.tenant_members(tenant_id,user_id,role,status) VALUES($1,$2,'owner','active')",[workspace,owner])
  await admin.query('INSERT INTO projed_core.projects(id,tenant_id,legacy_board_id,title,created_by) VALUES($1,$2,$3,$4,$5)',[board,workspace,board,'Private',owner])
  const context = async () => client.query(`SELECT set_config('projed.actor_principal_id',$1,true),
    set_config('projed.actor_entry',$2,true),set_config('projed.actor_context_id',$3,true),
    set_config('projed.actor_guard_revision','1',true),set_config('projed.actor_local_user_id',$4,true)`,
    [identity.principalId,entry,randomUUID(),actor])
  const snapshot = await transaction(client,async () => {
    await context()
    const authority = await readApplicationAdministrator(client,identity)
    assert.ok(authority)
    const snapshot = await captureSessionPermissions(client,identity,authority)
    assert.deepEqual(snapshot.boards[board]?.capabilities,[...PERMISSION_CAPABILITIES,'configure_permissions'])
    assert.equal(snapshot.workspaces[workspace]?.capabilities.length,9)
    return snapshot
  })
  const withSession = fn => transaction(client,async () => {
    await context()
    await client.query("SELECT set_config('projed.session_permissions',$1,true)",[JSON.stringify(snapshot)])
    return fn()
  })
  await withSession(async () => {
    const result = await client.query("UPDATE projed_core.projects SET title='Revised' WHERE id=$1",[board])
    assert.equal(result.rowCount,1)
  })
  await withSession(async () => {
    const result = await client.query("SELECT title,created_by FROM projed_core.projects WHERE id=$1",[board])
    assert.deepEqual(result.rows,[{title:'Revised',created_by:owner}])
  })
  console.log('ProJet',entry,'non-member board',snapshot.boards[board].capabilities.length,'workspace',snapshot.workspaces[workspace].capabilities.length)
}
