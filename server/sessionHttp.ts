import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import { runActorTransaction, type ActorQueryPort,type ServerActorV1 } from './actorTransaction.js';
import type { RuntimeConfig } from './config.js';
import type { RuntimeDatabase } from './db.js';
import type { TrustedSessionActorResolver } from './domainReadHttp.js';
import { asKernelError, KernelError } from './errors.js';
import { assertExpectedActor } from './expectedActorHttp.js';
import { isSameOriginWrite, readJsonBody } from './domainWriteHttp.js';

export type TrustedSessionDestroyer = (request: IncomingMessage) => Promise<void | { readonly clearCookie: string }>;
export type TrustedSessionLogoutIdentityResolver = (
  request: IncomingMessage,
) => Promise<Pick<ServerActorV1, 'localUserId' | 'contextId'>>;
export type TrustedSessionInfoResolver = (
  request: IncomingMessage,
  actor: ServerActorV1,
) => Promise<{ expiresAtMs: number; rememberedDevice?: true; deviceRenewalDelayMs?: number; setCookie?: string }>;

export interface SessionHttpResult {
  readonly matched: boolean;
  readonly status?: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

type SessionProfileRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at_ms: string;
};

function errorResult(error: unknown, requestId: string, staleSessionRead = false): SessionHttpResult {
  const kernelError = asKernelError(error);
  // Older installed PWA releases only start a fresh SSO flow when the session
  // probe reports an authentication failure. Preserve the precise error code,
  // but expose a stale identity mapping as 401 at this one read boundary so
  // those clients can recover instead of looping on 409. Writes and every
  // other conflict keep their original status.
  const status = staleSessionRead && kernelError.code === 'IDENTITY_MAPPING_CONFLICT'
    ? 401
    : kernelError.httpStatus;
  return {
    matched: true,
    status,
    body: {
      error: {
        code: kernelError.code,
        requestId,
        retryable: status === 429 || status >= 500,
      },
    },
  };
}

function profileData(row: SessionProfileRow, actor: ServerActorV1, expiresAtMs = actor.expiresAtMs, rememberedDevice?: true) {
  const createdAt = Number(row.created_at_ms);
  if (!Number.isSafeInteger(createdAt) || createdAt < 0) {
    throw new KernelError('DOMAIN_DATA_INVALID', 'Stored profile timestamp is invalid', 503);
  }
  return {
    localUserId: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt,
    expiresAt: expiresAtMs,
    ...(actor.localSessionPolicy === 'local-unbounded' ? { session: {
      expiresAt: null,
      persistence: 'local-unbounded',
      policyVersion: 'jenfu.local-session-policy.v1',
    } } : {}),
    ...(rememberedDevice ? { rememberedDevice: true } : {}),
    authContextId: actor.contextId,
    entry: actor.entry,
  };
}

export async function readSessionProfile(
  database: RuntimeDatabase,
  config: RuntimeConfig,
  actor: ServerActorV1,
  displayName?: string,
  expiresAtMs = actor.expiresAtMs,
  rememberedDevice?: true,
) {
  return runActorTransaction(database, config, actor, port=>readOrUpdateSessionProfile(port,actor,displayName,expiresAtMs,rememberedDevice),{readOnly:displayName===undefined});
}
export function normalizeSessionDisplayName(value:unknown):string{
  if(typeof value!=='string'||!value.trim()||value.length>120)throw new KernelError('DOMAIN_DATA_INVALID','displayName is invalid',400);
  return value.trim();
}
export async function readOrUpdateSessionProfile(port:ActorQueryPort,actor:ServerActorV1,displayName?:string,expiresAtMs=actor.expiresAtMs,rememberedDevice?:true){
    const result = displayName === undefined
      ? await port.query<SessionProfileRow>(`
          SELECT id::text, email, display_name,
                 floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms
            FROM projed_core.profiles
           WHERE id = projed_core.current_actor_user_id_v1()
        `)
      : await port.query<SessionProfileRow>(`
          UPDATE projed_core.profiles
             SET display_name = $1, updated_at = now()
           WHERE id = projed_core.current_actor_user_id_v1()
       RETURNING id::text, email, display_name,
                 floor(extract(epoch FROM created_at) * 1000)::bigint::text AS created_at_ms
        `, [displayName]);
    if (result.rows.length !== 1) throw new KernelError('ACTOR_INVALID', 'Session profile is unavailable', 401);
    const profile = profileData(result.rows[0]!, actor, expiresAtMs, rememberedDevice);
    if (!actor.sessionTokenHash || !actor.googleSubject) return profile;
    const names = await port.query<{employee_name: string | null}>(`
      SELECT permission_snapshot #>> '{employeeLink,employeeName}' AS employee_name
        FROM projed_core.app_sessions
       WHERE token_hash=$1 AND context_id=$2::uuid AND local_user_id=$3::uuid AND revoked_at_ms IS NULL
         AND permission_snapshot #>> '{employeeLink,principalId}'=$4
         AND permission_snapshot #>> '{employeeLink,googleSubject}'=$5
    `, [actor.sessionTokenHash,actor.contextId,actor.localUserId,actor.principalId,actor.googleSubject]);
    const employeeName = names.rows[0]?.employee_name;
    return employeeName ? { ...profile, employeeName } : profile;
}

