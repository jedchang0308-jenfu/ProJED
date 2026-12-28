import {createHash, randomBytes, randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {RuntimeDatabase} from './db.js';
import type {ServerActorV1} from './actorTransaction.js';
import {captureSessionPermissions} from './sessionPermissions.js';
import {readApplicationAdministrator,type ApplicationAdministratorReader} from './applicationAdministration.js';
import {assertLoginPrincipalFence} from './loginPrincipalFence.js';
import {AiError, AI_CONTRACT, digest, object, text, uuid} from './aiContract.js';

export interface AiProof {
  contractVersion: typeof AI_CONTRACT; appKey: 'projed'; environment: string;
  connectionId: string; connectionGeneration: number; authEpoch: number;
  loginSource?: 'portal' | 'projed';
  principal: {principalId: string; employeeId: string | null; identityIssuer: string; identitySubject: string};
  authentication: {authenticatedAt: string; assuranceLevel: 'aal1'|'aal2'; context: unknown};
  expiresAt: string;
}
export interface AiNativeIdentity {
  localUserId: string; accountGuardRevision: string; principalKind: 'employee'|'personal';
  googleSubject: string; testSubject?: string;
}
export type AiNativeResolver = (client: PoolClient, proof: AiProof) => Promise<AiNativeIdentity>;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export function parseAiProof(value: unknown, environment: string): AiProof {
  const proof = object(value); const principal = object(proof.principal); const authentication = object(proof.authentication);
  if (proof.contractVersion !== AI_CONTRACT || proof.appKey !== 'projed' || proof.environment !== environment) throw new AiError('contract_mismatch',409);
  uuid(proof.connectionId); text(principal.principalId); text(principal.identityIssuer); text(principal.identitySubject);
  if (principal.employeeId !== null) text(principal.employeeId);
  const expires = Date.parse(String(proof.expiresAt)); const auth = Date.parse(String(authentication.authenticatedAt));
  if (!Number.isSafeInteger(proof.connectionGeneration) || Number(proof.connectionGeneration)<1
    || !Number.isSafeInteger(proof.authEpoch) || Number(proof.authEpoch)<0
    || !Number.isFinite(expires) || expires<=Date.now() || !Number.isFinite(auth) || auth>Date.now()
    || !['aal1','aal2'].includes(String(authentication.assuranceLevel))) throw new AiError('unauthenticated',401);
  if ((proof.loginSource !== undefined || environment === 'production' || environment === 'staging')
    && proof.loginSource !== 'portal' && proof.loginSource !== 'projed') throw new AiError('unauthenticated',401);
  return value as AiProof;
}

export const ADMISSION_MUTEX_SQL=`SELECT CASE WHEN EXISTS(
          SELECT 1 FROM projed_core.schema_migrations WHERE version=$1)
          THEN pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1',0))
          ELSE pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0)) END`;

export class AiSessions {
  constructor(readonly database: RuntimeDatabase, readonly origin: string, readonly resolveNative: AiNativeResolver,
    readonly administrationReader: ApplicationAdministratorReader = readApplicationAdministrator) {}
  async transaction<T>(callback: (client: PoolClient) => Promise<T>, mode: boolean | 'prepare' | {admission:string} = false): Promise<T> {
    const lease = await this.database.checkout(); let commitSent = false;
    try {
      await lease.client.query(mode===true ? 'BEGIN READ ONLY' : 'BEGIN');
      if(mode==='prepare'||typeof mode==='object'){
        // 0057 and 0063 BEFORE INSERT triggers take exclusive: never acquire shared and
        // attempt an upgrade on that ledger. 0069 and its ledger row commit
        // together. Order: runtime -> connection -> native account.
        await lease.client.query(ADMISSION_MUTEX_SQL,['0069_ai_admission_fence_v1']);
        if(typeof mode==='object')await lease.client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:ai-admission:' || $1::uuid::text,0))",[mode.admission]);
      } else await lease.client.query(mode
        ? "SELECT pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1',0))"
        : "SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
      const result = await callback(lease.client);
      commitSent = true; await lease.client.query('COMMIT'); lease.release(); return result;
    } catch(error) {
      if (commitSent) { lease.release(true); throw new AiError('operation_unknown',503); }
      try {await lease.client.query('ROLLBACK'); lease.release();} catch {lease.release(true);}
      const code=(error as {code?:unknown})?.code;
      if(typeof code==='string'&&/^[A-Z0-9]{5}$/.test(code))console.error(JSON.stringify({event:'ai-control-transaction-refused',sqlState:code}));
      throw error;
    }
  }
  async prepareAdmission() {
    const tokenHash=hash(randomBytes(32).toString('base64url')); const claimHash=hash(randomBytes(32).toString('base64url'));
    // A fresh intent has a private random key. Share the runtime mutex
    // with other admissions, but still serialize with principal revocations.
    await this.transaction(async client=>{
      await client.query("SELECT set_config('projed.login_token_hash',$1,true)",[tokenHash]);
      await client.query(`INSERT INTO projed_core.app_login_intents(token_hash,state_hash,entry,public_origin,return_path,code_verifier,expires_at_ms)
        VALUES($1,$2,'main',$3,'/',$4,$5)`,[tokenHash,hash(randomBytes(32).toString('base64url')),this.origin,randomBytes(32).toString('base64url'),Date.now()+60000]);
      await client.query("UPDATE projed_core.app_login_intents SET status='processing',claim_hash=$2 WHERE token_hash=$1",[tokenHash,claimHash]);
    },'prepare');
    return {tokenHash,claimHash};
  }
  async establish(proof: AiProof, admission: {tokenHash:string;claimHash:string}) {
    return this.transaction(async client => {
      await client.query("SELECT set_config('projed.login_token_hash',$1,true)",[admission.tokenHash]);
      await client.query("SELECT set_config('projed.ai_connection_id',$1,true)",[proof.connectionId]);
      const revoked = await client.query('SELECT 1 FROM projed_core.ai_connection_revocations WHERE connection_id=$1 AND generation>=$2',[proof.connectionId,proof.connectionGeneration]);
      if (revoked.rowCount) throw new AiError('connection_revoked',401);
      // One native mapping and grant capture, never on general operations.
      const native = await this.resolveNative(client,proof);
      const contextId = randomUUID(); const token = randomBytes(32).toString('base64url'); const tokenHash = hash(token);
      await client.query(`SELECT set_config('projed.actor_principal_id',$1,true),set_config('projed.actor_local_user_id',$2,true),
        set_config('projed.actor_guard_revision',$3,true),set_config('projed.actor_context_id',$4,true),
        set_config('projed.actor_entry','main',true),set_config('projed.session_token_hash',$5,true),
        set_config('projed.actor_public_origin',$6,true),set_config('projed.verified_google_subject',$7,true)`,
      [proof.principal.principalId,native.localUserId,native.accountGuardRevision,contextId,tokenHash,this.origin,native.googleSubject]);
      await assertLoginPrincipalFence(client,proof.principal.principalId);
      const administration = await this.administrationReader(client,proof.principal);
      // Only the local resolver can return a test subject. Real users, even
      // on loopback, still require the normal central employment contract.
      const localFixture=native.testSubject!==undefined&&proof.environment==='local'&&native.googleSubject===''
        &&/^http:\/\/localhost:12024$/.test(this.origin);
      const snapshot = await captureSessionPermissions(client,{principalId:proof.principal.principalId,principalKind:native.principalKind,googleSubject:native.googleSubject},administration,localFixture?'local':'central');
      const expiresAtMs = Math.min(Date.parse(proof.expiresAt),administration?.expiresAtMs ?? Infinity);
      const identity = {...proof,contractVersion:AI_CONTRACT,audience:'projed',principalId:proof.principal.principalId,
        principalKind:native.principalKind,googleSubject:native.googleSubject,sourceSessionExpiresAtMs:expiresAtMs};
      const baseColumns = 'token_hash,public_origin,entry,local_user_id,google_subject,context_id,account_guard_revision,identity,expires_at_ms,permission_snapshot';
      const params: unknown[] = [tokenHash,this.origin,'main',native.localUserId,native.testSubject ? null : native.googleSubject,contextId,native.accountGuardRevision,identity,expiresAtMs,snapshot];
      if (native.testSubject) params.push(native.testSubject);
      await client.query(`INSERT INTO projed_core.app_sessions(${baseColumns}${native.testSubject ? ',test_subject' : ''})
        VALUES(${params.map((_,i)=>`$${i+1}`).join(',')})`,params);
      const version = digest({guard:native.accountGuardRevision,snapshot});
      await client.query(`INSERT INTO projed_core.ai_sessions(token_hash,connection_id,generation,principal_id,auth_epoch,authorization_version)
        VALUES($1,$2,$3,$4,$5,$6)`,[tokenHash,proof.connectionId,proof.connectionGeneration,proof.principal.principalId,proof.authEpoch,version]);
      const consumed=await client.query(`UPDATE projed_core.app_login_intents SET status='consumed',claim_hash=NULL,code_verifier=NULL,completed_session_hash=$3
        WHERE token_hash=$1 AND claim_hash=$2 AND status='processing' AND expires_at_ms>$4`,[admission.tokenHash,admission.claimHash,tokenHash,Date.now()]);
      if(consumed.rowCount!==1)throw new AiError('unauthenticated',401);
      return {contractVersion:AI_CONTRACT,appKey:'projed',sessionToken:token,expiresAt:new Date(expiresAtMs).toISOString(),authorizationVersion:version};
    },{admission:proof.connectionId});
  }
  async resolve(token: unknown): Promise<ServerActorV1> {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new AiError('unauthenticated',401);
    return this.transaction(async client => {
      const tokenHash = hash(token);
      await client.query("SELECT set_config('projed.session_token_hash',$1,true)",[tokenHash]);
      const rows = await client.query(`SELECT s.*,a.principal_id FROM projed_core.app_sessions s
        JOIN projed_core.ai_sessions a ON a.token_hash=s.token_hash WHERE s.token_hash=$1`,[tokenHash]);
      const row = rows.rows[0];
      if (!row || row.revoked_at_ms !== null) throw new AiError('unauthenticated',401);
      if (Number(row.expires_at_ms)<=Date.now()
          || (['staging','production'].includes(row.identity.environment) && !row.identity.loginSource))
        throw new AiError('session_expired',401);
      return {principalId:row.principal_id,localUserId:row.local_user_id,entry:'main',contextId:row.context_id,
        ...(row.identity.principalKind==='employee'||row.identity.principalKind==='personal'?{principalKind:row.identity.principalKind}:{}),
        ...(row.google_subject?{googleSubject:row.google_subject}:{}),
        expiresAtMs:Number(row.expires_at_ms),accountGuardRevision:String(row.account_guard_revision),sessionTokenHash:tokenHash};
    },true);
  }
  async revoke(connectionId: string, generation: number) {
    return this.transaction(async client => {
      await client.query("SELECT set_config('projed.ai_connection_id',$1,true)",[connectionId]);
      await client.query(`INSERT INTO projed_core.ai_connection_revocations(connection_id,generation,receipt_id)
        VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[connectionId,generation,randomUUID()]);
      await client.query(`UPDATE projed_core.app_sessions SET revoked_at_ms=$3 WHERE revoked_at_ms IS NULL
        AND token_hash IN(SELECT token_hash FROM projed_core.ai_sessions WHERE connection_id=$1 AND generation<=$2)`,[connectionId,generation,Date.now()]);
      const row = (await client.query('SELECT receipt_id FROM projed_core.ai_connection_revocations WHERE connection_id=$1 AND generation=$2',[connectionId,generation])).rows[0];
      return {contractVersion:AI_CONTRACT,appKey:'projed',connectionId,connectionGeneration:generation,state:'revoked',receiptId:row!.receipt_id};
    });
  }
}
