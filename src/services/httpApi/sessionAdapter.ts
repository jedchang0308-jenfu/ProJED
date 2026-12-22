import type { FirestoreUser } from '../../types';
import { HttpApiClient, HttpApiError, type HttpExpectedActor } from './httpApiClient';

export interface HttpSessionProfile extends FirestoreUser {
  expiresAt: number;
  authContextId: string;
  entry: 'main' | 'quick';
  rememberedDevice?: boolean;
  deviceRenewalDelayMs?: number;
  session?: { expiresAt: null; persistence: 'local-unbounded'; policyVersion: 'jenfu.local-session-policy.v1' };
}

export type ProJetAppEntry = 'main' | 'quick';

export interface ProJetSessionAdapter {
  getSession(signal?: AbortSignal): Promise<HttpSessionProfile>;
  verifyBoundActor(accountId: string, entry: ProJetAppEntry, signal?: AbortSignal): Promise<Readonly<HttpExpectedActor>>;
  startLogin(entry: ProJetAppEntry, returnPath?: string, signal?: AbortSignal, rememberDevice?: boolean, accountSelection?: boolean): Promise<string>;
  deviceRenewalDue(): boolean;
  renew(signal?: AbortSignal): Promise<HttpSessionProfile>;
  updateDisplayName(displayName: string, signal?: AbortSignal): Promise<HttpSessionProfile>;
  logout(signal?: AbortSignal): Promise<void>;
}

const LOGIN_URL_QUERY_KEYS = [
  'client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state',
] as const;

function currentOrigin(): string {
  if (typeof window === 'undefined') throw new Error('HTTP_API_LOGIN_ORIGIN_UNAVAILABLE');
  return window.location.origin;
}

export function isLoopback(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/gu, '').toLowerCase();
  return host === 'localhost' || host === '::1' || /^127(?:\.\d{1,3}){3}$/u.test(host);
}

function parseReturnPath(value: string, origin: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 2048
      || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')
      || Array.from(value).some(character => character < ' ' || character.charCodeAt(0) === 127)) {
    throw new Error('HTTP_API_INVALID_LOGIN_RETURN_PATH');
  }
  let parsed: URL;
  try { parsed = new URL(value, origin); }
  catch { throw new Error('HTTP_API_INVALID_LOGIN_RETURN_PATH'); }
  let pathname: string;
  try { pathname = decodeURIComponent(parsed.pathname); }
  catch { throw new Error('HTTP_API_INVALID_LOGIN_RETURN_PATH'); }
  if (parsed.origin !== origin || parsed.username || parsed.password || parsed.hash
      || pathname.startsWith('//') || pathname.includes('\\') || /^\/api(?:\/|$)/iu.test(pathname)) {
    throw new Error('HTTP_API_INVALID_LOGIN_RETURN_PATH');
  }
  return `${parsed.pathname}${parsed.search}`;
}

