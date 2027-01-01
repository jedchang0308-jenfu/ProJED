// Disposable same-database contract check. No credentials or endpoints from the environment.
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { applySourceMigrations } from '../../scripts/lib/dev139-apply-migrations.mjs'
import { createExternalInvitationPublisher, createExternalInvitationReceiptReader } from '../../server/externalBoardInvites.ts'

const platform = process.env.DEV023_PLATFORM_QA_ROOT
const org = process.env.DEV023_ORGMASTER_QA_ROOT
assert.ok(isAbsolute(platform) && isAbsolute(org))
const { withExternalDecision } = await import(pathToFileURL(join(org,'scripts/lib/dev075-joint-external.mjs')).href)
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const hash = value => createHash('sha256').update(value).digest('hex')
const read = path => readFileSync(path,'utf8')
let admin
async function install({handle,connect}) {
  assert.equal(handle.targetClass,'task-owned-local')
  assert.equal(handle.host,'127.0.0.1')
  assert.match(handle.databaseName,/^dev014_[a-f0-9]{20}$/)
  admin=handle.client
  const db=(await admin.query('SELECT current_database() db,inet_server_port() port')).rows[0]
  assert.equal(db.db,handle.databaseName)
  assert.equal(db.port,handle.port)
  await admin.query(`CREATE ROLE projed_owner_disposable NOLOGIN;
    CREATE ROLE projed_migrator_disposable LOGIN NOINHERIT;
    CREATE ROLE projed_importer_disposable NOLOGIN;
    GRANT projed_owner_disposable TO projed_migrator_disposable;
    GRANT CREATE ON DATABASE ${db.db} TO projed_owner_disposable;`)
  const migrator=await connect('projed_migrator_disposable')
  const migrations=JSON.parse(read('config/dev-139/s3-read-disposable.profile.json')).migrations.map(({version,path})=>{
    const sql=read(path)
    return {version,sql,checksum:hash(sql)}
  })
  assert.equal(migrations.length,74)
  assert.equal(migrations.at(-1).checksum,'0792b3b265046d0e75dddf851387a6279ca15cc3abac5eca0f36d56014fc9812')
  assert.equal(migrations.at(-2).checksum,'7feacada9deb1ec0dedca5fab8bde4bf9823e47ea35ff4fdc1aac821f1c79cee')
  assert.equal(migrations.at(-3).checksum,'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7')
  await migrator.query("SELECT pg_advisory_lock(hashtextextended('projed:migration:dev139',0))")
  try {
    for(const count of [71,72,72,73,73,74,74]) await applySourceMigrations(migrator,migrations.slice(0,count),'projed_owner_disposable')
  } finally {await migrator.query('SELECT pg_advisory_unlock_all()')}
  await admin.query(`REVOKE CREATE ON DATABASE ${db.db} FROM projed_owner_disposable`)
  await admin.query(read('qa/dev-139/s3/seed.sql'))
  const permissions=await admin.query(`SELECT
    has_table_privilege('jenfu_orgmaster_migrator','projed_contract.v_external_withdrawal_receipts_v1','SELECT') AS consumer,
    has_table_privilege('jenfu_orgmaster_migrator','projed_core.board_invites','SELECT') AS private,
    has_table_privilege('projed_runtime_disposable','projed_contract.v_external_withdrawal_receipts_v1','SELECT') AS runtime,
    has_table_privilege('jenfu_orgmaster_runtime','projed_contract.v_external_withdrawal_receipts_v1','SELECT') AS upstream`)
  assert.deepEqual(permissions.rows,[{consumer:true,private:false,runtime:false,upstream:false}])
}

