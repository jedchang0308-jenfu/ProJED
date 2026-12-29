import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import test from 'node:test';

import { IdentityConsumer, type IdentityContractPin, type ProducerVerifiedIdentity } from '../../../server/identityConsumer.js';
import { createKernelHttpServer } from '../../../server/http.js';
import type { RuntimeConfig } from '../../../server/config.js';
import type { RuntimeDatabase } from '../../../server/db.js';
import { KernelError } from '../../../server/errors.js';
import { createAppSessionService } from '../../../server/appSessionService.js';
import { REMEMBERED_DEVICE_TTL_MS } from '../../../server/appSessionStore.js';
import type {
  AppSessionStore,
  CompleteLoginInput,
  StoredAppSession,
  StoredLoginIntent,
} from '../../../server/appSessionStore.js';
import type { PlatformHandoffBinding } from '../../../server/platformHandoff.js';
import { PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT, type PlatformPrincipalState } from '../../../server/platformPrincipalState.js';
import { parseSessionCookie, setSessionCookie, sessionCookieName } from '../../../server/sessionCookies.js';

const MAIN_ORIGIN = 'http://127.0.0.1:4100';
const MAIN_COOKIE_NAME=sessionCookieName({environment:'test',publicOrigin:MAIN_ORIGIN});
const QUICK_ORIGIN = 'http://127.0.0.1:4200';
const BROKER_ORIGIN = 'http://127.0.0.1:4300';
const ISSUER = `${BROKER_ORIGIN}/api/sso`;
const USER_ID = '95c1d3df-226a-4e6f-9db5-f0f7f0db9749';
const CONTEXT_ID = '9fcadd06-a3cb-43c2-8d1f-7c17147d0e68';
const BINDING: PlatformHandoffBinding = Object.freeze({
  contractVersion: 'jenfu.sso-handoff.v4',
  manifestSha256: 'a'.repeat(64),
  issuer: ISSUER,
  audience: 'projed',
});
const PIN: IdentityContractPin = Object.freeze({ ...BINDING });
const CODE = Buffer.alloc(32, 17).toString('base64url');

function digest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function identityAt(nowMs: number, overrides: Partial<ProducerVerifiedIdentity> = {}): ProducerVerifiedIdentity {
  return Object.freeze({
    contractVersion: BINDING.contractVersion,
    manifestSha256: BINDING.manifestSha256,
    issuer: BINDING.issuer,
    audience: BINDING.audience,
    identityIssuer: 'https://accounts.google.com',
    identitySubject: 'google-subject-001',
    principalId: 'projed-principal-001',
    principalKind: 'personal',
    googleSubject: 'google-subject-001',
    employeeId: null,
    authEpoch: 4,
    authenticatedAtMs: nowMs - 30_000,
    revokedBeforeMs: null,
    sourceSessionExpiresAtMs: nowMs + 8 * 60 * 60 * 1000,
    issuedAtMs: nowMs - 1_000,
    expiresAtMs: nowMs + 60_000,
    currentStateExpiresAtMs: nowMs + 10_000,
    mappingRevision: '7',
    ...overrides,
  });
}

function stateFor(identity: ProducerVerifiedIdentity, readAtMs: number): PlatformPrincipalState {
  return Object.freeze({
    contractVersion: PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT.contractVersion,
    principalId: identity.principalId,
    principalKind: identity.principalKind,
    employeeId: identity.employeeId,
    identityIssuer: identity.identityIssuer,
    identitySubject: identity.identitySubject,
    googleSubject: identity.googleSubject,
    mappingRevision: identity.mappingRevision,
    authEpoch: identity.authEpoch,
    revokedBefore: identity.revokedBeforeMs === null ? null : new Date(identity.revokedBeforeMs).toISOString(),
    readAt: new Date(readAtMs).toISOString(),
  });
}

class FakeAppSessionStore implements AppSessionStore {
  readonly intents = new Map<string, StoredLoginIntent>();
  readonly sessions = new Map<string, StoredAppSession>();
  readonly calls: string[] = [];
  claimUnknownAfterCommit = false;
  completeUnknownAfterCommit = false;
  cancelRaceToConsumed = false;
  localUserId = USER_ID;
  guardRevision = '3';

  async begin(intent: StoredLoginIntent): Promise<void> {
    this.calls.push('begin');
    if (intent.oldSessionHash !== null) {
      for (const [hash, existing] of this.intents) {
        if (existing.oldSessionHash === intent.oldSessionHash
            && (existing.status === 'pending' || existing.status === 'processing')) {
          this.intents.set(hash, { ...existing, status: 'cancelled', claimHash: null, codeVerifier: null });
        }
      }
    }
    if (this.intents.has(intent.tokenHash)) throw new Error('duplicate intent');
    this.intents.set(intent.tokenHash, { ...intent });
  }

  async readLogin(tokenHash: string): Promise<StoredLoginIntent | null> {
    this.calls.push('readLogin');
    const intent = this.intents.get(tokenHash);
    return intent ? { ...intent } : null;
  }

  async claim(tokenHash: string, stateHash: string, claimHash: string, nowMs: number): Promise<StoredLoginIntent> {
    this.calls.push('claim');
    const intent = this.intents.get(tokenHash);
    if (!intent || intent.status !== 'pending' || intent.expiresAtMs <= nowMs || intent.stateHash !== stateHash) {
      throw new KernelError('ACTOR_CHANGED', 'intent lost', 409);
    }
    const claimed = { ...intent, status: 'processing' as const, claimHash };
    this.intents.set(tokenHash, claimed);
    if (this.claimUnknownAfterCommit) {
      this.claimUnknownAfterCommit = false;
      throw new KernelError('DB_COMMIT_UNKNOWN', 'claim result unknown', 503);
    }
    return { ...claimed };
  }

  async cancel(tokenHash: string, publicOrigin: string, nowMs: number): Promise<StoredLoginIntent | null> {
    // Cancellation removes the intent even when it has already expired.
    void nowMs;
    this.calls.push('cancel');
    const intent = this.intents.get(tokenHash);
    if (!intent || intent.publicOrigin !== publicOrigin) return null;
    if (this.cancelRaceToConsumed) {
      this.cancelRaceToConsumed = false;
      const consumed = {
        ...intent,
        status: 'consumed' as const,
        claimHash: null,
        codeVerifier: null,
        completedSessionHash: 'f'.repeat(64),
      };
      this.intents.set(tokenHash, consumed);
      return { ...consumed };
    }
    if (intent.status === 'pending' || intent.status === 'processing') {
      const cancelled = { ...intent, status: 'cancelled' as const, claimHash: null, codeVerifier: null };
      this.intents.set(tokenHash, cancelled);
      return { ...cancelled };
    }
    return { ...intent };
  }

  async reject(tokenHash: string, claimHash: string): Promise<void> {
    this.calls.push('reject');
    const intent = this.intents.get(tokenHash);
    if (intent?.status === 'processing' && intent.claimHash === claimHash) {
      this.intents.set(tokenHash, { ...intent, status: 'rejected' });
    }
  }

  async complete(input: CompleteLoginInput): Promise<StoredAppSession> {
    this.calls.push('complete');
    const intent = this.intents.get(input.tokenHash);
    if (!intent || intent.status !== 'processing' || intent.stateHash !== input.stateHash
        || intent.claimHash !== input.claimHash || intent.expiresAtMs <= input.nowMs) {
      throw new KernelError('ACTOR_CHANGED', 'completion lost cancellation fence', 409);
    }
    if (intent.oldSessionHash) {
      const oldSession = this.sessions.get(intent.oldSessionHash);
      if (!oldSession || oldSession.revokedAtMs !== null || oldSession.publicOrigin !== intent.publicOrigin) {
        throw new KernelError('ACTOR_CHANGED', 'old session changed', 409);
      }
      if (oldSession.entry !== intent.entry) throw new KernelError('ACTOR_CHANGED', 'old Session entry changed', 409);
      this.sessions.set(intent.oldSessionHash, { ...oldSession, revokedAtMs: input.nowMs });
    }
    const session: StoredAppSession = Object.freeze({
      tokenHash: input.sessionTokenHash,
      publicOrigin: intent.publicOrigin,
      entry: intent.entry,
      localUserId: this.localUserId,
      contextId: input.contextId,
      accountGuardRevision: this.guardRevision,
      identity: input.identity,
      expiresAtMs: intent.rememberDevice ? input.nowMs + REMEMBERED_DEVICE_TTL_MS : input.identity.sourceSessionExpiresAtMs,
      ...(intent.rememberDevice ? { rememberedDevice: true as const } : {}),
      revokedAtMs: null,
    });
    this.sessions.set(session.tokenHash, session);
    this.intents.set(input.tokenHash, {
      ...intent,
      status: 'consumed',
      claimHash: null,
      codeVerifier: null,
      completedSessionHash: session.tokenHash,
    });
    if (this.completeUnknownAfterCommit) {
      this.completeUnknownAfterCommit = false;
      throw new KernelError('DB_COMMIT_UNKNOWN', 'completion result unknown', 503);
    }
    return { ...session };
  }

  async readSession(tokenHash: string): Promise<StoredAppSession | null> {
    this.calls.push('readSession');
    const session = this.sessions.get(tokenHash);
    return session ? { ...session } : null;
  }

  readonly meetingRuns = new Map<string, StoredAppSession>();
  async readMeetingRunSession(runId: string): Promise<StoredAppSession | null> {
    this.calls.push('readMeetingRunSession');
    return this.meetingRuns.get(runId) ?? null;
  }

  renewUnknownAfterCommit = false;
  async renewSession(expected: StoredAppSession, nowMs: number): Promise<StoredAppSession> {
    this.calls.push('renewSession');
    const stored = this.sessions.get(expected.tokenHash);
    if (!stored?.rememberedDevice || stored.revokedAtMs !== null || stored.expiresAtMs <= nowMs) throw new KernelError('IDENTITY_INVALID','expired',401);
    const renewed = { ...stored, expiresAtMs: Math.max(stored.expiresAtMs, nowMs + REMEMBERED_DEVICE_TTL_MS) };
    this.sessions.set(stored.tokenHash,renewed);
    if (this.renewUnknownAfterCommit) { this.renewUnknownAfterCommit = false; throw new KernelError('DB_COMMIT_UNKNOWN','unknown',503); }
    return renewed;
  }

  async revokeSession(tokenHash: string, publicOrigin: string, nowMs: number): Promise<boolean> {
    this.calls.push('revokeSession');
    const session = this.sessions.get(tokenHash);
    if (!session || session.publicOrigin !== publicOrigin || session.revokedAtMs !== null) {
      return false;
    }
    this.sessions.set(tokenHash, { ...session, revokedAtMs: nowMs });
    return true;
  }

  seedSession(session: StoredAppSession): void {
    this.sessions.set(session.tokenHash, { ...session });
  }
}

type Fixture = ReturnType<typeof fixture>;