export function validateLoginAuthorizationUrl(value: unknown, appOrigin: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 4096) {
    throw new Error('HTTP_API_INVALID_LOGIN_URL');
  }
  let app: URL;
  let authorization: URL;
  try {
    app = new URL(appOrigin);
    authorization = new URL(value);
  } catch {
    throw new Error('HTTP_API_INVALID_LOGIN_URL');
  }
  const secureTransport = authorization.protocol === 'https:'
    || (authorization.protocol === 'http:' && app.protocol === 'http:'
      && isLoopback(app.hostname) && isLoopback(authorization.hostname));
  if (authorization.pathname === '/login') {
    const returnTo = authorization.searchParams.get('returnTo');
    if (!secureTransport || authorization.username || authorization.password || authorization.hash
        || [...authorization.searchParams.keys()].length !== 2
        || authorization.searchParams.getAll('reason').length !== 1
        || authorization.searchParams.get('reason') !== 'account-selection'
        || authorization.searchParams.getAll('returnTo').length !== 1
        || !returnTo || !returnTo.startsWith('/api/sso/authorize?')) {
      throw new Error('HTTP_API_INVALID_LOGIN_URL');
    }
    const nested = new URL(returnTo, authorization.origin);
    if (nested.origin !== authorization.origin || nested.pathname !== '/api/sso/authorize') {
      throw new Error('HTTP_API_INVALID_LOGIN_URL');
    }
    // Validate the original PKCE handoff and callback before opening the
    // shared login page, whose normal Google button selects an account.
    validateLoginAuthorizationUrl(nested.toString(), appOrigin);
    return authorization.toString();
  }
  const queryKeys = [...authorization.searchParams.keys()];
  const exactQuery = queryKeys.length === LOGIN_URL_QUERY_KEYS.length
    && LOGIN_URL_QUERY_KEYS.every(key => authorization.searchParams.getAll(key).length === 1)
    && queryKeys.every(key => (LOGIN_URL_QUERY_KEYS as readonly string[]).includes(key));
  const state = authorization.searchParams.get('state') ?? '';
  const challenge = authorization.searchParams.get('code_challenge') ?? '';
  const redirectUri = authorization.searchParams.get('redirect_uri') ?? '';
  let callback: URL | null = null;
  try { callback = new URL(redirectUri); }
  catch { /* Checked below. */ }

  if (!secureTransport || authorization.username || authorization.password || authorization.hash
      || authorization.pathname !== '/api/sso/authorize' || !exactQuery
      || authorization.searchParams.get('client_id') !== 'projed'
      || authorization.searchParams.get('response_type') !== 'code'
      || authorization.searchParams.get('code_challenge_method') !== 'S256'
      || !/^[A-Za-z0-9_-]{43,128}$/u.test(state)
      || !/^[A-Za-z0-9_-]{43}$/u.test(challenge)
      || !callback || callback.origin !== app.origin || callback.pathname !== '/api/auth/jenfu-sso/callback'
      || callback.username || callback.password || callback.search || callback.hash) {
    throw new Error('HTTP_API_INVALID_LOGIN_URL');
  }
  return authorization.toString();
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`HTTP_API_INVALID_${label}`);
  return value as Record<string, unknown>;
}

export function parseSession(value: unknown): HttpSessionProfile {
  const envelope = record(value, 'SESSION_ENVELOPE');
  const data = record(envelope.data, 'SESSION_DATA');
  if (typeof data.localUserId !== 'string' || data.localUserId === ''
      || (data.email !== null && typeof data.email !== 'string')
      || (data.displayName !== null && typeof data.displayName !== 'string')
      || !Number.isSafeInteger(data.createdAt) || Number(data.createdAt) < 0
      || !Number.isSafeInteger(data.expiresAt)
      || typeof data.authContextId !== 'string' || data.authContextId === ''
      || (data.entry !== 'main' && data.entry !== 'quick')) {
    throw new Error('HTTP_API_INVALID_SESSION_DATA');
  }
  const session = data.session === undefined ? null : record(data.session, 'SESSION_POLICY');
  const persistentLocal = session !== null && Object.keys(session).sort().join() === 'expiresAt,persistence,policyVersion'
    && session.expiresAt === null && session.persistence === 'local-unbounded'
    && session.policyVersion === 'jenfu.local-session-policy.v1';
  if ((!persistentLocal && Number(data.expiresAt) <= Date.now())
      || (session !== null && !persistentLocal)) throw new Error('HTTP_API_INVALID_SESSION_DATA');
  if (data.rememberedDevice !== undefined && typeof data.rememberedDevice !== 'boolean') throw new Error('HTTP_API_INVALID_SESSION_DATA');
  return {
    uid: data.localUserId,
    email: data.email,
    ...(typeof data.employeeName === 'string' && data.employeeName ? { employeeName: data.employeeName } : {}),
    displayName: data.displayName,
    createdAt: Number(data.createdAt),
    expiresAt: Number(data.expiresAt),
    authContextId: data.authContextId,
    entry: data.entry,
    ...(data.rememberedDevice !== undefined ? { rememberedDevice: data.rememberedDevice } : {}),
    ...(data.rememberedDevice === true && !persistentLocal && Number.isSafeInteger(data.deviceRenewalDelayMs)
        && Number(data.deviceRenewalDelayMs) > 0 && Number(data.deviceRenewalDelayMs) <= 12 * 60 * 60_000
      ? { deviceRenewalDelayMs: Number(data.deviceRenewalDelayMs) } : {}),
    ...(persistentLocal ? { session: {
      expiresAt: null, persistence: 'local-unbounded' as const,
      policyVersion: 'jenfu.local-session-policy.v1' as const,
    } } : {}),
  };
}

