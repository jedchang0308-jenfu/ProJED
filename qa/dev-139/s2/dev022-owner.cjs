const assert = require('node:assert/strict')
const {randomUUID,randomBytes} = require('node:crypto')
const {runActorTransaction} = require('../../../server/actorTransaction.ts')
const {PostgresAppSessionStore} = require('../../../server/postgresAppSessionStore.ts')
const {CURRENT_PRODUCTION_IDENTITY_PINS} = require('../../../server/identityConsumer.ts')
const {readApplicationAdministrator} = require('../../../server/applicationAdministration.ts')
const {PERMISSION_CAPABILITIES} = require('../../../server/domainRead.ts')
const {RecordActivityRepository} = require('../../../server/recordActivity.ts')

module.exports = async function verifyBoard({handle, admin}, client, handoff, entry) {
  assert.equal(handle.targetClass, 'task-owned-local')
  assert.equal(handle.host, '127.0.0.1')
  const [owner,workspace,board] = Array.from({length:3}, () => randomUUID())
  for (const id of [owner]) {
    await admin.query('INSERT INTO projed_core.profiles(id,email,display_name) VALUES($1,$2,$2)',[id,id+'@example.invalid'])
    await admin.query('INSERT INTO projed_core.account_authorization_guards(local_user_id,active,revision) VALUES($1,true,1)',[id])
  }
  await admin.query('INSERT INTO projed_core.tenants(id,legacy_workspace_id,title,owner_id) VALUES($1,$2,$3,$4)',[workspace,workspace,'Other',owner])
  await admin.query("INSERT INTO projed_core.tenant_members(tenant_id,user_id,role,status) VALUES($1,$2,'owner','active')",[workspace,owner])
  await admin.query('INSERT INTO projed_core.projects(id,tenant_id,legacy_board_id,title,created_by) VALUES($1,$2,$3,$4,$5)',[board,workspace,board,'Private',owner])
  const meeting = randomUUID()
  await admin.query('INSERT INTO projed_core.resource_revisions(tenant_id,project_id) VALUES($1,NULL),($1,$2)',[workspace,board])
  const records = new RecordActivityRepository()
  await admin.query(`INSERT INTO projed_core.knowledge_records
    (id,tenant_id,project_id,record_type,title,occurred_at,recorded_by,status,visibility,created_by)
    VALUES ($1,$2,$3,'meeting','Confidential',now(),$4,'draft','private',$4)`,[meeting,workspace,board,owner])
  const database = {checkout: async () => ({client,release(){}})}
  const store = new PostgresAppSessionStore(database,{readApplicationAdministrator})
  const hash = () => randomBytes(32).toString('hex')
  const intent = {tokenHash:hash(),stateHash:hash(),entry,
    publicOrigin:entry==='quick'?'https://projed-quick.example.test':'https://projed.example.test',
    returnPath:'/',oldSessionHash:null,codeVerifier:randomBytes(32).toString('base64url'),
    status:'pending',claimHash:null,completedSessionHash:null,expiresAtMs:Date.now()+300000}
  const claimHash = hash()
  await store.begin(intent)
  await store.claim(intent.tokenHash,intent.stateHash,claimHash,Date.now())
  const identity = {...handoff.identity,contractVersion:handoff.contractVersion,issuer:handoff.issuer,
    audience:handoff.audience,manifestSha256:CURRENT_PRODUCTION_IDENTITY_PINS[0].manifestSha256,
    mappingRevision:handoff.mappingRevision,authEpoch:handoff.authState.authEpoch,
    authenticatedAtMs:Date.parse(handoff.authentication.authenticatedAt),verifiedEmail:handoff.authentication.email,
    revokedBeforeMs:handoff.authState.revokedBefore?Date.parse(handoff.authState.revokedBefore):null,
    issuedAtMs:Date.parse(handoff.issuedAt),expiresAtMs:Date.parse(handoff.expiresAt),
    currentStateExpiresAtMs:Date.now()+10000,sourceSessionExpiresAtMs:Date.parse(handoff.sourceSessionExpiresAt)}
  const session = await store.complete({tokenHash:intent.tokenHash,stateHash:intent.stateHash,claimHash,
    sessionTokenHash:hash(),contextId:randomUUID(),identity,entry,nowMs:Date.now()})
  const snapshot = (await store.readSession(session.tokenHash)).permissionSnapshot
  assert.deepEqual(snapshot.boards[board]?.capabilities,[...PERMISSION_CAPABILITIES,'configure_permissions'])
  assert.equal(snapshot.workspaces[workspace]?.capabilities.length,9)
  const actor = {principalId:identity.principalId,principalKind:identity.principalKind,entry,
    localUserId:session.localUserId,contextId:session.contextId,sessionTokenHash:session.tokenHash,
    expiresAtMs:session.expiresAtMs,accountGuardRevision:session.accountGuardRevision}
  const config = {env:'disposable',profile:{runtime:{timeouts:{transactionMillis:10000,
    statementMillis:9000,lockMillis:5000,idleInTransactionMillis:10000}}}}
  const withSession = fn => runActorTransaction(database,config,actor,fn)
  await withSession(async client => {
    const result = await client.query("UPDATE projed_core.projects SET title='Revised' WHERE id=$1",[board])
    assert.equal(result.rowCount,1)
    const items = await records.listRecords(client,workspace,board)
    assert.ok(items.some(item=>item.title==='Confidential' && item.visibility==='private'))
    await records.upsertRecord(client,workspace,board,{
      id:meeting,type:'meeting',title:'Revised meeting',content:'Private notes',status:'draft',
      visibility:'private',occurredAt:Date.now(),taskLinks:[],
    })
  })
  await withSession(async client => {
    const result = await client.query("SELECT title,created_by FROM projed_core.projects WHERE id=$1",[board])
    assert.deepEqual(result.rows,[{title:'Revised',created_by:owner}])
    const reloaded = await records.getRecord(client,workspace,board,meeting)
    assert.equal(reloaded.title,'Revised meeting')
    assert.equal(reloaded.createdBy,owner)
    assert.equal(reloaded.recordedBy,owner)
  })
  console.log('ProJet',entry,'non-member board',snapshot.boards[board].capabilities.length,'workspace',snapshot.workspaces[workspace].capabilities.length)
  return () => withSession(port=>records.getRecord(port,workspace,board,meeting))
}