function fixture(input: { production?: boolean; localSessionMode?: 'joint'; rememberedDeviceEnabled?: boolean; pins?: readonly IdentityContractPin[]; origins?: { main: string; quick: string };
  allowedOrigins?: import('../../../server/appSessionService.js').AppSessionOrigins } = {}) {
  let nowMs = Date.now();
  const binding = input.production ? {...BINDING,issuer:'https://portal.example.test/api/sso'} : BINDING;
  let identity = identityAt(nowMs,{issuer:binding.issuer,...(input.production?{loginSource:'portal' as const}:{})});
  let state = stateFor(identity, nowMs);
  let stateUnavailable = false;
  let stateReadCount = 0;
  let mappingReadCount = 0;
  let producerCallCount = 0;
  const producerInputs: unknown[] = [];
  let contextCallCount = 0;
  let verifyGate: (() => Promise<void>) | null = null;
  const store = new FakeAppSessionStore();
  const pins = input.pins ?? [input.production ? binding : PIN];
  const origins = input.origins ?? { main: MAIN_ORIGIN, quick: QUICK_ORIGIN };
  const mappings = {
    async resolve(key: Pick<ProducerVerifiedIdentity, 'principalId' | 'identityIssuer' | 'identitySubject' | 'googleSubject' | 'mappingRevision'>) {
      mappingReadCount += 1;
      assert.deepEqual(key, {
        principalId: identity.principalId,
        identityIssuer: identity.identityIssuer,
        identitySubject: identity.identitySubject,
        googleSubject: identity.googleSubject,
        mappingRevision: identity.mappingRevision,
      });
      return {
        status: 'active' as const,
        principalId: identity.principalId,
        identityIssuer: identity.identityIssuer,
        identitySubject: identity.identitySubject,
        googleSubject: identity.googleSubject,
        mappingRevision: identity.mappingRevision,
        localUserId: store.localUserId,
        accountGuardRevision: store.guardRevision,
      };
    },
  };
  const consumer = new IdentityConsumer({
    pins,
    verifier: {
      async verify(producerInput) {
        producerCallCount += 1;
        producerInputs.push(producerInput);
        if (verifyGate) await verifyGate();
        await states.readCurrent({identityIssuer:identity.identityIssuer,identitySubject:identity.identitySubject,principalId:identity.principalId});
        return identity;
      },
    },
    mappings,
    now: () => nowMs,
  });
  const states = {
    async readCurrent(key: { identityIssuer: string; identitySubject: string; principalId: string }) {
      stateReadCount += 1;
      if (stateUnavailable) throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'state unavailable', 503);
      assert.deepEqual(key, {
        identityIssuer: identity.identityIssuer,
        identitySubject: identity.identitySubject,
        principalId: identity.principalId,
      });
      return state;
    },
  };
  const service = createAppSessionService({
    store,
    rememberedDeviceEnabled: input.rememberedDeviceEnabled,
    consumer,
    mappings,
    binding,
    pins,
    origins: input.allowedOrigins ?? origins,
    environment: input.production?'production':input.localSessionMode?'development':'test',
    ...(input.localSessionMode?{localSessionMode:input.localSessionMode}:{}),
    readSessionProfile: async (actor,expiresAtMs,rememberedDevice) => ({ localUserId:actor.localUserId,email:null,displayName:null,createdAt:0,authContextId:actor.contextId,entry:actor.entry,expiresAt:expiresAtMs,rememberedDevice }),
    now: () => nowMs,
    createContextId: () => {
      contextCallCount += 1;
      return CONTEXT_ID;
    },
  });

  return {
    service,
    store,
    origins,
    setNow(value: number) {
      nowMs = value;
      state = stateFor(identity, nowMs);
    },
    setIdentity(next: ProducerVerifiedIdentity) {
      identity = next;
      state = stateFor(identity, nowMs);
    },
    setState(next: PlatformPrincipalState) { state = next; },
    setStateUnavailable(value: boolean) { stateUnavailable = value; },
    setVerifyGate(gate: (() => Promise<void>) | null) { verifyGate = gate; },
    counts: () => ({ stateReadCount, mappingReadCount, producerCallCount, contextCallCount }),
    producerInputs,
    identity: () => identity,
    now: () => nowMs,
  };
}

function request(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body = '',
): IncomingMessage {
  const stream = Readable.from(body.length > 0 ? [Buffer.from(body)] : []);
  return Object.assign(stream, { method, url, headers }) as unknown as IncomingMessage;
}

function host(origin: string): string {
  return new URL(origin).host;
}

function cookieValue(result: { headers?: Readonly<Record<string, string>> }): string {
  const setCookie = result.headers?.['set-cookie'];
  assert.ok(setCookie);
  return setCookie.split(';', 1)[0]!;
}

function tokensFromCookie(cookie: string) {
  return parseSessionCookie({ headers: { cookie:cookie.replace(/^__projed_local_[a-f0-9]{16}=/u,'__session=') } });
}

function loginRequest(
  publicOrigin: string,
  entry: 'main' | 'quick',
  cookie?: string,
  returnPath?: string,
  accountSelection?: unknown,
): IncomingMessage {
  const body = JSON.stringify({ entry, ...(returnPath === undefined ? {} : { returnPath }), ...(accountSelection === undefined ? {} : { accountSelection }) });
  return request('POST', '/api/v1/session/login', {
    origin: publicOrigin,
    host: host(publicOrigin),
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(body)),
    ...(cookie ? { cookie } : {}),
  }, body);
}

function callbackRequest(publicOrigin: string, cookie: string, state: string, issuer = ISSUER): IncomingMessage {
  return callbackQueryRequest(publicOrigin, cookie, [['code', CODE], ['state', state], ['iss', issuer]]);
}

function callbackQueryRequest(
  publicOrigin: string,
  cookie: string,
  entries: readonly (readonly [string, string])[],
): IncomingMessage {
  const query = new URLSearchParams(entries.map(([name, value]): [string, string] => [name, value]));
  return request('GET', `/api/auth/jenfu-sso/callback?${query}`, {
    host: host(publicOrigin),
    cookie,
  });
}

function callbackCancelRequest(publicOrigin: string, cookie: string, state: string, issuer = ISSUER): IncomingMessage {
  return callbackQueryRequest(publicOrigin, cookie, [['error', 'access_denied'], ['state', state], ['iss', issuer]]);
}

function logoutRequest(publicOrigin: string, cookie: string): IncomingMessage {
  return request('POST', '/api/v1/session/logout', {
    host: host(publicOrigin),
    origin: publicOrigin,
    'sec-fetch-site': 'same-origin',
    cookie,
    'x-projed-expected-account-id': USER_ID,
    'x-projed-expected-context-id': CONTEXT_ID,
  });
}

async function start(f: Fixture, entry: 'main' | 'quick' = 'main', cookie?: string, returnPath?: string) {
  const result = await f.service.dispatchAuth(
    loginRequest(f.origins[entry], entry, cookie, returnPath),
    'login-request',
  );
  return result;
}

function authorizationFrom(result: Awaited<ReturnType<Fixture['service']['dispatchAuth']>>): URL {
  assert.equal(result.status, 200);
  const body = result.body as { data: { authorizationUrl: string } };
  return new URL(body.data.authorizationUrl);
}

function intentFrom(f: Fixture, cookie: string): StoredLoginIntent {
  const tokens = tokensFromCookie(cookie);
  assert.ok(tokens.loginToken);
  const intent = f.store.intents.get(digest(tokens.loginToken));
  assert.ok(intent);
  return intent;
}

test('expired invite callback returns to the trusted invite without redeeming a code', async () => {
  const f = fixture();
  const path = '/?boardInviteToken=' + 'a'.repeat(43);
  const login = await start(f, 'main', undefined, path);
  const state = authorizationFrom(login).searchParams.get('state')!;
  const cookie = cookieValue(login);
  f.setNow(intentFrom(f, cookie).expiresAtMs + 1);
  const callback = await f.service.dispatchAuth(callbackRequest(f.origins.main, cookie, state), 'expired-invite');
  assert.equal(callback.status, 303);
  assert.equal(callback.headers?.location, f.origins.main + path + '&inviteLogin=retry');
  assert.equal(intentFrom(f, cookie).status, 'cancelled');
});

test('Google account selection routes Main and Quick through the shared login without changing the PKCE callback', async () => {
  for (const entry of ['main', 'quick'] as const) {
    const f = fixture();
    const login = await f.service.dispatchAuth(loginRequest(f.origins[entry], entry, undefined, '/', true), 'select-google');
    const url = authorizationFrom(login);
    assert.equal(url.origin, BROKER_ORIGIN);
    assert.equal(url.pathname, '/login');
    assert.equal(url.searchParams.get('reason'), 'account-selection');
    const nested = new URL(url.searchParams.get('returnTo')!, url.origin);
    assert.equal(nested.pathname, '/api/sso/authorize');
    assert.deepEqual([...url.searchParams.keys()].sort(),['reason','returnTo']);
    assert.deepEqual([...nested.searchParams.keys()].sort(),[
      'client_id','code_challenge','code_challenge_method','redirect_uri','response_type','state',
    ]);
    assert.equal(nested.searchParams.get('client_id'), 'projed');
    assert.equal(nested.searchParams.get('redirect_uri'), `${f.origins[entry]}/api/auth/jenfu-sso/callback`);
    const callback = await f.service.dispatchAuth(callbackRequest(f.origins[entry], cookieValue(login), nested.searchParams.get('state')!), 'google-callback');
    assert.equal(callback.status, 303);
    assert.equal(callback.headers?.location, `${f.origins[entry]}/`);
  }
});

test('joint persistent native Session survives elapsed proof horizons, refreshes cookie without upstream reads and rejects guard drift',async()=>{
  const f=fixture({localSessionMode:'joint'});
  const token=Buffer.alloc(32,61).toString('base64url');
  const stored:StoredAppSession={tokenHash:digest(token),publicOrigin:MAIN_ORIGIN,entry:'main',localUserId:USER_ID,
    contextId:CONTEXT_ID,accountGuardRevision:'3',identity:f.identity(),expiresAtMs:f.identity().sourceSessionExpiresAtMs,
    revokedAtMs:null,localSessionPolicy:'local-unbounded',localSessionMode:'joint'};
  f.store.seedSession(stored);
  f.setNow(f.now()+401*24*60*60*1000);
  const req=request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_joint='+token});
  const actor=await f.service.resolveActor(req);
  assert.equal(actor.localSessionPolicy,'local-unbounded');
  const info=await f.service.resolveSessionInfo(req,actor);
  assert.match(info.setCookie!,/^__projed_session_joint=.*Max-Age=34560000$/);
  const passive=request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_joint='+token,'x-jenfu-session-probe':'v1'});
  assert.equal((await f.service.resolveSessionInfo(passive,await f.service.resolveActor(passive))).setCookie === undefined,true);
  assert.equal(f.counts().stateReadCount,0);assert.equal(f.counts().producerCallCount,0);
  f.store.guardRevision='4';
  await assert.rejects(f.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_joint='+token})),{code:'IDENTITY_MAPPING_CONFLICT'});
  await assert.rejects(f.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_solo='+token})),{code:'IDENTITY_INVALID'});
  f.store.guardRevision='3';
  const deadline=f.now()+1000;
  for(const permissionSnapshot of [{employeeLink:{validUntilMs:deadline}},{applicationAdministration:{expiresAtMs:deadline}}]){
    f.store.seedSession({...stored,permissionSnapshot});
    const actor=await f.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_joint='+token}));
    assert.equal(actor.expiresAtMs,deadline);
  }
  f.setNow(deadline);
  await assert.rejects(f.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie:'__projed_session_joint='+token})),{code:'IDENTITY_INVALID'});
});