export function createHttpSessionAdapter(client: HttpApiClient): ProJetSessionAdapter {
  let nextRead = 0;
  let renewal: { accountId: string; contextId: string; dueAt: number } | undefined;
  return {
    deviceRenewalDue() {
      const actor = client.getExpectedActor();
      return !renewal || actor?.accountId !== renewal.accountId || actor.contextId !== renewal.contextId
        || Date.now() >= renewal.dueAt;
    },
    async verifyBoundActor(accountId, entry, signal) {
      const expectedActor = client.snapshotExpectedActor();
      if (expectedActor.accountId !== accountId) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      const profile = parseSession(await client.request('/api/v1/session', { expectedActor, signal }));
      if (profile.entry !== entry || profile.uid !== accountId || profile.authContextId !== expectedActor.contextId) {
        throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      }
      return expectedActor;
    },
    async getSession(signal) {
      const read = ++nextRead;
      const previous = client.getExpectedActor();
      const superseded = () => read !== nextRead || client.getExpectedActor() !== previous;
      let session: HttpSessionProfile;
      try {
        session = parseSession(await client.request<unknown>('/api/v1/session', { signal }));
      } catch (error) {
        if (superseded()) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
        // An unavailable probe cannot establish a change of account. Protected
        // requests still authenticate and check their bound actor on the server.
        if (error instanceof HttpApiError && ((error.status === 401 && ['IDENTITY_INVALID', 'ACTOR_INVALID'].includes(error.code))
          || error.status === 403 || (error.status === 409 && ['ACTOR_CHANGED', 'IDENTITY_MAPPING_CONFLICT'].includes(error.code)))) {
          if (previous && !signal?.aborted) client.clearExpectedActor(previous);
        }
        throw error;
      }
      if (superseded()) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      signal?.throwIfAborted();
      renewal = session.deviceRenewalDelayMs ? {
        accountId: session.uid, contextId: session.authContextId, dueAt: Date.now() + session.deviceRenewalDelayMs,
      } : undefined;
      client.bindExpectedActor({ accountId: session.uid, contextId: session.authContextId });
      return session;
    },
    async renew(signal) {
      const actor = client.snapshotExpectedActor();
      const profile = parseSession(await client.request('/api/v1/session/renew', { method: 'POST', body: {}, expectedActor: actor, signal }));
      if (profile.uid !== actor.accountId || profile.authContextId !== actor.contextId) {
        throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      }
      return profile;
    },
    async startLogin(entry, returnPath = '/', signal, rememberDevice = false, accountSelection = false) {
      if (entry !== 'main' && entry !== 'quick') throw new Error('HTTP_API_INVALID_LOGIN_ENTRY');
      const origin = currentOrigin();
      const normalizedReturnPath = parseReturnPath(returnPath, origin);
      ++nextRead;
      client.clearExpectedActor();
      const response = record(await client.request<unknown>('/api/v1/session/login', {
        method: 'POST', body: { entry, returnPath: normalizedReturnPath, ...(accountSelection ? { accountSelection: true } : {}), ...(rememberDevice ? { rememberDevice: true } : {}) }, signal,
      }), 'LOGIN_ENVELOPE');
      if (Object.keys(response).length !== 1) throw new Error('HTTP_API_INVALID_LOGIN_RESPONSE');
      const data = record(response.data, 'LOGIN_DATA');
      if (Object.keys(data).length !== 1) throw new Error('HTTP_API_INVALID_LOGIN_RESPONSE');
      return validateLoginAuthorizationUrl(data.authorizationUrl, origin);
    },
    async updateDisplayName(displayName, signal) {
      const actor = client.snapshotExpectedActor();
      const session = parseSession(await client.request<unknown>('/api/v1/session/profile', {
        method: 'PATCH', body: { displayName }, signal,
      }));
      if (client.getExpectedActor() !== actor || session.uid !== actor.accountId || session.authContextId !== actor.contextId) {
        throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      }
      return session;
    },
    async logout(signal) {
      ++nextRead;
      const retiring = client.getExpectedActor();
      await client.request<unknown>('/api/v1/session/logout', { method: 'POST', signal });
      if (client.getExpectedActor() !== retiring) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      ++nextRead;
      client.clearExpectedActor();
    },
  };
}
