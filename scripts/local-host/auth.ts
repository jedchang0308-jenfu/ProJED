import { localAuthPhaseTrace } from './auth-phase.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { RuntimeConfig } from '../../server/config.js';
import type { RuntimeDatabase } from '../../server/db.js';
import type { KernelHttpOptions } from '../../server/http.js';
import type { ServerActorV1 } from '../../server/actorTransaction.js';
import { KernelError } from '../../server/errors.js';
import { readJsonBody } from '../../server/domainWriteHttp.js';
import { captureSessionPermissions } from '../../server/sessionPermissions.js';
import { parseSessionCookie, setSessionCookie, clearSessionCookie } from '../../server/sessionCookies.js';
import { PostgresAppSessionStore } from '../../server/postgresAppSessionStore.js';
import { people } from './accounts.js';
import { parseCentralProof, parseLocalGoogleProof, validateCentralBinding, type CentralBinding, type CentralProof } from './central-handoff.js';
import { googleCallback } from './google-session.js';
import { readLocalCalendarAdministration } from './administration.js';
import { readApplicationAdministrator, type ApplicationAdministratorGrant } from '../../server/applicationAdministration.js';
import {assertLoginPrincipalFence} from '../../server/loginPrincipalFence.js';
import {assertCentralAuthority} from './central-authority.js';
import { isIP } from 'node:net';
import {createFixtureBrowser} from '../ai/fixture-browser.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const nonce = () => randomBytes(32).toString('base64url');
const invalid = () => new KernelError('IDENTITY_INVALID', 'Local session is unavailable', 401);
const LOCAL_POLICY_VERSION='jenfu.local-session-policy.v1';

function localSessionMode(config:RuntimeConfig,origin:string,central?:CentralBinding):'solo'|'joint'|null {
  let parsed:URL;
  try{parsed=new URL(origin);}catch{return null;}
  const loopback=parsed.hostname==='localhost'||(isIP(parsed.hostname)===4&&Number(parsed.hostname.split('.')[0])===127)
    ||parsed.hostname==='::1';
  const profile=config.profile;
  const localDatabase=/^(dev139_s3_[a-f0-9]{32}|jenfu_local_shared_daily)$/.test(config.binding.databaseName);
  if(config.env!=='disposable'||config.host!=='127.0.0.1'||(config.binding.connectionMode??'loopback')!=='loopback'
    ||!localDatabase||!loopback||parsed.protocol!=='http:'||parsed.origin!==origin||parsed.pathname!=='/'
    ||parsed.search||parsed.hash||parsed.username||parsed.password||profile.database.host!=='127.0.0.1')return null;
  return central?'joint':'solo';
}