test('personal login creates exact authorize URL and one callback yields an eight-hour AppSession', async () => {
  const f = fixture();
  const login = await start(f, 'main', undefined, '/boards?view=mine');
  const authorize = authorizationFrom(login);
  assert.equal(authorize.origin, BROKER_ORIGIN);
  assert.equal(authorize.pathname, '/api/sso/authorize');
  assert.deepEqual([...authorize.searchParams.keys()], [
    'response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method',
  ]);
  assert.equal(authorize.searchParams.get('client_id'), 'projed');
  assert.equal(authorize.searchParams.has('prompt'), false, 'older installed PWAs keep their strict six-field URL');
  assert.equal(authorize.searchParams.get('response_type'), 'code');
  assert.equal(authorize.searchParams.get('redirect_uri'), `${MAIN_ORIGIN}/api/auth/jenfu-sso/callback`);
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(Buffer.byteLength(authorize.toString()), authorize.toString().length);
  assert.ok(Buffer.byteLength(authorize.toString()) <= 1024);

  const cookie = cookieValue(login);
  const tokens = tokensFromCookie(cookie);
  assert.ok(tokens.loginToken);
  assert.equal(tokens.sessionToken, undefined);
  const intent = intentFrom(f, cookie);
  assert.equal(intent.status, 'pending');
  assert.equal(intent.expiresAtMs, f.now() + 5 * 60 * 1000);
  assert.ok(intent.codeVerifier);
  assert.equal(authorize.searchParams.get('state')?.length, 43);
  assert.equal(authorize.searchParams.get('code_challenge'), createHash('sha256').update(intent.codeVerifier!, 'ascii').digest('base64url'));
  assert.equal((login.body as { data: { authorizationUrl: string } }).data.authorizationUrl.includes(intent.codeVerifier!), false);
  assert.equal(JSON.stringify(login.body).includes(tokens.loginToken!), false);

  const callback = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookie, authorize.searchParams.get('state')!),
    'callback-request',
  );
  assert.equal(callback.status, 303);
  assert.equal(callback.headers?.location, `${MAIN_ORIGIN}/boards?view=mine`);
  assert.match(callback.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=[A-Za-z0-9_-]{43};/u);
  const newCookie = cookieValue(callback);
  const sessionToken = tokensFromCookie(newCookie).sessionToken;
  assert.ok(sessionToken);
  assert.equal(tokensFromCookie(newCookie).loginToken, undefined);
  const stored = f.store.sessions.get(digest(sessionToken));
  assert.ok(stored);
  assert.equal(stored.identity.principalKind, 'personal');
  assert.equal(stored.identity.employeeId, null);
  assert.equal(stored.expiresAtMs, f.identity().sourceSessionExpiresAtMs);
  assert.equal(stored.contextId, CONTEXT_ID);
  assert.equal(f.store.intents.get(intent.tokenHash)?.status, 'consumed');
  assert.equal(f.counts().producerCallCount, 1);
  assert.deepEqual(f.producerInputs[0], {
    entry: 'main', code: CODE, codeVerifier: intent.codeVerifier, callbackOrigin: MAIN_ORIGIN,
  });

  const replay = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookie, authorize.searchParams.get('state')!),
    'callback-replay',
  );
  assert.equal(replay.status, 409);
  assert.match(replay.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.counts().producerCallCount, 1);
});

test('owner-v4 verified email survives Session shape and unknown-completion readback', async () => {
  const f = fixture();
  f.setIdentity(identityAt(f.now(), { verifiedEmail: 'person@example.test' }));
  f.store.completeUnknownAfterCommit = true;
  const login = await start(f);
  const authorize = authorizationFrom(login);
  const callback = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'verified-email-callback',
  );

  assert.equal(callback.status, 303);
  const sessionToken = tokensFromCookie(cookieValue(callback)).sessionToken;
  assert.ok(sessionToken);
  assert.equal(f.store.sessions.get(digest(sessionToken))?.identity.verifiedEmail, 'person@example.test');
  assert.equal(f.counts().producerCallCount, 1);
});

test('first login resolves its actual new UUID only after atomic completion, including a lost commit response', async () => {
  const f = fixture();
  f.setIdentity(identityAt(f.now(), { verifiedEmail: 'first@example.test' }));
  f.store.localUserId = '11111111-1111-4111-8111-111111111113';
  f.store.guardRevision = '1';
  f.store.completeUnknownAfterCommit = true;
  const complete = f.store.complete.bind(f.store);
  f.store.complete = async input => {
    assert.equal(f.counts().mappingReadCount, 0);
    assert.equal(Object.hasOwn(input, 'verified'), false);
    assert.deepEqual(input.identity, f.identity());
    return complete(input);
  };
  const login = await start(f);
  const callback = await f.service.dispatchAuth(callbackRequest(MAIN_ORIGIN, cookieValue(login),
    authorizationFrom(login).searchParams.get('state')!), 'first-login-lost-response');
  assert.equal(callback.status, 303);
  const token = tokensFromCookie(cookieValue(callback)).sessionToken!;
  assert.equal(f.store.sessions.get(digest(token))?.localUserId, f.store.localUserId);
  assert.equal(f.counts().mappingReadCount, 1);
  assert.equal(f.counts().producerCallCount, 1);
  assert.equal(f.store.calls.filter(call => call === 'complete').length, 1);
});

test('unknown completion never issues a cookie for absent or mismatched Session/account readback', async () => {
  for (const mismatch of ['absent', 'uuid', 'guard', 'context', 'identity'] as const) {
    const f = fixture();
    const complete = f.store.complete.bind(f.store);
    f.store.complete = async input => {
      if (mismatch === 'absent') throw new KernelError('DB_COMMIT_UNKNOWN', 'No committed result', 503);
      const row = await complete(input);
      const change = mismatch === 'uuid' ? { localUserId: '11111111-1111-4111-8111-111111111114' }
        : mismatch === 'guard' ? { accountGuardRevision: '4' }
        : mismatch === 'context' ? { contextId: '11111111-1111-4111-8111-111111111115' }
        : { identity: { ...row.identity, googleSubject: 'different-google-subject' } };
      f.store.sessions.set(row.tokenHash, { ...row, ...change });
      throw new KernelError('DB_COMMIT_UNKNOWN', 'Lost response', 503);
    };
    const login = await start(f);
    const callback = await f.service.dispatchAuth(callbackRequest(MAIN_ORIGIN, cookieValue(login),
      authorizationFrom(login).searchParams.get('state')!), `unknown-${mismatch}`);
    assert.equal(callback.status, 503, mismatch);
    assert.equal(callback.headers?.['set-cookie'], undefined, mismatch);
    assert.equal(f.counts().producerCallCount, 1, mismatch);
    assert.equal(f.store.calls.filter(call => call === 'complete').length, mismatch === 'absent' ? 0 : 1, mismatch);
  }
});

test('broker access_denied callback cancels the pending intent and returns to the exact app path', async () => {
  const f = fixture();
  const login = await start(f, 'main', undefined, '/boards?view=mine');
  const authorize = authorizationFrom(login);
  const intent = intentFrom(f, cookieValue(login));
  const before = f.counts();

  const cancelled = await f.service.dispatchAuth(
    callbackCancelRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'cancel-callback',
  );

  assert.equal(cancelled.status, 303);
  assert.equal(cancelled.headers?.location, `${MAIN_ORIGIN}/boards?view=mine`);
  assert.match(cancelled.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.store.intents.get(intent.tokenHash)?.status, 'cancelled');
  assert.ok(f.store.calls.includes('cancel'));
  assert.deepEqual(f.counts(), before);
});

test('broker access_denied callback cancels a processing intent before it can complete', async () => {
  const f = fixture();
  const login = await start(f);
  const authorize = authorizationFrom(login);
  const intent = intentFrom(f, cookieValue(login));
  const claimHash = digest('in-flight-callback');
  const processing = await f.store.claim(intent.tokenHash, intent.stateHash, claimHash, f.now());
  assert.equal(processing.status, 'processing');

  const cancelled = await f.service.dispatchAuth(
    callbackCancelRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'cancel-processing-callback',
  );

  assert.equal(cancelled.status, 303);
  const stored = f.store.intents.get(intent.tokenHash);
  assert.equal(stored?.status, 'cancelled');
  assert.equal(stored?.claimHash, null);
  assert.equal(stored?.codeVerifier, null);
  assert.equal(f.store.calls.filter((call) => call === 'cancel').length, 1);
  assert.equal(f.store.calls.includes('complete'), false);
  assert.equal(f.counts().producerCallCount, 0);
});

test('broker cancellation preserves a valid existing Session without checking current account state', async () => {
  const f = fixture();
  const oldToken = Buffer.alloc(32, 121).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: f.identity(),
    expiresAtMs: f.now() + 60 * 60 * 1000, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const login = await start(f, 'main', `${MAIN_COOKIE_NAME}=${oldToken}`, '/tasks');
  const authorize = authorizationFrom(login);
  const intent = intentFrom(f, cookieValue(login));
  const before = f.counts();

  const cancelled = await f.service.dispatchAuth(
    callbackCancelRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'cancel-existing-session',
  );

  assert.equal(cancelled.status, 303);
  assert.equal(cancelled.headers?.location, `${MAIN_ORIGIN}/tasks`);
  const returnedTokens = tokensFromCookie(cookieValue(cancelled));
  assert.equal(returnedTokens.sessionToken, oldToken);
  assert.equal(returnedTokens.loginToken, undefined);
  assert.equal(f.store.sessions.get(intent.oldSessionHash!)?.revokedAtMs, null);
  assert.equal(f.store.intents.get(intent.tokenHash)?.status, 'cancelled');
  assert.deepEqual(f.counts(), before);
});

test('broker cancellation accepts only exact access_denied callback keys and issuer', async () => {
  const invalidCaseNames = ['unknown error', 'mixed success and cancel', 'duplicate state', 'extra field', 'wrong issuer'];
  for (const [index, name] of invalidCaseNames.entries()) {
    const f = fixture();
    const login = await start(f);
    const authorize = authorizationFrom(login);
    const state = authorize.searchParams.get('state')!;
    const invalidQueries: ReadonlyArray<ReadonlyArray<readonly [string, string]>> = [
      [['error', 'consent_required'], ['state', state], ['iss', ISSUER]],
      [['error', 'access_denied'], ['code', CODE], ['state', state], ['iss', ISSUER]],
      [['error', 'access_denied'], ['state', state], ['state', state], ['iss', ISSUER]],
      [['error', 'access_denied'], ['state', state], ['iss', ISSUER], ['extra', 'value']],
      [['error', 'access_denied'], ['state', state], ['iss', `${ISSUER}/wrong`]],
    ];
    const rejected = await f.service.dispatchAuth(
      callbackQueryRequest(MAIN_ORIGIN, cookieValue(login), invalidQueries[index]!),
      `invalid-cancel-${index}`,
    );
    assert.equal(rejected.status, 401, name);
    assert.equal(f.store.intents.get(intentFrom(f, cookieValue(login)).tokenHash)?.status, 'pending', name);
    assert.equal(f.store.calls.includes('cancel'), false, name);
    assert.equal(f.counts().producerCallCount, 0, name);
  }
});

