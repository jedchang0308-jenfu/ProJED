import type { PoolClient, QueryResultRow } from 'pg';
import { randomUUID } from 'node:crypto';

import { validateServerActor, type ServerActorV1 } from './actorTransaction.js';
import { DEVICE_COOKIE_LIFETIME_MS } from './appSessionStore.js';
import type { AppSessionStore, CompleteLoginInput, LoginIntentStatus, StoredAppSession, StoredLoginIntent } from './appSessionStore.js';
import type { RuntimeDatabase } from './db.js';
import { KernelError } from './errors.js';
import { validateNormalizedIdentity, type ProducerVerifiedIdentity } from './identityConsumer.js';
import { resolveGoogleMappingInTransaction } from './principalMappings.js';
import { captureSessionPermissions } from './sessionPermissions.js';
import type { ApplicationAdministratorReader } from './applicationAdministration.js';
import {assertLoginPrincipalFence} from './loginPrincipalFence.js';
import { createPlatformPrincipalStateReader, PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT } from './platformPrincipalState.js';

const HASH = /^[a-f0-9]{64}$/u;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const REVISION = /^[1-9][0-9]{0,18}$/u;
const MAX_REVISION = 9_223_372_036_854_775_807n;
const STATUSES: readonly LoginIntentStatus[] = ['pending','processing','consumed','cancelled','rejected'];

function conflict(): never { throw new KernelError('IDENTITY_INVALID', 'Login intent is expired or already settled', 409); }
function unavailable(): never { throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'Stored Session state cannot be confirmed', 503); }
function hash(value: unknown): asserts value is string { if (typeof value !== 'string' || !HASH.test(value)) conflict(); }
function timestamp(value: unknown): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/u.test(value))) unavailable();
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0) unavailable();
  return result;
}
function string(value: unknown): string { if (typeof value !== 'string') unavailable(); return value; }
function nullableHash(value: unknown): string | null { if (value === null) return null; hash(value); return value; }

function login(row: QueryResultRow): StoredLoginIntent {
  hash(row.token_hash); hash(row.state_hash);
  if (row.entry !== 'main' && row.entry !== 'quick') unavailable();
  if (!STATUSES.includes(row.status)) unavailable();
  const verifier = row.code_verifier === null ? null : string(row.code_verifier);
  const status = row.status as LoginIntentStatus;
  if ((status === 'pending' || status === 'processing') !== (verifier !== null)) unavailable();
  if (verifier !== null && !/^[A-Za-z0-9_-]{43,128}$/u.test(verifier)) unavailable();
  return Object.freeze({
    tokenHash: row.token_hash, stateHash: row.state_hash, entry: row.entry,
    publicOrigin: string(row.public_origin), returnPath: string(row.return_path),
    oldSessionHash: nullableHash(row.old_session_hash), codeVerifier: verifier, status,
    claimHash: nullableHash(row.claim_hash), completedSessionHash: nullableHash(row.completed_session_hash),
    ...(row.remember_device === true ? { rememberDevice: true } : {}),
    expiresAtMs: timestamp(row.expires_at_ms),
  });
}