export function createLocalAuth(config: RuntimeConfig, database: RuntimeDatabase, origin: string, central?: CentralBinding) {
  const fixture=config.env==='disposable'&&config.binding.databaseName==='jenfu_local_dev023'&&process.env.PROJED_AI_ENABLED==='1'
    ? createFixtureBrowser(database,origin):undefined;
  if (central) validateCentralBinding(central);
  const launcherMode:'joint'|'solo'=central?'joint':'solo';
  const eligibleMode=localSessionMode(config,origin,central);
  const cookieContext = { environment: 'development' as const, publicOrigin: origin, ...(fixture?{}:{localSessionMode:launcherMode}) };
  const store = new PostgresAppSessionStore(database);
  async function transaction<T>(tokenHash: string, operation: (client: import('pg').PoolClient) => Promise<T>) {
    const lease = await database.checkout();
    const trace = localAuthPhaseTrace(lease.client);
    let outcome: 'committed' | 'failed' = 'failed';
    try {
      await trace.client.query('BEGIN');
      await trace.client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
      await trace.client.query("SELECT set_config('projed.session_token_hash',$1,true)", [tokenHash]);
      const result = await operation(trace.client);
      await trace.client.query('COMMIT');
      outcome = 'committed';
      return result;
    } catch (error) {
      await trace.client.query('ROLLBACK').catch(() => lease.release(true));
      throw error;
    } finally { trace.finish(outcome); lease.release(); }
  }
  async function resolveActor(request: IncomingMessage): Promise<ServerActorV1> {
    const token = parseSessionCookie(request,cookieContext).sessionToken;
    if (!token) throw invalid();
    return transaction(hash(token), async client => {
      const result = await client.query(`
        SELECT session.*,session.account_guard_revision::text AS revision FROM projed_core.app_sessions session
        WHERE token_hash=$1 AND public_origin=$2 AND revoked_at_ms IS NULL
          AND (local_session_policy='local-unbounded' OR expires_at_ms>$3)
      `, [hash(token), origin, Date.now()]);
      const row = result.rows[0];
      if (!row) throw invalid();
      const google=typeof row.google_subject==='string';
      if(google&&(!row.google_subject||row.identity?.googleSubject!==row.google_subject
        ||!['personal','employee'].includes(row.identity?.principalKind)))throw invalid();
      const persistent=row.local_session_policy==='local-unbounded';
      if(persistent&&(eligibleMode===null||row.local_session_mode!==eligibleMode
        ||row.session_version!==3||!central&&row.local_session_mode!=='solo'))throw invalid();
      if(!persistent&&(row.local_session_policy!=='source-bound'||row.local_session_mode!==null))throw invalid();
      if(row.permission_snapshot?.employeeLink?.validUntilMs!==undefined
        &&(!Number.isSafeInteger(row.permission_snapshot.employeeLink.validUntilMs)
          ||row.permission_snapshot.employeeLink.validUntilMs<=Date.now()))throw invalid();
      if(central&&row.test_subject){
        const person=(await client.query(`SELECT * FROM projed_local.people WHERE subject=$1 AND local_user_id=$2`,[row.test_subject,row.local_user_id])).rows[0];
        if(!person)throw invalid();
        assertCentralAuthority(person,row.identity as CentralProof);
      }
      if(row.permission_snapshot?.applicationAdministration){
        const snapshot=row.permission_snapshot.applicationAdministration;
        if(!Number.isSafeInteger(snapshot.expiresAtMs)||snapshot.expiresAtMs<=Date.now())throw invalid();
      }
      await client.query("SELECT set_config('projed.actor_local_user_id',$1,true)",[row.local_user_id]);
      const guard = await client.query('SELECT 1 FROM projed_core.account_authorization_guards WHERE local_user_id=$1 AND active AND revision=$2',[row.local_user_id,row.revision]);
      if (guard.rowCount !== 1) throw invalid();
      return { principalId: row.identity.principalId, localUserId: row.local_user_id,
        ...(google?{principalKind:row.identity.principalKind as 'personal'|'employee',googleSubject:row.google_subject}:{}),
        contextId: row.context_id, entry: row.entry, accountGuardRevision: row.revision,
        expiresAtMs: persistent?Math.min(Date.now()+60_000,
          row.permission_snapshot?.employeeLink?.validUntilMs??Number.MAX_SAFE_INTEGER,
          row.permission_snapshot?.applicationAdministration?.expiresAtMs??Number.MAX_SAFE_INTEGER):Number(row.expires_at_ms), sessionTokenHash: hash(token),
        ...(persistent?{localSessionPolicy:'local-unbounded' as const,localSessionMode:row.local_session_mode as 'solo'|'joint'}:{}) };
    });
  }
  async function login(subject: string, request: IncomingMessage, proof?: CentralProof,
    intent?: {tokenHash:string;claimHash:string}) {
    const token = nonce();
    const tokenHash = hash(token);
    const previous = parseSessionCookie(request,cookieContext).sessionToken;
    const mode=eligibleMode;
    // Platform issues v2 only when its Portal profile allowlist enables this app.
    // The allowlist belongs to Platform, never to a ProJet app environment file.
    const persistent=Boolean(mode&&(!proof||proof.contractVersion==='jenfu.local-host-handoff.v2'));
    if(proof?.contractVersion==='jenfu.local-host-handoff.v2'&&!persistent)throw invalid();
    const exchangeExpiresAtMs=proof?Date.parse(proof.expiresAt):Date.now()+4*60*60*1000;
    const sourceExpiresAtMs=proof?.sourceSessionExpiresAt===null?null:proof?Date.parse(proof.sourceSessionExpiresAt):exchangeExpiresAtMs;
    let expiresAtMs = persistent?exchangeExpiresAtMs:(sourceExpiresAtMs??exchangeExpiresAtMs);
    let cookie = '';
    await transaction(tokenHash, async client => {
      if(persistent){
        await client.query("SELECT set_config('projed.local_session_policy',$1,true),set_config('projed.local_session_mode',$2,true)",
          [LOCAL_POLICY_VERSION,mode]);
      }
      if (previous) {
        await client.query("SELECT set_config('projed.session_token_hash',$1,true)", [hash(previous)]);
        await client.query('UPDATE projed_core.app_sessions SET revoked_at_ms=$1 WHERE token_hash=$2 AND public_origin=$3 AND revoked_at_ms IS NULL',
          [Date.now(), hash(previous), origin]);
      }
      await client.query("SELECT set_config('projed.session_token_hash',$1,true)", [tokenHash]);
      const person = await client.query(`SELECT person.* FROM projed_local.people person WHERE subject=$1 AND source=$2`,
        [subject,proof ? 'central-test' : 'standalone']);
      if (person.rows.length !== 1) throw invalid();
      const row = person.rows[0];
      if (proof) assertCentralAuthority(row,proof);
      if(proof){
        if(!intent)throw invalid();
        await client.query("SELECT set_config('projed.login_token_hash',$1,true)",[intent.tokenHash]);
        await assertLoginPrincipalFence(client,proof.identity.principalId);
      }
      await client.query("SELECT set_config('projed.actor_local_user_id',$1,true)",[row.local_user_id]);
      const guard = await client.query('SELECT revision::text FROM projed_core.account_authorization_guards WHERE local_user_id=$1 AND active',[row.local_user_id]);
      if (guard.rowCount !== 1) throw invalid();
      row.revision = guard.rows[0].revision;
      const context = randomUUID();
      await client.query(`SELECT set_config('projed.actor_principal_id',$1,true),
        set_config('projed.actor_local_user_id',$2,true),set_config('projed.actor_context_id',$3,true),
        set_config('projed.actor_guard_revision',$4,true),set_config('projed.actor_entry','main',true),
        set_config('projed.actor_public_origin',$5,true)`, [subject,row.local_user_id,context,row.revision,origin]);
      let administration: ApplicationAdministratorGrant | null = null;
      if (proof) {
        const verified = await readApplicationAdministrator(client,{
          principalId:proof.identity.principalId,employeeId:proof.identity.employeeId,
        });
        administration = verified ? {...verified,actorPrincipalId:subject} : null;
      } else if (row.application_system_admin === true) {
        administration = await readLocalCalendarAdministration(client,row.local_user_id);
      }
      expiresAtMs = Math.min(expiresAtMs,administration?.expiresAtMs ?? Number.MAX_SAFE_INTEGER);
      cookie = setSessionCookie({...cookieContext,sessionToken:token,expiresAtMs,
        ...(sourceExpiresAtMs!==null?{sourceSessionExpiresAtMs:sourceExpiresAtMs}:{}),...(persistent?{localPersistent:true as const}:{})});
      const permissions = await captureSessionPermissions(client, { principalId:subject, principalKind:'employee', googleSubject:'' },administration,'local');
      await client.query(`INSERT INTO projed_core.app_sessions
        (token_hash,public_origin,entry,local_user_id,test_subject,context_id,account_guard_revision,identity,expires_at_ms,permission_snapshot,session_version,local_session_policy,local_session_mode)
        VALUES($1,$2,'main',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)` ,
        [tokenHash,origin,row.local_user_id,subject,context,row.revision,
          { ...proof,...(proof ? {loginSource:'portal'} : {}),contractVersion:proof?.contractVersion ?? 'projed.standalone.v1',audience:'projed',principalId:subject,
            source:proof ? 'central-test' : 'standalone',sourceSessionExpiresAtMs:sourceExpiresAtMs,
            ...(persistent?{sessionPolicy:{policyVersion:LOCAL_POLICY_VERSION,persistence:'local-unbounded'}}:{}) },
          expiresAtMs,permissions,persistent?3:1,persistent?'local-unbounded':'source-bound',persistent?mode:null]);
      if (intent) {
        await client.query("SELECT set_config('projed.login_token_hash',$1,true)",[intent.tokenHash]);
        const consumed = await client.query(`UPDATE projed_core.app_login_intents
          SET status='consumed',claim_hash=NULL,code_verifier=NULL,completed_session_hash=$1
          WHERE token_hash=$2 AND claim_hash=$3 AND status='processing' AND expires_at_ms>$4`,
          [tokenHash,intent.tokenHash,intent.claimHash,Date.now()]);
        if (consumed.rowCount !== 1) throw invalid();
      }
    });
    return cookie;
  }
  const auth: KernelHttpOptions = {
    readLocalCalendarAdministration,
    resolveActor,
    resolveLogoutIdentity: resolveActor,
    resolveSessionInfo: async (_request,actor) => ({expiresAtMs:actor.expiresAtMs,
      ...(actor.localSessionPolicy==='local-unbounded' && _request.headers['x-jenfu-session-probe'] !== 'v1' ? {setCookie:setSessionCookie({...cookieContext,
        sessionToken:parseSessionCookie(_request,launcherMode).sessionToken!,expiresAtMs:actor.expiresAtMs,localPersistent:true})}:{})}),
    destroySession: async request => {
      const token = parseSessionCookie(request,cookieContext).sessionToken;
      if (token) await store.revokeSession(hash(token),origin,Date.now());
      return { clearCookie:clearSessionCookie(cookieContext) };
    },
    dispatchAuth: async (request, requestId): Promise<{matched:boolean;status?:number;body?:unknown;headers?:Record<string,string>}> => {
      if (request.url === '/api/local-host/config' && request.method === 'GET') {
        if(fixture){const choices=await fixture.choices();if(choices.length)return {matched:true,body:{mode:'standalone',people:choices,source:'DEV023 isolated fixture; not real Google'}};}
        return { matched:true,body:central ? {mode:'integrated'} : { mode:'standalone',people:people.map(person => ({ id:person.key,label:person.label })) } };
      }
      if (central && request.url === '/api/v1/session/login') {
        if (request.method !== 'POST' || request.headers.origin !== origin
          || request.headers.host !== new URL(origin).host) return {matched:true,status:403};
        const body = await readJsonBody(request,2048);
        if (body.entry !== 'main' || Object.keys(body).some(key =>
          !['entry','returnPath','accountSelection','rememberDevice'].includes(key))) throw invalid();
        const returnPath = body.returnPath;
        if (typeof returnPath !== 'string' || !returnPath.startsWith('/') || returnPath.startsWith('//')
          || returnPath.includes('\\') || returnPath.includes('#') || new URL(returnPath,origin).origin !== origin
          || returnPath.length > 1024 || Array.from(returnPath).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)
          || decodeURIComponent(returnPath).includes('\\') || decodeURIComponent(returnPath).startsWith('//')
          || Array.from(decodeURIComponent(returnPath)).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)
          || decodeURIComponent(new URL(returnPath,origin).pathname).startsWith('/api/')) throw invalid();
        const previous = parseSessionCookie(request,cookieContext).sessionToken;
        if (previous) await store.revokeSession(hash(previous),origin,Date.now());
        const token = nonce(), state = nonce(), verifier = nonce();
        await store.begin({tokenHash:hash(token),stateHash:hash(state),entry:'main',publicOrigin:origin,
          returnPath,oldSessionHash:null,codeVerifier:verifier,status:'pending',claimHash:null,completedSessionHash:null,
          expiresAtMs:Date.now()+60000});
        const authorize = new URL(central.brokerOrigin + '/api/sso/authorize');
        authorize.search = new URLSearchParams({response_type:'code',client_id:'projed',
          redirect_uri:origin+'/api/auth/jenfu-sso/callback',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method:'S256'}).toString();
        return {matched:true,body:{data:{authorizationUrl:authorize.toString()}},headers:{'set-cookie':setSessionCookie({
          ...cookieContext,loginToken:token,expiresAtMs:Date.now()+60000})}};
      }
      if (central && request.url?.startsWith('/api/auth/jenfu-sso/callback?')) {
        try {
          const target = new URL(request.url,origin);
          const token = parseSessionCookie(request,cookieContext).loginToken;
          const code = target.searchParams.get('code'), state = target.searchParams.get('state');
          if (request.method !== 'GET' || !token || !code || !/^[A-Za-z0-9_-]{43}$/.test(code) || !state
            || request.headers.host !== new URL(origin).host
            || [...target.searchParams.keys()].sort().join() !== 'code,iss,state'
            || target.searchParams.get('iss') !== central.brokerOrigin+'/api/sso') throw invalid();
          const pending = await store.readLogin(hash(token));
          if (!pending || pending.status !== 'pending' || pending.stateHash !== hash(state)
            || pending.publicOrigin !== origin || pending.expiresAtMs <= Date.now()) throw invalid();
          const response = await fetch(central.brokerOrigin+'/api/sso/token',{method:'POST',redirect:'error',
            // Local Google exchange freshly verifies the provider; allow bounded CLI/network work.
            // One attempt only, still below the 60-second code/intent lifetime.
            signal:AbortSignal.timeout(30000),headers:{'content-type':'application/x-www-form-urlencoded',
              'X-Jenfu-Service-Identity':'Bearer '+central.callerToken},
            body:new URLSearchParams({grant_type:'authorization_code',client_id:'projed',
              redirect_uri:origin+'/api/auth/jenfu-sso/callback',code,code_verifier:pending.codeVerifier!})});
          if (!response.ok) throw invalid();
          const text = await response.text();
          if (text.length > 32768) throw invalid();
          const wire = JSON.parse(text);
          if (wire.contractVersion === 'jenfu.local-google-handoff.v1') {
            parseLocalGoogleProof(wire,central);
            if(eligibleMode!=='joint')throw invalid();
            return googleCallback(database,origin,central,wire,
              {entry:'main',code,codeVerifier:pending.codeVerifier!,callbackOrigin:origin},'joint',true).dispatchAuth(request,requestId);
          }
          if (wire.contractVersion === 'jenfu.sso-handoff.v4') {
            const google = googleCallback(database,origin,central,wire,
              {entry:'main',code,codeVerifier:pending.codeVerifier!,callbackOrigin:origin},launcherMode==='joint'?'joint':undefined);
            return google.dispatchAuth(request,requestId);
          }
          const proof = parseCentralProof(wire,central);
          const claimHash = hash(nonce());
          const intent = await store.claim(hash(token),hash(state),claimHash,Date.now());
          const cookie = await login('projed:central-test:'+proof.identity.identitySubject,request,proof,{tokenHash:hash(token),claimHash});
          return {matched:true,status:303,body:null,headers:{location:intent.returnPath,'set-cookie':cookie}};
        } catch (error) {
          const failure=error as {code?:string;name?:string;message?:string;cause?:{code?:string}};
          console.error(JSON.stringify({event:'local-host-callback-refused',code:failure.code??'CALLBACK_FAILED',
            errorType:typeof failure.name==='string'&&/^[A-Za-z0-9_]{1,80}$/.test(failure.name)?failure.name:'unknown',
            ...(failure.message?{messageSha256:hash(failure.message)}:{}),
            ...(failure.cause?.code?{sqlState:failure.cause.code}:{})}));
          return {matched:true,status:401,body:{error:{code:'IDENTITY_INVALID',requestId,retryable:false}},
          headers:{'set-cookie':clearSessionCookie(cookieContext)}}; }
      }
      if (central && request.url === '/api/local-host/login') return {matched:true,status:404};
      if (request.url !== '/api/local-host/login') return { matched:false };
      try {
        if (request.method !== 'POST' || request.headers.origin !== origin || request.headers.host !== new URL(origin).host) {
          throw new KernelError('ACCESS_DENIED','Local login requires the configured origin',403);
        }
        const body = await readJsonBody(request,2048);
        if(fixture&&Object.keys(body).join()==='person'&&typeof body.person==='string'
          &&(await fixture.choices()).some(person=>person.id===body.person)){
          return{matched:true,body:{data:null},headers:{'set-cookie':await fixture.login(body.person)}};
        }
        if (Object.keys(body).join() !== 'person' || !people.some(person => person.key === body.person)) throw invalid();
        return { matched:true,body:{ data:null },headers:{ 'set-cookie':await login('projed:standalone:' + body.person,request) } };
      } catch (error) {
        if (!(error instanceof KernelError)) console.error(error instanceof Error ? error.message : 'Local login failed');
        const failure = error instanceof KernelError ? error : invalid();
        return { matched:true,status:failure.httpStatus,body:{error:{code:failure.code,requestId,retryable:false}} };
      }
    },
  };
  return auth;
}