test('cancellation race with a consumed intent uses consumed recovery and never reports cancel success', async () => {
  const f = fixture();
  const login = await start(f);
  const authorize = authorizationFrom(login);
  const intent = intentFrom(f, cookieValue(login));
  f.store.cancelRaceToConsumed = true;

  const result = await f.service.dispatchAuth(
    callbackCancelRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'cancel-consumed-race',
  );

  assert.equal(result.status, 409);
  assert.match(result.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(result.headers?.location, undefined);
  assert.equal(f.store.intents.get(intent.tokenHash)?.status, 'consumed');
  assert.equal(f.counts().producerCallCount, 0);
});

test('claim and complete commit-unknown readbacks resume once without retry or duplicate exchange', async () => {
  const f = fixture();
  f.store.claimUnknownAfterCommit = true;
  f.store.completeUnknownAfterCommit = true;
  const login = await start(f);
  const authorize = authorizationFrom(login);
  const callback = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'unknown-commit-callback',
  );
  assert.equal(callback.status, 303);
  assert.equal(f.store.calls.filter((call) => call === 'claim').length, 1);
  assert.equal(f.store.calls.filter((call) => call === 'complete').length, 1);
  assert.equal(f.store.calls.filter((call) => call === 'readLogin').length, 3);
  assert.equal(f.store.calls.filter((call) => call === 'readSession').length, 1);
  assert.equal(f.counts().producerCallCount, 1);
  assert.ok(f.store.sessions.has(digest(tokensFromCookie(cookieValue(callback)).sessionToken!)));
});

test('login preserves a valid same-origin Session cookie and cancellation removes only the pending nonce', async () => {
  const f = fixture({ origins: { main: MAIN_ORIGIN, quick: MAIN_ORIGIN } });
  const oldToken = Buffer.alloc(32, 31).toString('base64url');
  const oldIdentity = f.identity();
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken),
    publicOrigin: MAIN_ORIGIN,
    entry: 'main',
    localUserId: USER_ID,
    contextId: CONTEXT_ID,
    accountGuardRevision: '3',
    identity: oldIdentity,
    expiresAtMs: f.now() + 60 * 60 * 1000,
    revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: oldSession.expiresAtMs, sourceSessionExpiresAtMs: oldIdentity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;

  const login = await start(f, 'quick', oldCookie);
  assert.equal(login.status, 200);
  const pendingCookie = cookieValue(login);
  assert.equal(intentFrom(f, pendingCookie).entry, 'main');
  assert.equal(tokensFromCookie(pendingCookie).sessionToken, oldToken);
  assert.ok(tokensFromCookie(pendingCookie).loginToken);
  assert.match(login.headers?.['set-cookie'] ?? '', /Max-Age=3600/u);

  const tokens = tokensFromCookie(pendingCookie);
  const cancelled = await f.service.dispatchAuth(request('POST', '/api/v1/session/login/cancel', {
    origin: MAIN_ORIGIN,
    host: host(MAIN_ORIGIN),
    'sec-fetch-site': 'same-origin',
    cookie: pendingCookie,
  }), 'cancel-request');
  assert.equal(cancelled.status, 200);
  const afterCancel = tokensFromCookie(cookieValue(cancelled));
  assert.equal(afterCancel.sessionToken, oldToken);
  assert.equal(afterCancel.loginToken, undefined);
  assert.equal(f.store.sessions.get(digest(oldToken))?.revokedAtMs, null);
  assert.equal(f.store.intents.get(digest(tokens.loginToken!))?.status, 'cancelled');

  const replacementLogin = await start(f, 'quick', cookieValue(cancelled));
  const replacementUrl = authorizationFrom(replacementLogin);
  assert.equal(intentFrom(f, cookieValue(replacementLogin)).entry, 'main');
  const replacement = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookieValue(replacementLogin), replacementUrl.searchParams.get('state')!),
    'replacement-callback',
  );
  assert.equal(replacement.status, 303);
  const replacementToken = tokensFromCookie(cookieValue(replacement)).sessionToken!;
  assert.equal(f.store.sessions.get(digest(replacementToken))?.entry, 'main');
  assert.notEqual(f.store.sessions.get(digest(oldToken))?.revokedAtMs, null);
});

test('a shared fresh login cookie cannot replace the OAuth state while another PWA window is signing in', async () => {
  const f = fixture({ origins: { main: MAIN_ORIGIN, quick: MAIN_ORIGIN } });
  const oldToken = Buffer.alloc(32, 71).toString('base64url');
  const oldIdentity = f.identity();
  f.store.seedSession({
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: oldIdentity,
    expiresAtMs: f.now() + 60 * 60 * 1000, revokedAtMs: null,
  });
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: f.now() + 60 * 60 * 1000, sourceSessionExpiresAtMs: oldIdentity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;

  const first = await start(f, 'main', oldCookie);
  assert.equal(first.status, 200);
  const firstCookie = cookieValue(first);
  const firstIntent = intentFrom(f, firstCookie);
  const firstUrl = authorizationFrom(first);

  const competing = await start(f, 'main', firstCookie);
  assert.equal(competing.status, 409);
  assert.equal((competing.body as { error: { code: string } }).error.code, 'DB_BUSY');
  assert.equal(competing.headers?.['set-cookie'], undefined);
  assert.equal(f.store.intents.get(firstIntent.tokenHash)?.status, 'pending');

  const completed = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, firstCookie, firstUrl.searchParams.get('state')!),
    'first-window-callback',
  );
  assert.equal(completed.status, 303);
  assert.equal(f.counts().producerCallCount, 1);
});

test('an abandoned login can be replaced after the bounded restart fence', async () => {
  const f = fixture({ origins: { main: MAIN_ORIGIN, quick: MAIN_ORIGIN } });
  const first = await start(f, 'main');
  const firstCookie = cookieValue(first);
  const firstIntent = intentFrom(f, firstCookie);

  f.setNow(f.now() + 60_001);
  const replacement = await start(f, 'main', firstCookie);
  assert.equal(replacement.status, 200);
  assert.equal(f.store.intents.get(firstIntent.tokenHash)?.status, 'cancelled');
  assert.notEqual(intentFrom(f, cookieValue(replacement)).tokenHash, firstIntent.tokenHash);
});

test('bad origin, state or issuer fails without consuming producer proof or replacing the old cookie', async () => {
  const f = fixture();
  const forgedOrigin = await f.service.dispatchAuth(loginRequest(QUICK_ORIGIN, 'main'), 'bad-origin');
  assert.equal(forgedOrigin.status, 403);
  assert.equal(f.store.calls.includes('begin'), false);

  const oldToken = Buffer.alloc(32, 51).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: f.identity(),
    expiresAtMs: f.now() + 2 * 60 * 60 * 1000, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: oldSession.expiresAtMs, sourceSessionExpiresAtMs: oldSession.identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;
  const login = await start(f, 'main', oldCookie);
  const authorize = authorizationFrom(login);
  const cookie = cookieValue(login);
  const wrongIssuer = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookie, authorize.searchParams.get('state')!, `${ISSUER}/wrong`),
    'wrong-issuer',
  );
  assert.equal(wrongIssuer.status, 401);
  assert.equal(wrongIssuer.headers?.['set-cookie'], undefined);
  assert.equal(f.store.sessions.get(digest(oldToken))?.revokedAtMs, null);
  assert.equal(f.counts().producerCallCount, 0);

  const wrongOriginCallback = await f.service.dispatchAuth(
    callbackRequest(QUICK_ORIGIN, cookie, authorize.searchParams.get('state')!),
    'wrong-callback-origin',
  );
  assert.equal(wrongOriginCallback.status, 401);
  assert.equal(wrongOriginCallback.headers?.['set-cookie'], undefined);
  assert.equal(f.counts().producerCallCount, 0);

  const wrongState = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookie, Buffer.alloc(32, 44).toString('base64url')),
    'wrong-state',
  );
  assert.equal(wrongState.status, 401);
  assert.equal(wrongState.headers?.['set-cookie'], undefined);
  assert.equal(f.counts().producerCallCount, 0);
});

test('an existing login nonce is cancelled after the restart fence and fences an in-flight callback', async () => {
  const f = fixture();
  const first = await start(f);
  const firstUrl = authorizationFrom(first);
  const firstCookie = cookieValue(first);
  const firstTokens = tokensFromCookie(firstCookie);
  assert.ok(firstTokens.loginToken);

  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  f.setVerifyGate(async () => { markStarted(); await gate; });
  const callbackPromise = f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, firstCookie, firstUrl.searchParams.get('state')!),
    'callback-racing',
  );
  await started;

  f.setNow(f.now() + 60_001);
  f.setIdentity(identityAt(f.now()));
  const second = await start(f, 'main', firstCookie);
  assert.equal(second.status, 200);
  const secondCookie = cookieValue(second);
  const secondTokens = tokensFromCookie(secondCookie);
  assert.ok(secondTokens.loginToken);
  assert.notEqual(secondTokens.loginToken, firstTokens.loginToken);
  assert.equal(f.store.intents.get(digest(firstTokens.loginToken))?.status, 'cancelled');

  release();
  const firstCallback = await callbackPromise;
  assert.equal(firstCallback.status, 409);
  assert.equal(f.store.sessions.size, 0);
  assert.equal(f.counts().producerCallCount, 1);
  assert.equal(intentFrom(f, secondCookie).status, 'pending');
});

test('Session requests use local guards with zero upstream reads and preserve entry/context and long expiry', async () => {
  const f = fixture({ origins: { main: MAIN_ORIGIN, quick: MAIN_ORIGIN } });
  const login = await start(f, 'quick');
  const authorize = authorizationFrom(login);
  const callback = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, cookieValue(login), authorize.searchParams.get('state')!),
    'callback-quick',
  );
  assert.equal(callback.status, 303);
  const sessionCookie = cookieValue(callback);
  const token = tokensFromCookie(sessionCookie).sessionToken!;
  const session = f.store.sessions.get(digest(token))!;

  const requestOne = request('GET', '/api/v1/session', { host: host(MAIN_ORIGIN), cookie: sessionCookie });
  const actorOne = await f.service.resolveActor(requestOne);
  const infoOne = await f.service.resolveSessionInfo(requestOne, actorOne);
  assert.equal(actorOne.entry, 'quick');
  assert.equal(actorOne.contextId, session.contextId);
  assert.ok(actorOne.expiresAtMs > f.now());
  assert.ok(actorOne.expiresAtMs <= f.now() + 10_000);
  assert.equal(infoOne.expiresAtMs, session.expiresAtMs);
  assert.equal(infoOne.expiresAtMs, f.identity().sourceSessionExpiresAtMs);
  assert.equal(f.counts().stateReadCount, 1);
  const mappingCountAfterRequestOne = f.counts().mappingReadCount;

  const nextNow = f.now() + 1_000;
  f.setNow(nextNow);
  const requestTwo = request('GET', '/api/v1/session', { host: host(MAIN_ORIGIN), cookie: sessionCookie });
  const actorTwo = await f.service.resolveActor(requestTwo);
  assert.equal(actorTwo.contextId, actorOne.contextId);
  assert.equal(f.counts().stateReadCount, 1);
  assert.equal(f.counts().mappingReadCount, mappingCountAfterRequestOne + 1);

  const beforeMapping = f.counts().mappingReadCount;
  const changedIdentity = identityAt(nextNow, { authEpoch: f.identity().authEpoch + 1 });
  f.setState(stateFor(changedIdentity, nextNow));
  f.store.guardRevision=String(Number(f.store.guardRevision)+1);
  const driftRequest = request('GET', '/api/v1/session', { host: host(MAIN_ORIGIN), cookie: sessionCookie });
  await assert.rejects(f.service.resolveActor(driftRequest), (error: unknown) =>
    error instanceof KernelError && error.code === 'IDENTITY_MAPPING_CONFLICT');
  assert.equal(f.counts().stateReadCount, 1);
  assert.equal(f.counts().mappingReadCount, beforeMapping+1);
});