function session(row: QueryResultRow, nowMs: number): StoredAppSession {
  hash(row.token_hash);
  if (row.entry !== 'main' && row.entry !== 'quick') unavailable();
  if (!UUID.test(string(row.local_user_id)) || !UUID.test(string(row.context_id))) unavailable();
  const revision = string(row.account_guard_revision);
  if (!REVISION.test(revision) || BigInt(revision) > MAX_REVISION) unavailable();
  const proof = row.identity as ProducerVerifiedIdentity;
  try {
    // Validate the original proof at its original issue time. Future requests
    // use the local account revocation guard; never re-consume a handoff code.
    validateNormalizedIdentity(proof, timestamp(proof?.issuedAtMs));
  } catch { unavailable(); }
  const continuousDevice = row.session_version === 4;
  const expiresAtMs = continuousDevice
    ? Math.min(nowMs + DEVICE_COOKIE_LIFETIME_MS, row.expires_at_ms === null ? Infinity : timestamp(row.expires_at_ms))
    : timestamp(row.expires_at_ms);
  const policy = row.local_session_policy ?? 'source-bound';
  const mode = row.local_session_mode ?? null;
  const localPersistent=policy==='local-unbounded';
  if (proof.contractVersion !== 'jenfu.sso-handoff.v4' || proof.audience !== 'projed'
      || proof.googleSubject !== row.google_subject || (row.session_version !== 2 && !continuousDevice && !localPersistent && expiresAtMs > proof.sourceSessionExpiresAtMs)
      || (row.session_version !== undefined && row.session_version !== 1 && row.session_version !== 2 && row.session_version !== 3 && !continuousDevice)
      || (policy === 'source-bound' && mode !== null)
      || (policy === 'local-unbounded' && (row.session_version !== 3 || (mode !== 'solo' && mode !== 'joint')))
      || (row.session_version===3&&policy!=='local-unbounded')
      || (policy !== 'source-bound' && policy !== 'local-unbounded')) unavailable();
  return Object.freeze({
    ...(continuousDevice ? { continuousDevice: true as const } : {}),
    ...(row.session_version === 2 || continuousDevice ? { rememberedDevice: true as const } : {}),
    ...(policy === 'local-unbounded' ? { localSessionPolicy: 'local-unbounded' as const, localSessionMode: mode as 'solo'|'joint' } : {}),
    tokenHash: row.token_hash, publicOrigin: string(row.public_origin), entry: row.entry,
    localUserId: row.local_user_id, contextId: row.context_id, accountGuardRevision: revision,
    identity: Object.freeze({ ...proof }), expiresAtMs,
    ...(row.permission_snapshot&&typeof row.permission_snapshot==='object'?{permissionSnapshot:row.permission_snapshot as Readonly<Record<string,unknown>>}:{}),
    revokedAtMs: row.revoked_at_ms === null ? null : timestamp(row.revoked_at_ms),
  });
}

const LOGIN_COLUMNS = 'remember_device,token_hash,state_hash,entry,public_origin,return_path,old_session_hash,code_verifier,status,claim_hash,completed_session_hash,expires_at_ms::text';
const SESSION_COLUMNS = 'session_version,local_session_policy,local_session_mode,permission_snapshot,token_hash,public_origin,entry,local_user_id::text,google_subject,context_id::text,account_guard_revision::text,identity,expires_at_ms::text,revoked_at_ms::text';

/** Durable state machine on the existing runtime pool; bootstrap is transaction-bound. */
export class PostgresAppSessionStore implements AppSessionStore {
  readonly #now: () => number;
  readonly #readApplicationAdministrator?: ApplicationAdministratorReader;
  constructor(readonly database: RuntimeDatabase, options: { now?: () => number; readApplicationAdministrator?: ApplicationAdministratorReader } = {}) {
    this.#now = options.now ?? Date.now;
    this.#readApplicationAdministrator = options.readApplicationAdministrator;
  }