export function createSessionHttpDispatcher(
  config: RuntimeConfig,
  database: RuntimeDatabase,
  resolveActor?: TrustedSessionActorResolver,
  destroySession?: TrustedSessionDestroyer,
  resolveSessionInfo?: TrustedSessionInfoResolver,
  resolveLogoutIdentity?: TrustedSessionLogoutIdentityResolver,
) {
  return async (request: IncomingMessage, requestId: string): Promise<SessionHttpResult> => {
    const isRead = request.url === '/api/v1/session' && request.method === 'GET';
    const isProfileUpdate = request.url === '/api/v1/session/profile' && request.method === 'PATCH';
    const isLogout = request.url === '/api/v1/session/logout' && request.method === 'POST';
    const isSessionPath = request.url === '/api/v1/session'
      || request.url === '/api/v1/session/profile'
      || request.url === '/api/v1/session/logout';
    if (!isRead && !isProfileUpdate && !isLogout) {
      return isSessionPath
        ? { matched: true, status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED', requestId, retryable: false } } }
        : { matched: false };
    }
    if ((isLogout && !destroySession) || (!isLogout && !resolveActor)
        || (isLogout && !resolveLogoutIdentity && !resolveActor)) {
      if (request.method !== 'GET') request.resume();
      return { matched: true, status: 404, body: { error: { code: 'ENDPOINT_UNAVAILABLE', requestId, retryable: false } } };
    }
    if (request.method !== 'GET' && !isSameOriginWrite(request)) {
      request.resume();
      return { matched: true, status: 403, body: { error: { code: 'ACCESS_DENIED', requestId, retryable: false } } };
    }
    try {
      if (isLogout) {
        const logoutIdentity = resolveLogoutIdentity
          ? await resolveLogoutIdentity(request)
          : await resolveActor!(request);
        assertExpectedActor(request, logoutIdentity);
        const destroyed = await destroySession!(request);
        return {
          matched: true,
          status: 200,
          body: { data: null },
          ...(destroyed ? { headers: { 'set-cookie': destroyed.clearCookie } } : {}),
        };
      }
      const actor = await resolveActor!(request);
      if (isRead) {
        if (request.headers['x-projed-expected-account-id'] !== undefined || request.headers['x-projed-expected-context-id'] !== undefined) {
          assertExpectedActor(request, actor);
        }
        // These two previews skip readSessionProfile. Apply the same login and
        // session fence without holding a database lease across a network call.
        const checkSession = () => runActorTransaction(database, config, actor, async () => undefined, {readOnly:true});
        if (request.headers['x-projed-logout-target'] === 'v1') {
          assertExpectedActor(request, actor);
          if (!actor.principalId) throw new KernelError('ACTOR_INVALID', 'Session identity required', 401);
          // Per-request comparison only. Neither the account nor a credential travels in the URL.
          await checkSession();
          const salt = randomBytes(16).toString('hex');
          const digest = createHash('sha256').update(salt + ':' + actor.principalId).digest('hex');
          return { matched: true, status: 200, headers: { 'cache-control': 'no-store' },
            body: { target: salt + '.' + digest } };
        }
        if (request.headers['x-jenfu-agent-status'] === 'v1') {
          if (!(actor.principalKind === 'personal' && actor.employeeId === null ||
              actor.principalKind === 'employee' && typeof actor.employeeId === 'string' && actor.employeeId))
            throw new KernelError('ACTOR_INVALID','Session identity required',401);
          await checkSession();
          const {agentStatus} = await import('./agentStatus.js');
          const body = await agentStatus(actor.principalId,actor.employeeId);
          await checkSession();
          return { matched:true, status:200, headers:{'cache-control':'no-store'}, body };
        }
        const sessionInfo = resolveSessionInfo ? await resolveSessionInfo(request, actor) : undefined;
        const expiresAtMs = sessionInfo?.expiresAtMs ?? actor.expiresAtMs;
        if (!Number.isSafeInteger(expiresAtMs) || (actor.localSessionPolicy!=='local-unbounded'&&expiresAtMs <= Date.now())) {
          throw new KernelError('ACTOR_INVALID', 'Session is invalid or expired', 401);
        }
        return {
          matched: true,
          status: 200,
          body: { data: {
            ...await readSessionProfile(database, config, actor, undefined, expiresAtMs, sessionInfo?.rememberedDevice),
            ...(sessionInfo?.deviceRenewalDelayMs ? { deviceRenewalDelayMs: sessionInfo.deviceRenewalDelayMs } : {}),
          } },
          ...(sessionInfo?.setCookie ? { headers: { 'set-cookie': sessionInfo.setCookie } } : {}),
        };
      }
      assertExpectedActor(request, actor);
      const body = await readJsonBody(request);
      if (Object.keys(body).some(key => key !== 'displayName')) {
        throw new KernelError('DOMAIN_DATA_INVALID', 'displayName is invalid', 400);
      }
      const displayName=normalizeSessionDisplayName(body.displayName);
      const sessionInfo = resolveSessionInfo ? await resolveSessionInfo(request, actor) : undefined;
      const expiresAtMs = sessionInfo?.expiresAtMs ?? actor.expiresAtMs;
      if (!Number.isSafeInteger(expiresAtMs) || (actor.localSessionPolicy!=='local-unbounded'&&expiresAtMs <= Date.now())) {
        throw new KernelError('ACTOR_INVALID', 'Session is invalid or expired', 401);
      }
      return {
        matched: true,
        status: 200,
        body: { data: await readSessionProfile(database, config, actor, displayName, expiresAtMs, sessionInfo?.rememberedDevice) },
        ...(sessionInfo?.setCookie ? { headers: { 'set-cookie': sessionInfo.setCookie } } : {}),
      };
    } catch (error) {
      return errorResult(error, requestId, isRead);
    }
  };
}