test('long AI requests explicitly refresh the same Session and reject state drift after provider work', async () => {
  const f = fixture();
  const login = await start(f);
  const callback = await f.service.dispatchAuth(callbackRequest(MAIN_ORIGIN, cookieValue(login),
    authorizationFrom(login).searchParams.get('state')!), 'long-request-login');
  const ongoing = request('POST','/api/v1/workspaces/ws/rag:query', {
    host:host(MAIN_ORIGIN),cookie:cookieValue(callback),
  });
  const before = await f.service.resolveActor(ongoing);
  f.setNow(f.now()+11_000);
  assert.equal(await f.service.resolveActor(ongoing),before);
  assert.ok(before.expiresAtMs<=f.now());
  const refreshed = await f.service.resolveActor(ongoing,{refresh:true});
  assert.equal(refreshed.localUserId,before.localUserId);
  assert.equal(refreshed.contextId,before.contextId);
  assert.ok(refreshed.expiresAtMs>f.now());
  assert.equal(f.counts().stateReadCount,1);
  f.setState(stateFor(identityAt(f.now(),{authEpoch:f.identity().authEpoch+1}),f.now()));
  f.store.guardRevision=String(Number(f.store.guardRevision)+1);
  await assert.rejects(f.service.resolveActor(ongoing,{refresh:true}),
    (error: unknown)=>error instanceof KernelError && error.code==='IDENTITY_MAPPING_CONFLICT');
});

test('wrong-origin prior Session stays untouched while confirmed revoked or missing rows clear for re-login', async () => {
  const f = fixture();
  const sessionToken = Buffer.alloc(32, 77).toString('base64url');
  const identity = f.identity();
  const foreign: StoredAppSession = {
    tokenHash: digest(sessionToken), publicOrigin: QUICK_ORIGIN, entry: 'quick', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity,
    expiresAtMs: f.now() + 60_000, revokedAtMs: null,
  };
  f.store.seedSession(foreign);
  const cookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken,
    expiresAtMs: foreign.expiresAtMs, sourceSessionExpiresAtMs: identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;
  const foreignResult = await start(f, 'main', cookie);
  assert.equal(foreignResult.status, 401);
  assert.equal(foreignResult.headers?.['set-cookie'], undefined);
  assert.equal(f.store.calls.includes('begin'), false);

  f.store.seedSession({ ...foreign, publicOrigin: MAIN_ORIGIN, entry: 'main', revokedAtMs: f.now() });
  const revokedResult = await start(f, 'main', cookie);
  assert.equal(revokedResult.status, 409);
  assert.match(revokedResult.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.store.calls.includes('begin'), false);

  const missingToken = Buffer.alloc(32, 78).toString('base64url');
  const missingCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: missingToken,
    expiresAtMs: f.now() + 60_000, sourceSessionExpiresAtMs: identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;
  const missingResult = await start(f, 'main', missingCookie);
  assert.equal(missingResult.status, 409);
  assert.match(missingResult.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.store.calls.includes('begin'), false);
});

test('global epoch drift blocks private reads but not login start or pending-login cancellation', async () => {
  const f = fixture();
  const identity = f.identity();
  const oldToken = Buffer.alloc(32, 111).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity,
    expiresAtMs: identity.sourceSessionExpiresAtMs, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const oldCookie = `${MAIN_COOKIE_NAME}=${oldToken}`;
  f.setState(stateFor(identityAt(f.now(), { authEpoch: identity.authEpoch + 1 }), f.now()));
  f.store.guardRevision=String(Number(f.store.guardRevision)+1);

  await assert.rejects(f.service.resolveActor(request('GET', '/api/v1/session', {
    host: host(MAIN_ORIGIN), cookie: oldCookie,
  })), (error: unknown) => error instanceof KernelError && error.code === 'IDENTITY_MAPPING_CONFLICT');
  const before = f.counts();
  const login = await start(f, 'main', oldCookie);
  assert.equal(login.status, 200);
  assert.deepEqual(f.counts(), before);

  const cancelled = await f.service.dispatchAuth(request('POST', '/api/v1/session/login/cancel', {
    host: host(MAIN_ORIGIN), origin: MAIN_ORIGIN, 'sec-fetch-site': 'same-origin',
    cookie: cookieValue(login),
  }), 'cancel-after-epoch-drift');
  assert.equal(cancelled.status, 200);
  const remaining = tokensFromCookie(cookieValue(cancelled));
  assert.equal(remaining.sessionToken, oldToken);
  assert.equal(remaining.loginToken, undefined);
  assert.deepEqual(f.counts(), before);
});

test('expired source Session can be locally logged out without current-state lookup', async () => {
  const f = fixture();
  const identity = f.identity();
  const oldToken = Buffer.alloc(32, 112).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity,
    expiresAtMs: identity.sourceSessionExpiresAtMs, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  f.setNow(identity.sourceSessionExpiresAtMs + 1);
  f.setStateUnavailable(true);
  const req = logoutRequest(MAIN_ORIGIN, `${MAIN_COOKIE_NAME}=${oldToken}`);
  const logoutIdentity = await f.service.resolveLogoutIdentity(req);
  assert.deepEqual(logoutIdentity, { localUserId: USER_ID, contextId: CONTEXT_ID });
  const expiredLogin = await start(f, 'main', `${MAIN_COOKIE_NAME}=${oldToken}`);
  assert.equal(expiredLogin.status, 409);
  assert.match(expiredLogin.headers?.['set-cookie'] ?? '', /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.store.calls.includes('begin'), false);
  assert.equal((await start(f)).status, 200);
  const result = await f.service.destroySession(req);
  assert.match(result.clearCookie, /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.store.sessions.get(oldSession.tokenHash)?.revokedAtMs, f.now());
  assert.equal(f.counts().stateReadCount, 0);
  assert.equal(f.counts().mappingReadCount, 0);
});

test('local logout ignores unavailable current-state service and a lost revoke fence never clears', async () => {
  const f = fixture();
  const oldToken = Buffer.alloc(32, 113).toString('base64url');
  const identity = f.identity();
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity,
    expiresAtMs: identity.sourceSessionExpiresAtMs, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const req = logoutRequest(MAIN_ORIGIN, `${MAIN_COOKIE_NAME}=${oldToken}`);
  f.setStateUnavailable(true);
  assert.equal((await f.service.resolveActor(request('GET', '/api/v1/session', {
    host: host(MAIN_ORIGIN), cookie: `${MAIN_COOKIE_NAME}=${oldToken}`,
  }))).localUserId,USER_ID);
  const stateReads = f.counts().stateReadCount;
  await f.service.resolveLogoutIdentity(req);
  const result = await f.service.destroySession(req);
  assert.match(result.clearCookie, /^__projed_local_[a-f0-9]{16}=;/u);
  assert.equal(f.counts().stateReadCount, stateReads);

  const staleToken = Buffer.alloc(32, 114).toString('base64url');
  const staleSession = { ...oldSession, tokenHash: digest(staleToken), revokedAtMs: null };
  f.store.seedSession(staleSession);
  const staleReq = logoutRequest(MAIN_ORIGIN, `${MAIN_COOKIE_NAME}=${staleToken}`);
  await f.service.resolveLogoutIdentity(staleReq);
  f.store.sessions.set(staleSession.tokenHash, { ...staleSession, revokedAtMs: f.now() });
  await assert.rejects(f.service.destroySession(staleReq), (error: unknown) =>
    error instanceof KernelError && error.code === 'ACTOR_CHANGED' && error.httpStatus === 409);
  assert.equal(f.store.sessions.get(staleSession.tokenHash)?.revokedAtMs, f.now());
});

test('a new login retires an expired orphan intent for the same existing Session', async () => {
  const f = fixture();
  const oldToken = Buffer.alloc(32, 62).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: f.identity(),
    expiresAtMs: f.now() + 60 * 60 * 1000, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const orphanToken = Buffer.alloc(32, 63).toString('base64url');
  const orphanState = Buffer.alloc(32, 64).toString('base64url');
  const orphan: StoredLoginIntent = {
    tokenHash: digest(orphanToken), stateHash: digest(orphanState), entry: 'main', publicOrigin: MAIN_ORIGIN,
    returnPath: '/', oldSessionHash: oldSession.tokenHash, codeVerifier: Buffer.alloc(32, 65).toString('base64url'),
    status: 'pending', claimHash: null, completedSessionHash: null, expiresAtMs: f.now() - 1,
  };
  await f.store.begin(orphan);
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: oldSession.expiresAtMs, sourceSessionExpiresAtMs: oldSession.identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;

  const replacement = await start(f, 'main', oldCookie);
  assert.equal(replacement.status, 200);
  assert.equal(f.store.intents.get(orphan.tokenHash)?.status, 'cancelled');
  assert.ok(tokensFromCookie(cookieValue(replacement)).loginToken);
  assert.equal(f.counts().producerCallCount, 0);
});

test('logout cancels pending Login before revoking and only then returns the scoped clear-cookie value', async () => {
  const f = fixture();
  const oldToken = Buffer.alloc(32, 83).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: f.identity(),
    expiresAtMs: f.now() + 60 * 60 * 1000, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: oldSession.expiresAtMs, sourceSessionExpiresAtMs: oldSession.identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;
  const login = await start(f, 'main', oldCookie);
  const pendingCookie = cookieValue(login);
  const pendingToken = tokensFromCookie(pendingCookie).loginToken!;
  const logoutRequestValue = logoutRequest(MAIN_ORIGIN, pendingCookie);
  await f.service.resolveLogoutIdentity(logoutRequestValue);
  const callsBefore = f.store.calls.length;
  const result = await f.service.destroySession(logoutRequestValue);
  assert.match(result.clearCookie, /^__projed_local_[a-f0-9]{16}=;/u);
  assert.match(result.clearCookie, /Max-Age=0/u);
  const calls = f.store.calls.slice(callsBefore);
  assert.ok(calls.indexOf('cancel') >= 0 && calls.indexOf('revokeSession') > calls.indexOf('cancel'));
  assert.equal(f.store.intents.get(digest(pendingToken))?.status, 'cancelled');
  assert.notEqual(f.store.sessions.get(digest(oldToken))?.revokedAtMs, null);
});