  async #transaction<T>(loginHash: string | null, sessionHash: string | null, readOnly: boolean,
    operation: (client: PoolClient) => Promise<T>): Promise<T> {
    if (loginHash !== null) hash(loginHash);
    if (sessionHash !== null) hash(sessionHash);
    const lease = await this.database.checkout();
    let began = false;
    let commitSent = false;
    const deadline = performance.now() + 5_000;
    try {
      await lease.client.query(`BEGIN ISOLATION LEVEL READ COMMITTED${readOnly ? ' READ ONLY' : ''}`);
      began = true;
      await lease.client.query(`SELECT set_config('projed.login_token_hash',$1,true),
        set_config('projed.session_token_hash',$2,true)`, [loginHash ?? '',sessionHash ?? '']);
      const result = await operation(lease.client);
      if (performance.now() >= deadline) throw new KernelError('TRANSACTION_USAGE_INVALID', 'Session transaction deadline exceeded', 503);
      if (readOnly) await lease.client.query('ROLLBACK');
      else { commitSent = true; await lease.client.query('COMMIT'); }
      began = false;
      lease.release();
      return result;
    } catch (error) {
      if (commitSent) {
        lease.release(true);
        throw new KernelError('DB_COMMIT_UNKNOWN', 'Session commit result is unknown', 503);
      }
      let safe = false;
      if (began) { try { await lease.client.query('ROLLBACK'); safe = true; } catch { /* Destroy uncertain client. */ } }
      lease.release(!safe);
      if (error instanceof KernelError) throw error;
      if ((error as { code?: string })?.code === '23505') conflict();
      throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'Session storage is unavailable', 503, { cause: error });
    }
  }

  async begin(intent: StoredLoginIntent): Promise<void> {
    hash(intent.stateHash);
    if (intent.status !== 'pending' || intent.claimHash !== null || intent.completedSessionHash !== null
        || intent.codeVerifier === null || intent.expiresAtMs <= this.#now()) conflict();
    await this.#transaction(intent.tokenHash,intent.oldSessionHash,false,async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
      if (intent.oldSessionHash !== null) {
        // Serialize start/complete on the original Session before locking an
        // intent. A lost begin response is recoverable with the old cookie.
        const old = await client.query(`SELECT ${SESSION_COLUMNS} FROM projed_core.app_sessions
          WHERE token_hash=$1 FOR UPDATE`,[intent.oldSessionHash]);
        if (old.rows.length !== 1) conflict();
        const previous = session(old.rows[0]!, this.#now());
        if (previous.revokedAtMs !== null || previous.expiresAtMs <= this.#now()
            || previous.publicOrigin !== intent.publicOrigin || previous.entry !== intent.entry) {
          throw new KernelError('ACTOR_CHANGED','Original Session changed before login started',409);
        }
        await client.query(`UPDATE projed_core.app_login_intents
          SET status='cancelled',claim_hash=NULL,code_verifier=NULL
          WHERE old_session_hash=$1 AND status IN ('pending','processing')`,[intent.oldSessionHash]);
      }
      await client.query(`INSERT INTO projed_core.app_login_intents
        (token_hash,state_hash,entry,public_origin,return_path,old_session_hash,code_verifier,expires_at_ms,remember_device)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::bigint,$9::boolean)`, [intent.tokenHash,intent.stateHash,intent.entry,
        intent.publicOrigin,intent.returnPath,intent.oldSessionHash,intent.codeVerifier,intent.expiresAtMs,intent.rememberDevice === true]);
    });
  }

  async readLogin(tokenHash: string): Promise<StoredLoginIntent | null> {
    return this.#transaction(tokenHash,null,true,async client => {
      const result = await client.query(`SELECT ${LOGIN_COLUMNS} FROM projed_core.app_login_intents WHERE token_hash=$1`,[tokenHash]);
      if (result.rows.length > 1) unavailable();
      return result.rows[0] ? login(result.rows[0]) : null;
    });
  }

  async claim(tokenHash: string,stateHash: string,claimHash: string,nowMs: number): Promise<StoredLoginIntent> {
    hash(stateHash); hash(claimHash);
    return this.#transaction(tokenHash,null,false,async client => {
      const result = await client.query(`UPDATE projed_core.app_login_intents SET status='processing',claim_hash=$3
        WHERE token_hash=$1 AND state_hash=$2 AND status='pending' AND expires_at_ms>$4::bigint
        RETURNING ${LOGIN_COLUMNS}`,[tokenHash,stateHash,claimHash,Math.max(timestamp(nowMs),this.#now())]);
      if (result.rows.length !== 1) conflict();
      return login(result.rows[0]!);
    });
  }

  async cancel(tokenHash: string,publicOrigin: string,nowMs: number): Promise<StoredLoginIntent | null> {
    // Cancellation removes the intent even when it has already expired.
    void nowMs;
    return this.#transaction(tokenHash,null,false,async client => {
      const current = await client.query(`SELECT ${LOGIN_COLUMNS} FROM projed_core.app_login_intents WHERE token_hash=$1 FOR UPDATE`,[tokenHash]);
      if (!current.rows[0]) return null;
      const intent = login(current.rows[0]);
      if (intent.publicOrigin !== publicOrigin) conflict();
      if (intent.status === 'consumed') throw new KernelError('ACTOR_CHANGED','Login already completed',409);
      if (intent.status === 'cancelled' || intent.status === 'rejected') return intent;
      const updated = await client.query(`UPDATE projed_core.app_login_intents SET status='cancelled',claim_hash=NULL,code_verifier=NULL
        WHERE token_hash=$1 AND status IN ('pending','processing') RETURNING ${LOGIN_COLUMNS}`,[tokenHash]);
      if (updated.rows.length !== 1) conflict();
      return login(updated.rows[0]!);
    });
  }

  async reject(tokenHash: string,claimHash: string): Promise<void> {
    hash(claimHash);
    await this.#transaction(tokenHash,null,false,async client => {
      await client.query(`UPDATE projed_core.app_login_intents SET status='rejected',claim_hash=NULL,code_verifier=NULL
        WHERE token_hash=$1 AND claim_hash=$2 AND status='processing'`,[tokenHash,claimHash]);
    });
  }

  async complete(input: CompleteLoginInput): Promise<StoredAppSession> {
    hash(input.stateHash); hash(input.claimHash); hash(input.sessionTokenHash);
    if (!UUID.test(input.contextId) || (input.entry !== 'main' && input.entry !== 'quick')) conflict();
    const proof = Object.freeze({ ...input.identity });
    validateNormalizedIdentity(proof,this.#now());
    return this.#transaction(input.tokenHash,null,false,async client => {
      // Hold the app publication/commit fence before the final login-only
      // admission read. A stale proof cannot mint a Session after revocation.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1', 0))");
      const states = createPlatformPrincipalStateReader({
        contractBinding: PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,
        handoffBinding: { contractVersion:'jenfu.sso-handoff.v4', issuer:proof.issuer,
          manifestSha256:proof.manifestSha256, audience:'projed' },
        query: { query: async (text,values) => client.query(text,[...values]) }, now:this.#now,
      });
      const currentState = await states.readCurrent({ identityIssuer:proof.identityIssuer,
        identitySubject:proof.identitySubject, principalId:proof.principalId });
      const revokedBeforeMs = currentState.revokedBefore === null ? null : Date.parse(currentState.revokedBefore);
      if (currentState.principalKind!==proof.principalKind || currentState.employeeId!==proof.employeeId
        || currentState.googleSubject!==proof.googleSubject || currentState.mappingRevision!==proof.mappingRevision
        || currentState.authEpoch!==proof.authEpoch || revokedBeforeMs!==proof.revokedBeforeMs
        || proof.authenticatedAtMs>Date.parse(currentState.readAt)
        || (revokedBeforeMs!==null && proof.authenticatedAtMs<=revokedBeforeMs)) {
        throw new KernelError('IDENTITY_INVALID','Principal changed before Session completion',401);
      }
      const initial = await client.query(`SELECT ${LOGIN_COLUMNS} FROM projed_core.app_login_intents
        WHERE token_hash=$1 AND state_hash=$2`,[input.tokenHash,input.stateHash]);
      if (initial.rows.length !== 1) conflict();
      const first = login(initial.rows[0]!);
      if (first.oldSessionHash !== null) {
        await client.query("SELECT set_config('projed.session_token_hash',$1,true)",[first.oldSessionHash]);
        const old = await client.query(`SELECT ${SESSION_COLUMNS} FROM projed_core.app_sessions
          WHERE token_hash=$1 FOR UPDATE`,[first.oldSessionHash]);
        if (old.rows.length !== 1) conflict();
        const previous = session(old.rows[0]!, this.#now());
        if (previous.revokedAtMs !== null || previous.expiresAtMs <= this.#now()
            || previous.publicOrigin !== first.publicOrigin || previous.entry !== first.entry) {
          throw new KernelError('ACTOR_CHANGED','Original Session changed before login completed',409);
        }
      }
      const current = await client.query(`SELECT ${LOGIN_COLUMNS} FROM projed_core.app_login_intents
        WHERE token_hash=$1 AND state_hash=$2 FOR UPDATE`,[input.tokenHash,input.stateHash]);
      if (current.rows.length !== 1) conflict();
      const intent = login(current.rows[0]!);
      if (intent.status !== 'processing' || intent.claimHash !== input.claimHash || intent.expiresAtMs <= this.#now()
          || intent.entry !== input.entry || input.sessionTokenHash === intent.oldSessionHash
          || first.entry !== intent.entry || first.publicOrigin !== intent.publicOrigin
          || first.oldSessionHash !== intent.oldSessionHash) conflict();
      await assertLoginPrincipalFence(client,proof.principalId);

      // Serialize first-login enrollment by the immutable provider subject. Under
      // READ COMMITTED, the next proof lookup sees a concurrent winner's commit.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:google-subject:' || $1, 0))",
        [proof.googleSubject]);
      let mapped = await resolveGoogleMappingInTransaction(client,proof);
      if (mapped.status === 'missing') {
        if (!proof.verifiedEmail) {
          throw new KernelError('ACCESS_DENIED','First login requires a verified email',403);
        }
        const localUserId = randomUUID();
        await client.query(`SELECT set_config('projed.verified_google_subject',$1,true),
          set_config('projed.actor_local_user_id',$2,true),
          set_config('projed.registration_user_id',$2,true),
          set_config('projed.registration_email',$3,true),
          set_config('projed.registration_claim_hash',$4,true)`,
        [proof.googleSubject,localUserId,proof.verifiedEmail,input.claimHash]);
        await client.query(`INSERT INTO projed_core.profiles (id,email,display_name)
          VALUES($1::uuid,$2,$2)`,[localUserId,proof.verifiedEmail]);
        await client.query(`INSERT INTO projed_core.google_identity_proofs (google_subject,local_user_id)
          VALUES($1,$2::uuid)`,[proof.googleSubject,localUserId]);
        await client.query(`INSERT INTO projed_core.account_authorization_guards
          (local_user_id,active,revision) VALUES($1::uuid,true,1)`,[localUserId]);
        mapped = await resolveGoogleMappingInTransaction(client,proof);
      }
      if (mapped.status !== 'active') throw new KernelError('ACCESS_DENIED','Original account mapping is unavailable',403);
      if (mapped.principalId !== proof.principalId || mapped.identityIssuer !== proof.identityIssuer
          || mapped.identitySubject !== proof.identitySubject || mapped.googleSubject !== proof.googleSubject
          || mapped.mappingRevision !== proof.mappingRevision) conflict();
      const actor: ServerActorV1 = Object.freeze({
        principalId: proof.principalId,
        localUserId: mapped.localUserId,
        entry: intent.entry,
        contextId: input.contextId,
        expiresAtMs: Math.min(proof.expiresAtMs,proof.sourceSessionExpiresAtMs,proof.currentStateExpiresAtMs),
        accountGuardRevision: mapped.accountGuardRevision,
      });
      validateServerActor(actor,this.#now());
      await client.query(`SELECT set_config('projed.actor_principal_id',$1,true),set_config('projed.actor_entry',$2,true),
        set_config('projed.actor_context_id',$3,true),set_config('projed.actor_guard_revision',$4,true),
        set_config('projed.actor_local_user_id',$5,true)`,
      [proof.principalId,intent.entry,input.contextId,mapped.accountGuardRevision,mapped.localUserId]);
      if (proof.verifiedEmail !== undefined) {
        await client.query(`SELECT set_config('projed.verified_google_subject',$1,true),
          set_config('projed.actor_local_user_id',$2,true),
          set_config('projed.registration_user_id',$2,true),
          set_config('projed.registration_email',$3,true),
          set_config('projed.registration_claim_hash',$4,true)`,
        [proof.googleSubject,mapped.localUserId,proof.verifiedEmail,input.claimHash]);
        await client.query(`UPDATE projed_core.profiles
          SET email=$2,updated_at=now()
          WHERE id=$1::uuid AND email IS DISTINCT FROM $2`,[mapped.localUserId,proof.verifiedEmail]);
      }
      if (intent.oldSessionHash !== null) {
        await client.query("SELECT set_config('projed.session_token_hash',$1,true)",[intent.oldSessionHash]);
        const revoked = await client.query(`UPDATE projed_core.app_sessions SET revoked_at_ms=$2::bigint
          WHERE token_hash=$1 AND public_origin=$3 AND entry=$4 AND revoked_at_ms IS NULL`,
        [intent.oldSessionHash,this.#now(),intent.publicOrigin,intent.entry]);
        if (revoked.rowCount !== 1) throw new KernelError('ACTOR_CHANGED','Original Session changed during login',409);
      }
      await client.query("SELECT set_config('projed.session_token_hash',$1,true)",[input.sessionTokenHash]);
      const administration = await this.#readApplicationAdministrator?.(client,proof);
      const permissions = await captureSessionPermissions(client,proof,administration);
      const qualificationDeadline = Math.min(administration?.expiresAtMs ?? Infinity,
        permissions.employeeLink?.validUntilMs ?? Infinity);
      const deadline = intent.rememberDevice ? qualificationDeadline : Math.min(proof.sourceSessionExpiresAtMs, qualificationDeadline);
      if (deadline <= this.#now()) throw new KernelError('IDENTITY_INVALID','Employee relationship expired before login completed',401);
      const expiresAtMs = intent.rememberDevice && (!Number.isFinite(deadline) || deadline === Number.MAX_SAFE_INTEGER) ? null : deadline;
      const localPersistent=input.localSessionMode!==undefined;
      if(localPersistent){
        if(input.localSessionMode!=='joint'||intent.rememberDevice)conflict();
        await client.query("SELECT set_config('projed.local_session_policy',$1,true),set_config('projed.local_session_mode',$2,true)",
          ['jenfu.local-session-policy.v1',input.localSessionMode]);
      }
      const result = await client.query(`INSERT INTO projed_core.app_sessions
        (token_hash,public_origin,entry,local_user_id,google_subject,context_id,account_guard_revision,identity,expires_at_ms,permission_snapshot,session_version,local_session_policy,local_session_mode)
        VALUES($1,$2,$3,$4::uuid,$5,$6::uuid,$7::bigint,$8::jsonb,$9::bigint,$10::jsonb,$11::smallint,$12,$13) RETURNING ${SESSION_COLUMNS}`,
      [input.sessionTokenHash,intent.publicOrigin,intent.entry,mapped.localUserId,proof.googleSubject,input.contextId,
        mapped.accountGuardRevision,JSON.stringify(proof),expiresAtMs,JSON.stringify(permissions),localPersistent ? 3 : intent.rememberDevice ? 4 : 1,
        localPersistent?'local-unbounded':'source-bound',localPersistent?input.localSessionMode:null]);
      const consumed = await client.query(`UPDATE projed_core.app_login_intents
        SET status='consumed',claim_hash=NULL,code_verifier=NULL,completed_session_hash=$2
        WHERE token_hash=$1 AND claim_hash=$3 AND status='processing'`,[input.tokenHash,input.sessionTokenHash,input.claimHash]);
      if (consumed.rowCount !== 1 || result.rows.length !== 1 || intent.expiresAtMs <= this.#now()) conflict();
      validateNormalizedIdentity(proof,this.#now());
      validateServerActor(actor,this.#now());
      return session(result.rows[0]!, this.#now());
    });
  }

  async readSession(tokenHash: string): Promise<StoredAppSession | null> {
    return this.#transaction(null,tokenHash,true,async client => {
      const result = await client.query(`SELECT ${SESSION_COLUMNS} FROM projed_core.app_sessions WHERE token_hash=$1
        AND permission_snapshot IS NOT NULL
        AND permission_snapshot->>'boardAccessPolicy'='2'`,[tokenHash]);
      if (result.rows.length > 1) unavailable();
      if(!result.rows[0])return null;
      const stored=session(result.rows[0], this.#now());
      if(stored.localSessionPolicy==='local-unbounded'){
        const employeeLink=stored.permissionSnapshot?.employeeLink;
        if(employeeLink&&typeof employeeLink==='object'&&'validUntilMs' in employeeLink){
          const validUntilMs=employeeLink.validUntilMs;
          if(typeof validUntilMs!=='number'||!Number.isSafeInteger(validUntilMs)||validUntilMs<=this.#now())unavailable();
        }
        const administration=stored.permissionSnapshot?.applicationAdministration;
        if(administration){
          const snapshot=administration as Record<string,unknown>;
          if(typeof snapshot.expiresAtMs!=='number'||!Number.isSafeInteger(snapshot.expiresAtMs)
            ||snapshot.expiresAtMs<=this.#now())unavailable();
        }
      }
      return stored;
    });
  }

  /** Server-only exact-run lookup. No cookie/bearer is accepted or reconstructed. */
  async readMeetingRunSession(runId: string): Promise<StoredAppSession | null> {
    if (!UUID.test(runId)) conflict();
    return this.#transaction(null,null,true,async client => {
      await client.query("SELECT set_config('projed.meeting_asr_run_id',$1,true)",[runId]);
      const result=await client.query(`SELECT ${SESSION_COLUMNS.split(',').map(column=>`session.${column}`).join(',')}
        FROM projed_core.app_sessions session
        JOIN projed_core.meeting_analysis_runs run ON run.authorization_context_id=session.context_id
        WHERE run.id=$1::uuid AND run.state IN ('queued','running','awaiting_budget','failed_retryable')
          AND run.deadline_at>clock_timestamp() AND session.entry='main'
          AND session.revoked_at_ms IS NULL AND session.permission_snapshot IS NOT NULL
          AND (session.local_session_policy='local-unbounded' OR (session.session_version=4 AND session.expires_at_ms IS NULL) OR session.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)`,[runId]);
      if(result.rows.length>1)unavailable();
      return result.rows[0]?session(result.rows[0], this.#now()):null;
    });
  }

  async renewSession(expected: StoredAppSession, nowMs: number): Promise<StoredAppSession> {
    hash(expected.tokenHash); timestamp(nowMs);
    if (!expected.rememberedDevice) throw new KernelError('IDENTITY_INVALID','Device Session is required',401);
    return this.#transaction(null,expected.tokenHash,false,async client => {
      // Renewal only extends this exact Session's expiry. Share the app lock
      // with readers; FOR UPDATE still serializes this Session, and revoke /
      // permission publication keep the exclusive app lock.
      await client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1', 0))");
      await client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended('projed:account:' || $1, 0))",[expected.localUserId]);
      const result = await client.query(`SELECT ${SESSION_COLUMNS} FROM projed_core.app_sessions WHERE token_hash=$1 FOR UPDATE`,[expected.tokenHash]);
      if (result.rows.length !== 1) throw new KernelError('IDENTITY_INVALID','Device Session is unavailable',401);
      const stored = session(result.rows[0]!, this.#now());
      if (!stored.rememberedDevice || stored.revokedAtMs !== null || stored.expiresAtMs <= this.#now()
          || stored.publicOrigin !== expected.publicOrigin || stored.entry !== expected.entry
          || stored.contextId !== expected.contextId || stored.localUserId !== expected.localUserId
          || stored.accountGuardRevision !== expected.accountGuardRevision) {
        throw new KernelError('IDENTITY_INVALID','Device Session is no longer valid',401);
      }
      const proof = stored.identity;
      const states = createPlatformPrincipalStateReader({
        contractBinding: PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,
        handoffBinding: { contractVersion:'jenfu.sso-handoff.v4',issuer:proof.issuer,manifestSha256:proof.manifestSha256,audience:'projed' },
        query: { query: async (text,values) => client.query(text,[...values]) },now:this.#now,
      });
      // This principal-state contract takes an identity key, never a Platform Session.
      const current = await states.readCurrent({ identityIssuer:proof.identityIssuer,identitySubject:proof.identitySubject,principalId:proof.principalId });
      const revokedBeforeMs = current.revokedBefore === null ? null : Date.parse(current.revokedBefore);
      if (current.principalKind !== proof.principalKind || current.employeeId !== proof.employeeId
          || current.googleSubject !== proof.googleSubject || current.mappingRevision !== proof.mappingRevision
          || current.authEpoch !== proof.authEpoch || revokedBeforeMs !== proof.revokedBeforeMs
          || proof.authenticatedAtMs > Date.parse(current.readAt)
          || (revokedBeforeMs !== null && proof.authenticatedAtMs <= revokedBeforeMs)) {
        throw new KernelError('IDENTITY_INVALID','Principal changed before renewal',401);
      }
      const mapped = await resolveGoogleMappingInTransaction(client,proof);
      if (mapped.status !== 'active' || mapped.localUserId !== stored.localUserId
          || mapped.accountGuardRevision !== stored.accountGuardRevision) {
        throw new KernelError('IDENTITY_INVALID','Original account is no longer authorized',401);
      }
      await client.query(`SELECT set_config('projed.actor_principal_id',$1,true),set_config('projed.actor_entry',$2,true),
        set_config('projed.actor_context_id',$3,true),set_config('projed.actor_guard_revision',$4,true),
        set_config('projed.actor_local_user_id',$5,true),set_config('projed.renew_session', $6, true)`,
      [proof.principalId,stored.entry,stored.contextId,stored.accountGuardRevision,stored.localUserId,stored.tokenHash]);
      const renewedAtMs = this.#now();
      const employmentDeadline = result.rows[0]!.permission_snapshot?.employeeLink?.validUntilMs;
      if (employmentDeadline !== undefined && (!Number.isSafeInteger(employmentDeadline) || employmentDeadline <= renewedAtMs)) {
        throw new KernelError('IDENTITY_INVALID','Employee relationship expired before renewal',401);
      }
      const storedAdministration = result.rows[0]!.permission_snapshot?.applicationAdministration;
      let authorityExpiresAt = Number.MAX_SAFE_INTEGER;
      if (storedAdministration) {
        if (!this.#readApplicationAdministrator) unavailable();
        const currentAdministration = await this.#readApplicationAdministrator(client,proof);
        if (!currentAdministration || currentAdministration.grantId !== storedAdministration.grantId
          || currentAdministration.administrationVersion !== storedAdministration.administrationVersion
          || currentAdministration.definitionSha256 !== storedAdministration.definitionSha256) {
          throw new KernelError('IDENTITY_INVALID','Application administration changed before renewal',401);
        }
        authorityExpiresAt = Math.min(currentAdministration.expiresAtMs,storedAdministration.expiresAtMs);
      }
      if (storedAdministration && authorityExpiresAt < storedAdministration.expiresAtMs) {
        throw new KernelError('IDENTITY_INVALID','Application administration deadline changed',401);
      }
      if (stored.continuousDevice) return session(result.rows[0]!, renewedAtMs);

      // A still-active v2 device already opted in. Promote only after all live
      // checks, keeping the same token, context, qualifications and revocation guard.
      const deadline = Math.min(authorityExpiresAt, employmentDeadline ?? Number.MAX_SAFE_INTEGER);
      const upgraded = await client.query(`UPDATE projed_core.app_sessions SET session_version=4,expires_at_ms=$2::bigint
        WHERE token_hash=$1 AND session_version=2 AND revoked_at_ms IS NULL AND expires_at_ms>$3::bigint
        RETURNING ${SESSION_COLUMNS}`,[stored.tokenHash,deadline === Number.MAX_SAFE_INTEGER ? null : deadline,renewedAtMs]);
      if (upgraded.rows.length !== 1) throw new KernelError('IDENTITY_INVALID','Device Session expired before renewal',401);
      return session(upgraded.rows[0]!, this.#now());
    });
  }

  async revokeSession(tokenHash: string,publicOrigin: string,nowMs: number): Promise<boolean> {
    return this.#transaction(null,tokenHash,false,async client => {
      // Same order as login completion and actor transactions: a source or
      // destination logout cannot race a durable origin confirmation.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1', 0))");
      const revoked = await client.query(`UPDATE projed_core.app_sessions SET revoked_at_ms=$3::bigint
        WHERE token_hash=$1 AND public_origin=$2 AND revoked_at_ms IS NULL`,[tokenHash,publicOrigin,Math.max(timestamp(nowMs),this.#now())]);
      return revoked.rowCount === 1;
    });
  }
}