await withExternalDecision(platform,publicKey.export({type:'spki',format:'pem'}),{install},async decision=>{
  const statuses=[]
  assert.equal(decision.origin,'http://localhost:12123')
  const localOnly=async()=>{throw Error('unexpected cloud identity')}
  const env={PORTAL_AI_ENVIRONMENT:'local',PROJET_EXTERNAL_INVITATION_ORIGIN:decision.origin,
    JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY:privateKey.export({type:'pkcs8',format:'pem'})}
  let dropNext=false
  const publish=createExternalInvitationPublisher(localOnly,async(url,init)=>{
    const response=await fetch(url,init)
    statuses.push(response.status)
    if(dropNext && response.ok){
      dropNext=false
      await response.body?.cancel()
      throw Error('simulated response loss after owner commit')
    }
    return response
  },env)
  const reads=[]
  const readReceipt=createExternalInvitationReceiptReader(localOnly,async(url,init)=>{
    const response=await fetch(url,init)
    reads.push([new URL(url).pathname,response.status])
    return response
  },env)
  const requestId=randomUUID(),boardId='22222222-2222-4222-8222-222222222222'
  const expiresAt=new Date(Date.now()+3600000).toISOString()
  await publish({action:'submit',requestId,invitationId:requestId,inviterPrincipalId:'principal:b',
    boardId,role:'member',expiresAt,contactEmail:'a@example.invalid',company:'',note:''})
  await publish({action:'bind',requestId,principalId:decision.principalId,googleSubject:decision.googleSubject})
  const pending=await decision.read(requestId)
  assert.equal(pending.status,'PENDING')
  await decision.approve(requestId,pending.revision)
  const active=await decision.read(requestId)
  assert.equal(active.status,'ACTIVE')
  assert.equal(active.board_id,boardId)
  // Isolate the commit boundary. Native removal itself is exercised in verify-pg.ts.
  for(const id of [requestId,randomUUID()]){
    await admin.query(`INSERT INTO projed_core.board_invites(id,tenant_id,project_id,legacy_workspace_id,legacy_board_id,
      email,token_hash,status,expires_at,accepted_at,external_inviter_principal_id,external_recipient_principal_id,
      external_recipient_user_id,external_access_revoked_at)
      VALUES($1,'12222222-2222-4222-8222-222222222222',$2,'ws-b','board-shared','a@example.invalid',$3,
        'accepted',$4,now(),'principal:b',$5,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',$6)`,
        [id,boardId,hash(id),expiresAt,decision.principalId,id===requestId?null:new Date()])
  }
  const notification={action:'withdraw',requestId}
  const withdraw=()=>publish(notification)
  const denied=async()=>{
    await assert.rejects(withdraw(),{code:'IDENTITY_STATE_UNAVAILABLE'})
    assert.equal(statuses.at(-1),409)
    assert.deepEqual(await decision.read(requestId),active)
  }
  const revoke=()=>admin.query('UPDATE projed_core.board_invites SET external_access_revoked_at=clock_timestamp() WHERE id=$1',[requestId])
  await denied()
  // A missing consumer grant must not be mistaken for a negative receipt.
  await admin.query('REVOKE SELECT ON projed_contract.v_external_withdrawal_receipts_v1 FROM jenfu_orgmaster_migrator')
  try {
    await assert.rejects(withdraw(),{code:'IDENTITY_STATE_UNAVAILABLE'})
    assert.equal(statuses.at(-1),503)
    assert.deepEqual(await decision.read(requestId),active)
  } finally {
    await admin.query('GRANT SELECT ON projed_contract.v_external_withdrawal_receipts_v1 TO jenfu_orgmaster_migrator')
  }
  await admin.query('BEGIN')
  try {
    assert.equal((await revoke()).rowCount,1)
    await denied()
  } finally {await admin.query('ROLLBACK')}
  await denied()
  assert.equal((await revoke()).rowCount,1)
  assert.deepEqual(await readReceipt(notification),{state:'unknown'})
  dropNext=true
  await assert.rejects(withdraw(),{code:'IDENTITY_STATE_UNAVAILABLE'})
  assert.equal(dropNext,false)
  const ack=await readReceipt(notification)
  assert.equal(ack.state,'received')
  assert.equal(ack.evidenceKind,'irreversible_withdrawal')
  assert.equal(ack.evidenceId,`orgmaster.projed-external-notification:${requestId}:withdraw:${ack.notificationSha256}`)
  assert.deepEqual(await readReceipt({...notification,requestId:randomUUID()}),{state:'unknown'})
  assert.deepEqual(await readReceipt(notification),ack)
  assert.deepEqual(reads,Array(4).fill(['/api/internal/projed-external-requests/v1/readback',200]))
  assert.deepEqual(statuses,[200,200,409,503,409,409,200])
  const final=await decision.read(requestId)
  assert.equal(final.status,'WITHDRAWN')
  await withdraw()
  assert.deepEqual(await decision.read(requestId),final)
  assert.deepEqual(statuses,[200,200,409,503,409,409,200,200])
})
console.log(JSON.stringify({status:'PASS',scope:'disposable-shared',checks:['71-72-replay','consumer-only',
  'unrelated-receipt-denied','missing-grant-fails-closed','uncommitted-denied','rollback-denied','commit-visible','withdraw-idempotent',
  'lost-response-original-receipt','wrong-request-unknown','stable-readback-no-republish']}))