test('logout cancel loses to a completed callback without revoking the new Session or returning a clear cookie', async () => {
  const f = fixture();
  const oldToken = Buffer.alloc(32, 92).toString('base64url');
  const oldSession: StoredAppSession = {
    tokenHash: digest(oldToken), publicOrigin: MAIN_ORIGIN, entry: 'main', localUserId: USER_ID,
    contextId: CONTEXT_ID, accountGuardRevision: '3', identity: f.identity(),
    expiresAtMs: f.now() + 60 * 60 * 1000, revokedAtMs: null,
  };
  f.store.seedSession(oldSession);
  const oldCookie = setSessionCookie({
    environment: 'test', publicOrigin: MAIN_ORIGIN, sessionToken: oldToken,
    expiresAtMs: oldSession.expiresAtMs, sourceSessionExpiresAtMs: oldSession.identity.sourceSessionExpiresAtMs,
    nowMs: f.now(),
  }).split(';', 1)[0]!;
  const login = await start(f, 'main', oldCookie);
  const authorize = authorizationFrom(login);
  const pendingCookie = cookieValue(login);
  const logoutRequestValue = logoutRequest(MAIN_ORIGIN, pendingCookie);
  const logoutIdentity = await f.service.resolveLogoutIdentity(logoutRequestValue);
  assert.equal(logoutIdentity.localUserId, USER_ID);

  const callback = await f.service.dispatchAuth(
    callbackRequest(MAIN_ORIGIN, pendingCookie, authorize.searchParams.get('state')!),
    'callback-before-logout',
  );
  assert.equal(callback.status, 303);
  const newToken = tokensFromCookie(cookieValue(callback)).sessionToken!;
  const beforeCalls = [...f.store.calls];
  await assert.rejects(f.service.destroySession(logoutRequestValue), (error: unknown) =>
    error instanceof KernelError && error.code === 'ACTOR_CHANGED' && error.httpStatus === 409);
  assert.deepEqual(f.store.calls.slice(beforeCalls.length), ['readLogin']);
  assert.equal(f.store.sessions.get(digest(newToken))?.revokedAtMs, null);
});

test('empty production pins expose 404 without store or producer access', async () => {
  const f = fixture({ pins: [] });
  const result = await start(f);
  assert.equal(result.status, 404);
  assert.equal(f.store.calls.length, 0);
  assert.equal(f.counts().producerCallCount, 0);
});

test('ASR run uses its bound main Session with fresh state after handoff expiry, without a bearer exchange', async () => {
  const f=fixture(),runId='10000000-0000-4000-8000-000000000001';
  f.store.meetingRuns.set(runId,{tokenHash:'f'.repeat(64),publicOrigin:MAIN_ORIGIN,entry:'main',
    localUserId:USER_ID,contextId:CONTEXT_ID,accountGuardRevision:f.store.guardRevision,
    identity:f.identity(),expiresAtMs:f.identity().sourceSessionExpiresAtMs,revokedAtMs:null});
  f.setNow(f.now()+120_000);
  const actor=await f.service.resolveMeetingRunActor(runId);
  assert.equal(actor.contextId,CONTEXT_ID);assert.equal(actor.localUserId,USER_ID);
  assert.equal(actor.expiresAtMs,f.now()+10_000);
  assert.equal(f.counts().producerCallCount,0);assert.equal(f.counts().stateReadCount,0);
  assert.equal(f.counts().mappingReadCount,1);
  await assert.rejects(f.service.resolveMeetingRunActor('10000000-0000-4000-8000-000000000002'));
});

test('ASR bound Session rejects revocation, expiry, wrong entry and a changed account guard',async()=>{
  for(const variant of ['revoked','expired','quick','guard'] as const){
    const f=fixture(),runId='10000000-0000-4000-8000-000000000001';
    f.store.meetingRuns.set(runId,{tokenHash:'f'.repeat(64),publicOrigin:variant==='quick'?QUICK_ORIGIN:MAIN_ORIGIN,
      entry:variant==='quick'?'quick':'main',localUserId:USER_ID,contextId:CONTEXT_ID,
      accountGuardRevision:f.store.guardRevision,identity:f.identity(),
      expiresAtMs:variant==='expired'?f.now()-1:f.identity().sourceSessionExpiresAtMs,
      revokedAtMs:variant==='revoked'?f.now():null});
    if(variant==='guard')f.store.guardRevision='2';
    await assert.rejects(f.service.resolveMeetingRunActor(runId));
    assert.equal(f.counts().producerCallCount,0);
  }
});

test('ASR bound Session does not query upstream during stale or unavailable source state',async()=>{
  for(const variant of ['epoch','mapping','stale','unavailable'] as const){
    const f=fixture(),runId='10000000-0000-4000-8000-000000000001';
    f.store.meetingRuns.set(runId,{tokenHash:'f'.repeat(64),publicOrigin:MAIN_ORIGIN,entry:'main',
      localUserId:USER_ID,contextId:CONTEXT_ID,accountGuardRevision:f.store.guardRevision,
      identity:f.identity(),expiresAtMs:f.identity().sourceSessionExpiresAtMs,revokedAtMs:null});
    const state=stateFor(f.identity(),f.now());
    f.setState({...state,...(variant==='epoch'?{authEpoch:state.authEpoch+1}:{}),
      ...(variant==='mapping'?{mappingRevision:'8'}:{}),
      ...(variant==='stale'?{readAt:new Date(f.now()-10_001).toISOString()}:{})});
    if(variant==='unavailable')f.setStateUnavailable(true);
    assert.equal((await f.service.resolveMeetingRunActor(runId)).localUserId,USER_ID);
    assert.equal(f.counts().stateReadCount,0);
    assert.equal(f.counts().producerCallCount,0);
  }
});

test('ASR exact-run lookup requires pinned identity contract before touching storage',async()=>{
  const f=fixture({pins:[]});
  await assert.rejects(f.service.resolveMeetingRunActor('10000000-0000-4000-8000-000000000001'),
    error=>error instanceof KernelError&&error.code==='IDENTITY_CONTRACT_UNAVAILABLE');
  assert.equal(f.store.calls.includes('readMeetingRunSession'),false);
});

test('old and new origins login concurrently with exact callback and host-only Session isolation', async () => {
  const nextMain = 'http://127.0.0.1:4300';
  const nextQuick = 'http://127.0.0.1:4301';
  const allowedOrigins = { main: [MAIN_ORIGIN, nextMain], quick: [QUICK_ORIGIN, nextQuick] };
  const f = fixture({ allowedOrigins });
  for (const [entry, origins] of Object.entries(allowedOrigins) as Array<['main' | 'quick', string[]]>) {
    for (const selectedOrigin of origins) {
      const started = await f.service.dispatchAuth(loginRequest(selectedOrigin, entry), 'alias-login');
      const authorize = authorizationFrom(started);
      assert.equal(authorize.searchParams.get('redirect_uri'), `${selectedOrigin}/api/auth/jenfu-sso/callback`);
      const callback = await f.service.dispatchAuth(callbackRequest(selectedOrigin, cookieValue(started), authorize.searchParams.get('state')!), 'alias-callback');
      assert.equal(callback.status, 303);
      const cookie = cookieValue(callback);
      assert.equal((await f.service.resolveActor(request('GET', '/api/v1/session', { host: host(selectedOrigin), cookie }))).entry, entry);
      const otherOrigin = selectedOrigin === origins[0] ? origins[1]! : origins[0]!;
      await assert.rejects(f.service.resolveActor(request('GET', '/api/v1/session', { host: host(otherOrigin), cookie })));
    }
  }
  const inputs = f.producerInputs as Array<{ callbackOrigin: string }>;
  assert.deepEqual(inputs.map(input => input.callbackOrigin), [MAIN_ORIGIN, nextMain, QUICK_ORIGIN, nextQuick]);
});

test('an allowed alias cannot bypass exact Host/Origin, callback intent origin or entry', async () => {
  const nextMain = 'http://127.0.0.1:4300';
  const f = fixture({ allowedOrigins: { main: [MAIN_ORIGIN, nextMain], quick: QUICK_ORIGIN } });
  const mismatched = loginRequest(MAIN_ORIGIN, 'main'); mismatched.headers.host = host(nextMain);
  assert.equal((await f.service.dispatchAuth(mismatched, 'wrong-host')).status, 403);
  assert.equal((await f.service.dispatchAuth(loginRequest(nextMain, 'quick'), 'wrong-entry')).status, 403);
  const started = await f.service.dispatchAuth(loginRequest(nextMain, 'main'), 'alias-start');
  const authorize = authorizationFrom(started);
  assert.equal((await f.service.dispatchAuth(callbackRequest(MAIN_ORIGIN, cookieValue(started), authorize.searchParams.get('state')!), 'wrong-callback-origin')).status, 401);
  assert.equal(f.counts().producerCallCount, 0);
  assert.equal((await f.service.dispatchAuth(callbackRequest(nextMain, cookieValue(started), authorize.searchParams.get('state')!), 'right-callback-origin')).status, 303);
});

test('origin configuration is frozen and legacy meeting Sessions remain valid with new origins added', async () => {
  const main = [MAIN_ORIGIN, 'http://127.0.0.1:4200'];
  const f = fixture({ allowedOrigins: { main, quick: QUICK_ORIGIN } });
  main.push('http://127.0.0.1:4999');
  assert.equal((await f.service.dispatchAuth(loginRequest(main[2]!, 'main'), 'late-config-change')).status, 403);
  const runId = '10000000-0000-4000-8000-000000000001';
  f.store.meetingRuns.set(runId, { tokenHash: 'f'.repeat(64), publicOrigin: MAIN_ORIGIN, entry: 'main',
    localUserId: USER_ID, contextId: CONTEXT_ID, accountGuardRevision: f.store.guardRevision,
    identity: f.identity(), expiresAtMs: f.identity().sourceSessionExpiresAtMs, revokedAtMs: null });
  assert.equal((await f.service.resolveMeetingRunActor(runId)).localUserId, USER_ID);
  for (const invalid of [[], [MAIN_ORIGIN, MAIN_ORIGIN], ['https://foreign.test/path'], ['https://user@foreign.test']]) {
    assert.throws(() => fixture({ allowedOrigins: { main: invalid, quick: QUICK_ORIGIN } }), { code: 'CONFIG_INVALID' });
  }
});

async function rememberedLogin(f: Fixture, entry: 'main' | 'quick' = 'main') {
  const origin = f.origins[entry];
  const login = await f.service.dispatchAuth(request('POST','/api/v1/session/login', {
    origin,host:host(origin),'content-type':'application/json',
  },JSON.stringify({entry,rememberDevice:true})), 'remember-login');
  const authorize = authorizationFrom(login);
  const pendingCookie = cookieValue(login);
  assert.equal(intentFrom(f,pendingCookie).rememberDevice,true);
  const completed = await f.service.dispatchAuth(callbackRequest(origin,pendingCookie,authorize.searchParams.get('state')!,f.identity().issuer), 'remember-callback');
  assert.equal(completed.status,303);
  return cookieValue(completed);
}
for (const entry of ['main','quick'] as const) test('DEV-151 '+entry+' cancels account selection at 72h without extending identity or bypassing logout',async()=>{
  const f=fixture()
  const cookie=await rememberedLogin(f,entry)
  const token=tokensFromCookie(cookie).sessionToken!
  const original=f.store.sessions.get(digest(token))!
  const origin=f.origins[entry]
  f.setNow(f.now()+72*60*60_000)
  assert.ok(original.identity.sourceSessionExpiresAtMs<f.now())
  const read=()=>f.service.resolveActor(request('GET','/api/v1/session',{host:host(origin),cookie}))
  await read()
  const login=await f.service.dispatchAuth(request('POST','/api/v1/session/login',{
    origin,host:host(origin),cookie,'content-type':'application/json',
  },JSON.stringify({entry,accountSelection:true,rememberDevice:true})),'switch')
  const destination=authorizationFrom(login)
  const state=new URL(destination.searchParams.get('returnTo')!,destination.origin).searchParams.get('state')!
  assert.ok(state)
  const cancelled=await f.service.dispatchAuth(callbackCancelRequest(origin,cookieValue(login),state),'cancel')
  assert.equal(cancelled.status,303)
  assert.equal(tokensFromCookie(cookieValue(cancelled)).sessionToken,token)
  await read()
  assert.equal(f.store.calls.includes('renewSession'),false)
  assert.equal(f.store.sessions.get(digest(token))!.identity.sourceSessionExpiresAtMs,original.identity.sourceSessionExpiresAtMs)
  f.setState(stateFor(identityAt(f.now(),{authEpoch:original.identity.authEpoch+1}),f.now()))
  f.store.guardRevision=String(Number(f.store.guardRevision)+1)
  await assert.rejects(read(),{code:'IDENTITY_MAPPING_CONFLICT'})
})

test('only newly issued v4 sessions defer foreground renewal, and a read never extends the window', async () => {
  const f = fixture();
  const cookie = await rememberedLogin(f);
  const hash = digest(tokensFromCookie(cookie).sessionToken!);
  const stored = f.store.sessions.get(hash)!;
  const read = async () => {
    const req = request('GET', '/api/v1/session', { host: host(MAIN_ORIGIN), cookie });
    return f.service.resolveSessionInfo(req, await f.service.resolveActor(req));
  };
  assert.equal((await read()).deviceRenewalDelayMs, undefined, 'old devices still upgrade');
  f.store.seedSession({ ...stored, continuousDevice: true });
  const dueAt = stored.identity.issuedAtMs + 12 * 60 * 60_000;
  assert.equal((await read()).deviceRenewalDelayMs, dueAt - f.now());
  f.setNow(dueAt - 1);
  assert.equal((await read()).deviceRenewalDelayMs, 1);
  f.setNow(dueAt);
  assert.equal((await read()).deviceRenewalDelayMs, undefined);
  f.store.seedSession({ ...stored, continuousDevice: true, revokedAtMs: f.now() });
  await assert.rejects(read(), { code: 'IDENTITY_INVALID' });
});

function renewRequest(origin:string,cookie:string,headers:Record<string,string>={}) {
  return request('POST','/api/v1/session/renew',{host:host(origin),origin,cookie,'content-type':'application/json',
    'x-projed-expected-account-id':USER_ID,'x-projed-expected-context-id':CONTEXT_ID,...headers},'{}');
}
for (const entry of ['main','quick'] as const) test(`remembered ${entry} Session survives source expiry and renews the same snapshot context for 90 days`,async()=>{
  const f=fixture();const initialNow=f.now();const cookie=await rememberedLogin(f,entry);
  const token=tokensFromCookie(cookie).sessionToken!;const original=f.store.sessions.get(digest(token))!;
  assert.equal(original.expiresAtMs,initialNow+REMEMBERED_DEVICE_TTL_MS);
  f.setNow(f.identity().sourceSessionExpiresAtMs+1000);
  const actor=await f.service.resolveActor(request('GET','/api/v1/session',{host:host(f.origins[entry]),cookie}));
  assert.equal(actor.contextId,original.contextId);
  const reads=f.counts().stateReadCount;
  const result=await f.service.dispatchAuth(renewRequest(f.origins[entry],cookie),'renew');
  assert.equal(result.status,200);assert.equal(f.counts().stateReadCount,reads);
  const data=(result.body as {data:Record<string,unknown>}).data;
  assert.equal(data.localUserId,USER_ID);assert.equal(data.authContextId,original.contextId);
  assert.equal(data.expiresAt,f.now()+REMEMBERED_DEVICE_TTL_MS);assert.equal(data.rememberedDevice,true);
  assert.equal(tokensFromCookie(cookieValue(result)).sessionToken,token);
  assert.deepEqual(f.store.sessions.get(digest(token))!.identity,original.identity);
});
test('remembered Session refuses renewal at exact day 90, after logout, on wrong origin or wrong expected actor',async()=>{
  for(const reason of ['expiry','logout','origin','actor'] as const){
    const f=fixture();const cookie=await rememberedLogin(f);const token=tokensFromCookie(cookie).sessionToken!;
    if(reason==='expiry')f.setNow(f.store.sessions.get(digest(token))!.expiresAtMs);
    if(reason==='logout')await f.service.destroySession(logoutRequest(MAIN_ORIGIN,cookie));
    const result=await f.service.dispatchAuth(renewRequest(reason==='origin'?QUICK_ORIGIN:MAIN_ORIGIN,cookie,
      reason==='actor'?{'x-projed-expected-context-id':'wrong'}:{}),'renew-denied');
    assert.ok(result.status!>=400,reason);assert.equal(f.store.calls.filter(c=>c==='renewSession').length,0,reason);
  }
});
test('unknown renewal reads back its same credential and legacy Sessions cannot opt in through renewal',async()=>{
  const f=fixture();const cookie=await rememberedLogin(f);f.setNow(f.now()+1000);f.store.renewUnknownAfterCommit=true;
  const renewed=await f.service.dispatchAuth(renewRequest(MAIN_ORIGIN,cookie),'unknown-renew');assert.equal(renewed.status,200);
  const token=tokensFromCookie(cookie).sessionToken!;const stored=f.store.sessions.get(digest(token))!;
  f.store.sessions.set(digest(token),{...stored,rememberedDevice:undefined,expiresAtMs:f.identity().sourceSessionExpiresAtMs} as StoredAppSession);
  const result=await f.service.dispatchAuth(renewRequest(MAIN_ORIGIN,cookie),'legacy-renew');assert.equal(result.status,401);
});

test('feature kill switch preserves existing remembered reads and legacy login while new enrollment and renewal return retryable 503',async()=>{
 const enabled=fixture();const cookie=await rememberedLogin(enabled);const token=tokensFromCookie(cookie).sessionToken!;
 const existing=enabled.store.sessions.get(digest(token))!;
 const disabled=fixture({rememberedDeviceEnabled:false});disabled.setIdentity(existing.identity);disabled.setNow(enabled.now());disabled.store.seedSession(existing);
 const actor=await disabled.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie}));assert.equal(actor.contextId,existing.contextId);
 const renew=await disabled.service.dispatchAuth(renewRequest(MAIN_ORIGIN,cookie),'disabled-renew');assert.equal(renew.status,503);
 assert.equal((renew.body as {error:{retryable:boolean}}).error.retryable,true);assert.equal(disabled.store.calls.includes('renewSession'),false);
 const login=await disabled.service.dispatchAuth(request('POST','/api/v1/session/login',{host:host(MAIN_ORIGIN),origin:MAIN_ORIGIN,'content-type':'application/json'},JSON.stringify({entry:'main',rememberDevice:true})),'disabled-enroll');assert.equal(login.status,503);
 const legacyLogin=await start(disabled);assert.equal(legacyLogin.status,200);
 assert.equal(disabled.store.sessions.get(digest(token))!.expiresAtMs,existing.expiresAtMs);
});

test('disabling remembered sessions fences a previously issued opt-in callback before claiming or exchanging its code',async()=>{
 const enabled=fixture();const login=await enabled.service.dispatchAuth(request('POST','/api/v1/session/login',{host:host(MAIN_ORIGIN),origin:MAIN_ORIGIN,'content-type':'application/json'},JSON.stringify({entry:'main',rememberDevice:true})),'pending-enabled');
 const cookie=cookieValue(login);const intent=intentFrom(enabled,cookie);const disabled=fixture({rememberedDeviceEnabled:false});disabled.store.intents.set(intent.tokenHash,intent);
 const result=await disabled.service.dispatchAuth(callbackRequest(MAIN_ORIGIN,cookie,authorizationFrom(login).searchParams.get('state')!),'pending-disabled');
 assert.equal(result.status,503);assert.equal(disabled.counts().producerCallCount,0);assert.equal(disabled.store.calls.includes('claim'),false);assert.equal(disabled.store.sessions.size,0);
});

for (const entry of ['main','quick'] as const) test(entry+' unbound legacy device is denied without changing the current login',async()=>{
  const f=fixture({production:true,origins:{main:'https://main.example.test',quick:'https://quick.example.test'}});
  const cookie=await rememberedLogin(f,entry);
  const key=digest(tokensFromCookie(cookie).sessionToken!);
  const current=f.store.sessions.get(key)!;
  const {loginSource,...legacy}=current.identity;
  assert.equal(loginSource,'portal');
  f.store.sessions.set(key,{...current,identity:legacy});
  const req=request('GET','/api/v1/session',{host:host(f.origins[entry]),cookie});
  await assert.rejects(f.service.resolveActor(req),{code:'IDENTITY_INVALID'});
  const fresh=await start(f,entry,cookie);
  const authorize=authorizationFrom(fresh);
  const pending=cookieValue(fresh);
  assert.equal(tokensFromCookie(pending).sessionToken,undefined);
  assert.equal(intentFrom(f,pending).oldSessionHash,null);
  const completed=await f.service.dispatchAuth(callbackRequest(f.origins[entry],pending,authorize.searchParams.get('state')!,f.identity().issuer),'fresh-callback');
  assert.equal(completed.status,303);
  const next=tokensFromCookie(cookieValue(completed)).sessionToken!;
  assert.equal(f.store.sessions.get(digest(next))?.identity.loginSource,'portal');
  await assert.rejects(f.service.resolveActor(request('GET','/api/v1/session',{host:host(f.origins[entry]),cookie})),{code:'IDENTITY_INVALID'});
  assert.equal(f.store.calls.includes('revokeSession'),false);
});

for (const entry of ['main','quick'] as const) test('A12 production ' + entry + ' passive GET cannot move day 90 or adopt local policy',async()=>{
  const f=fixture({production:true,origins:{main:'https://main.example.test',quick:'https://quick.example.test'}});
  const cookie=await rememberedLogin(f,entry);
  const token=tokensFromCookie(cookie).sessionToken!;
  const original=f.store.sessions.get(digest(token))!;
  const origin=f.origins[entry];
  const read=async (probe:boolean)=>{
    const req=request('GET','/api/v1/session',{host:host(origin),cookie,...(probe?{'x-jenfu-session-probe':'v1'}:{})});
    return f.service.resolveSessionInfo(req,await f.service.resolveActor(req));
  };
  f.setNow(original.expiresAtMs-1);
  for (const probe of [true,false,true]) {
    const result=await read(probe);
    assert.equal(result.expiresAtMs,original.expiresAtMs);
    assert.equal(result.setCookie,undefined);
  }
  assert.equal(f.store.calls.includes('renewSession'),false);
  f.setNow(original.expiresAtMs);
  for (const probe of [true,false]) await assert.rejects(read(probe),{code:'IDENTITY_INVALID'});
  assert.equal((await f.service.dispatchAuth(renewRequest(origin,cookie),'renew-at-expiry')).status,401);
  f.setNow(original.expiresAtMs-1);
  const {rememberedDevice: _remembered,continuousDevice: _continuous,...bounded}=original;
  f.store.seedSession({...bounded,localSessionPolicy:'local-unbounded',localSessionMode:'joint'});
  await assert.rejects(read(true),{code:'IDENTITY_INVALID'});
});

for (const entry of ['main','quick'] as const) test('A12 production ' + entry + ' fixed session versus explicit device renewal', async () => {
  const origins={main:'https://main.example.test',quick:'https://quick.example.test'};
  const origin=origins[entry];
  const f=fixture({production:true,origins});
  const login=await f.service.dispatchAuth(loginRequest(origin,entry),'login');
  const completed=await f.service.dispatchAuth(callbackRequest(origin,cookieValue(login),
    authorizationFrom(login).searchParams.get('state')!,f.identity().issuer),'callback');
  const cookie=cookieValue(completed);
  const session=f.store.sessions.get(digest(tokensFromCookie(cookie).sessionToken!))!;
  assert.equal(session.expiresAtMs,session.identity.sourceSessionExpiresAtMs);
  for (const offset of [-1,0,1]) {
    f.setNow(session.expiresAtMs+offset);
    for (const passive of [true,false]) {
      const req=request('GET','/api/v1/session',{host:host(origin),cookie,...(passive?{'x-jenfu-session-probe':'v1'}:{})});
      if (offset>=0) await assert.rejects(f.service.resolveActor(req),{code:'IDENTITY_INVALID'});
      else {
        const result=await f.service.resolveSessionInfo(req,await f.service.resolveActor(req));
        assert.equal(result.expiresAtMs,session.expiresAtMs);
        assert.equal(result.setCookie,undefined);
      }
    }
  }
  const device=fixture({production:true,origins});
  const remembered=await rememberedLogin(device,entry);
  const previous=device.store.sessions.get(digest(tokensFromCookie(remembered).sessionToken!))!;
  device.setNow(previous.expiresAtMs-1);
  const result=await device.service.dispatchAuth(renewRequest(origin,remembered),'foreground');
  assert.equal(result.status,200);
  assert.equal((result.body as {data:{expiresAt:number}}).data.expiresAt,device.now()+REMEMBERED_DEVICE_TTL_MS);
});

test('A05/A07 native HTTP isolates Portal failures, recovers, then refuses old tabs after logout', async () => {
  const config = {
    env: 'disposable', entry: 'main', host: '127.0.0.1', port: 0, staticRoot: process.cwd(),
    profile: { runtime: { timeouts: { requestMillis: 3000, transactionMillis: 2000,
      statementMillis: 1000, lockMillis: 1000, idleInTransactionMillis: 1000 } } },
  } as unknown as RuntimeConfig;
  let checkouts = 0, workspaceReads = 0, failCheckout = false;
  const database = {
    end: async () => {},
    checkout: async () => {
      checkouts++;
      if (failCheckout) throw new KernelError('IDENTITY_STATE_UNAVAILABLE','downstream failure',503);
      return { release() {}, client: { async query(sql: string) {
        if (sql.includes('FROM projed_core.tenants')) {
          workspaceReads++;
          return {rows:[],rowCount:0};
        }
        if (sql.includes('FROM projed_core.profiles')) {
          return {rows:[{id:USER_ID,email:null,display_name:null,created_at_ms:'0'}],rowCount:1};
        }
        return { rows:[{valid:true}],rowCount:1 };
      } } };
    },
  } as unknown as RuntimeDatabase;
  let f: Fixture;
  const kernel = createKernelHttpServer(config, database, [], {
    resolveActor: (req,options) => f.service.resolveActor(req, options),
    resolveSessionInfo: (req,actor) => f.service.resolveSessionInfo(req,actor),
    resolveLogoutIdentity: req => f.service.resolveLogoutIdentity(req),
    destroySession: req => f.service.destroySession(req),
    dispatchAuth: (req,id) => f.service.dispatchAuth(req,id),
  });
  try {
    const address = await kernel.listen();
    const base = 'http://127.0.0.1:' + address.port;
    f = fixture({origins:{main:base,quick:base}});
    for (const entry of ['main','quick'] as const) {
      f.setStateUnavailable(false);
      f.setVerifyGate(null);
      const login = await start(f,entry);
      const callback = await f.service.dispatchAuth(callbackRequest(base,cookieValue(login),
        authorizationFrom(login).searchParams.get('state')!), 'a05-login');
      assert.equal(callback.status,303);
      const cookie = cookieValue(callback);
      const before = f.counts();
      f.setStateUnavailable(true);
      f.setVerifyGate(async () => { throw Error('Portal offline'); });
      const call = async (path:string,status:number,method='GET') => {
        const response = await fetch(base + '/api/v1/' + path, {
          method,redirect:'error',headers:{cookie,origin:base,'content-type':'application/json',
            'x-projed-expected-account-id':USER_ID,'x-projed-expected-context-id':CONTEXT_ID},
          ...(method !== 'GET' ? {body:JSON.stringify({title:'retained'})} : {}),
        });
        assert.equal(response.status,status);
        assert.equal(response.headers.has('set-cookie'),false);
        assert.equal(response.headers.get('cache-control'),'no-store');
        return await response.json() as { data?: unknown; error?: {code:string;details?:{notDispatched?:boolean}} };
      };
      const good = async () => {
        const me = (await call('session',200)).data as Record<string,unknown>;
        assert.equal(me.localUserId,USER_ID);
        assert.equal(me.authContextId,CONTEXT_ID);
        assert.equal(me.entry,entry);
        const reads = workspaceReads;
        assert.deepEqual(await call('workspaces',200),{data:[]});
        assert.equal(workspaceReads,reads+1);
      };
      await good();
      const original = f.store.readSession;
      const started = checkouts;
      f.store.readSession = async () => { throw Error('local lookup interrupted'); };
      for (const [path,method] of [['session','GET'],['workspaces','GET'],['workspaces/ws/boards/b/tasks/t','PATCH'],['workspaces/ws/boards/b/records/r','PUT']] as const) {
        const denial = await call(path,503,method);
        assert.equal(denial.error?.code,'IDENTITY_STATE_UNAVAILABLE');
        assert.equal(denial.data,undefined);
        if (method !== 'GET') assert.equal(denial.error?.details?.notDispatched,true);
      }
      assert.equal(checkouts,started);
      f.store.readSession = original;
      // The same error after the local actor check must never authorize a blind retry.
      failCheckout = true;
      for (const [path,method] of [['workspaces/ws/boards/b/tasks/t','PATCH'],['workspaces/ws/boards/b/records/r','PUT']] as const) {
        const late = await call(path,503,method);
        assert.equal(late.error?.code,'IDENTITY_STATE_UNAVAILABLE');
        assert.equal(late.error?.details?.notDispatched,undefined);
      }
      failCheckout = false;
      await good();
      // Four successful reads and both downstream failures still revalidate the local ProJet mapping.
      assert.deepEqual(f.counts(),{...before,mappingReadCount:before.mappingReadCount + 6});

      // A07: hold a second tab's GET inside the native store until logout has committed.
      let unblock!: () => void, entered!: () => void;
      const pending = new Promise<void>(resolve => { unblock = resolve; });
      const reading = new Promise<void>(resolve => { entered = resolve; });
      f.store.readSession = async key => {
        f.store.readSession = original;
        entered();
        await pending;
        return original.call(f.store, key);
      };
      const delayed = call('session',401);
      await Promise.race([reading, delayed.then(() => { throw Error('session lookup did not reach the store'); })]);
      const logout = await fetch(base+'/api/v1/session/logout',{method:'POST',redirect:'error',
        headers:{cookie,origin:base,'content-type':'application/json',
          'x-projed-expected-account-id':USER_ID,'x-projed-expected-context-id':CONTEXT_ID}}).finally(unblock);
      assert.equal(logout.status,200);
      assert.equal((await delayed).data,undefined);
      assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/u);
      await logout.arrayBuffer();
      const beforeOldTab = checkouts;
      for (const [path,method] of [['session','GET'],['workspaces','GET'],['workspaces/ws/boards/b/tasks/t','PATCH']] as const) {
        const refusal = await call(path,401,method);
        assert.equal(refusal.data,undefined);
        assert.ok(['ACTOR_INVALID','IDENTITY_INVALID'].includes(refusal.error!.code));
      }
      assert.equal(checkouts,beforeOldTab);
    }
  } finally {
    await kernel.shutdown();
  }
});

test('A06 expired native session permits a single exchange and never reuses a stale callback', async () => {
  for (const outcome of ['active','expired','offline','cancelled'] as const) {
    const f = fixture();
    const first = await start(f);
    const issued = await f.service.dispatchAuth(callbackRequest(MAIN_ORIGIN,cookieValue(first),
      authorizationFrom(first).searchParams.get('state')!), 'original-login');
    const cookie = cookieValue(issued);
    const old = f.store.sessions.get(digest(tokensFromCookie(cookie).sessionToken!))!;
    f.store.seedSession({...old,expiresAtMs:f.now()});
    await assert.rejects(f.service.resolveActor(request('GET','/api/v1/session',{host:host(MAIN_ORIGIN),cookie})),
      {code:'IDENTITY_INVALID'});
    const before = f.counts().producerCallCount;
    const login = await start(f,'main',undefined,'/boards?view=mine');
    const state = authorizationFrom(login).searchParams.get('state')!;
    if (outcome === 'expired') f.setIdentity(identityAt(f.now(),{sourceSessionExpiresAtMs:f.now()}));
    if (outcome === 'offline') f.setStateUnavailable(true);
    const callback = () => (outcome === 'cancelled' ? callbackCancelRequest : callbackRequest)(MAIN_ORIGIN,cookieValue(login),state);
    const result = await f.service.dispatchAuth(callback(),'resume-login');
    if (outcome === 'active') {
      assert.equal(result.status,303);
      assert.equal(result.headers?.location,MAIN_ORIGIN+'/boards?view=mine');
      const actor = await f.service.resolveActor(request('GET','/api/v1/session',
        {host:host(MAIN_ORIGIN),cookie:cookieValue(result)}));
      assert.equal(actor.localUserId,USER_ID);
    } else if (outcome === 'cancelled') {
      assert.equal(result.status,303);
      assert.equal(result.headers?.location,MAIN_ORIGIN+'/boards?view=mine');
      assert.equal(result.headers?.['referrer-policy'],'no-referrer');
    } else {
      assert.equal(result.status,outcome === 'expired' ? 401 : 503);
      assert.equal(result.headers?.location,undefined);
      assert.equal(result.headers?.['set-cookie'],undefined);
    }
    const again = await f.service.dispatchAuth(callback(),'repeat-callback');
    assert.ok(!again.headers?.location || again.headers.location===MAIN_ORIGIN+'/boards?view=mine');
    assert.equal(f.counts().producerCallCount,before+(outcome === 'cancelled' ? 0 : 1));
    assert.equal(f.store.sessions.size,outcome === 'active' ? 2 : 1);
  }
});

test('A06 prohibited destinations never create a broker transaction', async () => {
  const f = fixture();
  for (const path of ['//outside.invalid', 'https://outside.invalid/', '/%2Foutside.invalid/', '/%5Coutside.invalid/',
      '/a/../api/auth/jenfu-sso/callback','/%61pi/v1/session']) {
    const result = await start(f,'main',undefined,path);
    assert.equal(result.status,400);
    assert.equal(result.headers?.location,undefined);
  }
  assert.equal(f.store.intents.size,0);
  assert.equal(f.counts().producerCallCount,0);
});
