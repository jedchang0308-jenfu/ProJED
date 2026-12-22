import assert from 'node:assert/strict';
import test from 'node:test';

import { HttpApiClient, type HttpApiFetch } from '../../../src/services/httpApi/httpApiClient.js';
import { createHttpSessionAdapter, validateLoginAuthorizationUrl } from '../../../src/services/httpApi/sessionAdapter.js';

import { createHttpCollaborationAdapter } from '../../../src/services/httpApi/collaborationAdapter.js';

test('device renewal delay is bounded and cannot carry over to another account or context', async t => {
  let now = 5000;
  t.mock.method(Date, 'now', () => now);
  let delay: unknown = 1000;
  const client = new HttpApiClient(async () => Response.json({ data: {
    localUserId: 'a', email: null, displayName: null, createdAt: 1, expiresAt: 99_999,
    entry: 'main', authContextId: 'initial', rememberedDevice: true, deviceRenewalDelayMs: delay,
  } }));
  const adapter = createHttpSessionAdapter(client);
  await adapter.getSession();
  assert.equal(adapter.deviceRenewalDue(), false);
  client.bindExpectedActor({ accountId: 'a', contextId: 'changed' });
  assert.equal(adapter.deviceRenewalDue(), true);
  await adapter.getSession();
  now += 1000;
  assert.equal(adapter.deviceRenewalDue(), true);
  for (delay of [undefined, '1000', -1, 43_200_001]) {
    await adapter.getSession();
    assert.equal(adapter.deviceRenewalDue(), true);
  }
});

test('initial authorized index is distinct from revision polling and supports old servers', async () => {
  const seen: Array<string | null> = [];
  let index: unknown = [{ id: 'w', title: 'Workspace', boards: [] }];
  const client = new HttpApiClient(async (path, init) => {
    assert.equal(path, '/api/v1/scope-revisions');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-projed-expected-context-id'), 'session');
    const include = headers.get('x-projed-include-workspaces');
    seen.push(include);
    return Response.json({ data: [{ workspaceId: 'w', revision: '2', updatedAt: 1 }],
      ...(include ? { workspaces: index } : {}) });
  });
  client.bindExpectedActor({ accountId: 'a', contextId: 'session' });
  const adapter = createHttpCollaborationAdapter(client);
  const [initial, revisions] = await Promise.all([adapter.loadInitialScope(), adapter.listResourceRevisions()]);
  assert.deepEqual(seen, ['1', null]);
  assert.deepEqual(initial.revisions, revisions);
  assert.deepEqual(initial.workspaces, index);
  index = undefined;
  assert.equal((await adapter.loadInitialScope()).workspaces, undefined);
  index = [];
  assert.deepEqual((await adapter.loadInitialScope()).workspaces, []);
  index = [{ id: 'w', title: 'invalid' }];
  await assert.rejects(adapter.loadInitialScope(), /INVALID_WORKSPACE_BOARDS/);
});

const future = Date.now() + 60_000;
const appOrigin = 'https://projed.example.test';
const state = 'S'.repeat(43);
const challenge = 'C'.repeat(43);

test('local policy accepts an elapsed legacy horizon only with the exact persistent response contract', async () => {
  const policy={expiresAt:null,persistence:'local-unbounded',policyVersion:'jenfu.local-session-policy.v1'};
  const read=(session:unknown)=>createHttpSessionAdapter(new HttpApiClient(async()=>Response.json({data:{
    localUserId:'local-a',email:null,displayName:null,createdAt:1,expiresAt:1,
    entry:'main',authContextId:'local-context',...(session===undefined?{}:{session}),
  }}))).getSession();
  assert.deepEqual((await read(policy)).session,policy);
  for(const invalid of [undefined,null,{...policy,expiresAt:1},{...policy,policyVersion:'unknown'},
    {...policy,persistence:'finite'},{...policy,extra:true}])await assert.rejects(read(invalid));
});

test('remembered sessions renew with the bound actor and cannot adopt a late account or context', async () => {
  const actor = { accountId: 'a', contextId: 'original' };
  let reply!: (response: Response) => void;
  const client = new HttpApiClient(async (path, init) => {
    assert.equal(String(path), '/api/v1/session/renew');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.credentials, 'same-origin');
    assert.deepEqual(JSON.parse(String(init?.body)), {});
    assert.equal(new Headers(init?.headers).get('x-projed-expected-account-id'), actor.accountId);
    assert.equal(new Headers(init?.headers).get('x-projed-expected-context-id'), actor.contextId);
    return new Promise<Response>(resolve => { reply = resolve; });
  });
  const session = createHttpSessionAdapter(client);
  const profile = (id = 'a', context = 'original', rememberedDevice: unknown = true) => Response.json({ data: {
    localUserId: id, email: null, displayName: null, createdAt: 1, expiresAt: future,
    entry: 'main', authContextId: context, rememberedDevice,
  } });
  client.bindExpectedActor(actor);
  const renewal = session.renew();
  reply(profile());
  assert.equal((await renewal).rememberedDevice, true);
  for (const result of [profile('b'), profile('a', 'other'), profile('a', 'original', 'true')]) {
    const invalid = session.renew();
    reply(result);
    await assert.rejects(invalid);
    assert.deepEqual(client.snapshotExpectedActor(), actor);
  }
  const late = session.renew();
  const next = { accountId: 'b', contextId: 'next' };
  client.bindExpectedActor(next);
  reply(profile());
  await assert.rejects(late, { code: 'ACTOR_CHANGED' });
  assert.deepEqual(client.snapshotExpectedActor(), next);
});

test('remember-device is an explicit login choice and is not inferred from a previous session', async () => {
  const restore = installWindowOrigin(appOrigin);
  try {
    const bodies: unknown[] = [];
    const session = createHttpSessionAdapter(new HttpApiClient(async (_path, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({ data: { authorizationUrl: authorizationUrl() } });
    }));
    await session.startLogin('main', '/', undefined, true);
    await session.startLogin('quick', '/quick-task/', undefined, false, true);
    assert.deepEqual(bodies, [
      { entry: 'main', returnPath: '/', rememberDevice: true },
      { entry: 'quick', returnPath: '/quick-task/', accountSelection: true },
    ]);
  } finally { restore(); }
});

test('checking a workbench Session never adopts a different actor or replaces a newer login', async () => {
  const expected = { accountId: 'a', contextId: 'a-original' };
  const next = { accountId: 'b', contextId: 'b-new' };
  const profile = (id: string, context: string) => Response.json({ data: {
    localUserId: id, email: null, displayName: null, createdAt: 1, expiresAt: future, entry: 'main', authContextId: context,
  } });
  let deliver!: (response: Response) => void;
  const client = new HttpApiClient(async (_path, init) => {
    assert.equal(new Headers(init?.headers).get('x-projed-expected-context-id'), expected.contextId);
    return new Promise<Response>(resolve => { deliver = resolve; });
  });
  const session = createHttpSessionAdapter(client);
  client.bindExpectedActor(expected);
  for (const response of [profile('b', 'b-new'), profile('a', 'a-different-login')]) {
    const read = session.verifyBoundActor('a', 'main');
    deliver(response);
    await assert.rejects(read, { code: 'ACTOR_CHANGED' });
    assert.deepEqual(client.snapshotExpectedActor(), expected);
  }
  const read = session.verifyBoundActor('a', 'main');
  client.bindExpectedActor(next);
  deliver(profile('a', 'a-original'));
  await assert.rejects(read, { code: 'ACTOR_CHANGED' });
  assert.deepEqual(client.snapshotExpectedActor(), next);
});

test('temporary Session failure preserves the currently bound account until a verified denial', async () => {
  let status = 503;
  const client = new HttpApiClient(async () => Response.json({error: {code: status === 401 ? 'ACTOR_INVALID' : 'DB_UNAVAILABLE'}}, {status}));
  const adapter = createHttpSessionAdapter(client);
  const actor = {accountId: 'a', contextId: 'original'};
  client.bindExpectedActor(actor);
  await assert.rejects(adapter.getSession());
  assert.deepEqual(client.getExpectedActor(), actor);
  status = 401;
  await assert.rejects(adapter.getSession());
  assert.equal(client.getExpectedActor(), null);
});

test('A07 profile update cannot adopt an unrelated account or session', async () => {
  for (const [account,context] of [['b','new'],['a','other']]) {
    const client = new HttpApiClient(async () => Response.json({data:{localUserId:account,authContextId:context,
      entry:'main',email:null,displayName:null,createdAt:1,expiresAt:future}}));
    const previous = {accountId:'a',contextId:'old'};
    client.bindExpectedActor(previous);
    await assert.rejects(createHttpSessionAdapter(client).updateDisplayName('new name'),{code:'ACTOR_CHANGED'});
    assert.deepEqual(client.getExpectedActor(),previous);
  }
});

test('A07 late logout success and denial leave a new binding untouched', async () => {
  for (const status of [200,401,403,503]) {
    let finish!: (response:Response) => void;
    const client = new HttpApiClient(async () => new Promise<Response>(resolve => { finish = resolve; }));
    client.bindExpectedActor({accountId:'a',contextId:'old'});
    const late = createHttpSessionAdapter(client).logout();
    const next = {accountId:'b',contextId:'new'};
    client.bindExpectedActor(next);
    finish(Response.json(status === 200 ? {data:null} : {error:{code:'ACTOR_INVALID'}},{status}));
    await assert.rejects(late,{ code:'ACTOR_CHANGED' });
    assert.deepEqual(client.getExpectedActor(),next);
  }
});

test('A07 an unbound session read cannot reverse revocation or clear a new browser identity', async () => {
  const old = {accountId:'a',contextId:'old'};
  const current = {accountId:'b',contextId:'new'};
  for (const next of [null, current]) for (const status of [200,401,403,503]) {
    let finish!: (r:Response) => void;
    const client = new HttpApiClient(async () => new Promise<Response>(resolve => { finish = resolve; }));
    client.bindExpectedActor(old);
    const late = createHttpSessionAdapter(client).getSession();
    client.clearExpectedActor(old);
    if (next) client.bindExpectedActor(next);
    finish(Response.json(status === 200 ? {data:{localUserId:'a',authContextId:'old',entry:'main',email:null,
      displayName:null,createdAt:1,expiresAt:future}} : {error:{code:'ACTOR_INVALID'}},{status}));
    await assert.rejects(late,{ code:'ACTOR_CHANGED' });
    assert.deepEqual(client.getExpectedActor(),next);
  }
});

test('late Session success or denial cannot replace the current account binding', async () => {
  const profile = (id: string) => Response.json({ data: { localUserId: id, email: null, displayName: null,
    createdAt: 1, expiresAt: future, authContextId: 'session-' + id, entry: 'main' } });
  for (const stale of [profile('a'), new Response(null, { status: 401 })]) {
    let deliver!: (response: Response) => void;
    let calls = 0;
    const client = new HttpApiClient(async (_input, init) => {
      if (++calls === 1) return new Promise<Response>(resolve => { deliver = resolve; });
      if (calls === 2) return profile('b');
      assert.equal(new Headers(init?.headers).get('x-projed-expected-account-id'), 'b');
      return Response.json({ data: [] });
    });
    const session = createHttpSessionAdapter(client);
    const late = session.getSession();
    assert.equal((await session.getSession()).uid, 'b');
    deliver(stale);
    await assert.rejects(late, { code: 'ACTOR_CHANGED' });
    assert.equal(client.clearExpectedActor({ accountId: 'a', contextId: 'session-a' }), false);
    assert.equal(client.clearExpectedActor({ accountId: 'b', contextId: 'older-session-b' }), false);
    await client.request('/api/v1/workspaces');
  }
});

const authorizationUrl = (overrides: Record<string, string> = {}) => {
  const query = new URLSearchParams({
    client_id: 'projed',
    redirect_uri: `${appOrigin}/api/auth/jenfu-sso/callback`,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    ...overrides,
  });
  return `https://broker.example.test/api/sso/authorize?${query}`;
};

function installWindowOrigin(origin: string): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin } },
  });
  return () => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  };
}

test('session adapter binds mutations to the session actor and parses the profile', async () => {
  const calls: Array<{ path: string; method: string; body?: string; headers: Headers }> = [];
  const fetcher: HttpApiFetch = async (input, init) => {
    calls.push({
      path: String(input), method: init?.method ?? 'GET', body: init?.body as string | undefined,
      headers: new Headers(init?.headers),
    });
    return Response.json({ data: {
      localUserId: 'user-1', email: 'user@example.invalid', displayName: 'User', createdAt: 1,
      expiresAt: future, authContextId: 'context-1', entry: 'main',
    } });
  };
  const adapter = createHttpSessionAdapter(new HttpApiClient(fetcher));

  assert.equal((await adapter.getSession()).uid, 'user-1');
  assert.equal((await adapter.updateDisplayName('Renamed')).displayName, 'User');
  await adapter.logout();

  assert.deepEqual(calls.map(call => [call.method, call.path]), [
    ['GET', '/api/v1/session'],
    ['PATCH', '/api/v1/session/profile'],
    ['POST', '/api/v1/session/logout'],
  ]);
  assert.deepEqual(JSON.parse(calls[1]!.body!), { displayName: 'Renamed' });
  assert.equal(calls[0]!.headers.get('x-projed-expected-account-id'), null);
  for (const call of calls.slice(1)) {
    assert.equal(call.headers.get('x-projed-expected-account-id'), 'user-1');
    assert.equal(call.headers.get('x-projed-expected-context-id'), 'context-1');
  }
});

test('session adapter rejects expired or malformed server identity', async () => {
  const fetcher: HttpApiFetch = async () => Response.json({ data: {
    localUserId: 'user-1', email: null, displayName: null, createdAt: 1,
    expiresAt: Date.now() - 1, authContextId: 'context-1', entry: 'main',
  } });
  await assert.rejects(
    createHttpSessionAdapter(new HttpApiClient(fetcher)).getSession(),
    /HTTP_API_INVALID_SESSION_DATA/,
  );
});

test('session adapter starts same-origin login with the selected app entry and validates the broker URL', async () => {
  const restoreWindow = installWindowOrigin(appOrigin);
  try {
    const calls: Array<{ path: string; init?: RequestInit }> = [];
    const client = new HttpApiClient(async (input, init) => {
      calls.push({ path: String(input), init });
      return Response.json({ data: { authorizationUrl: authorizationUrl() } });
    });
    client.bindExpectedActor({ accountId: 'stale-account', contextId: 'stale-context' });
    const adapter = createHttpSessionAdapter(client);

    assert.equal(await adapter.startLogin('quick', '/quick-task/?capture=clean'), authorizationUrl());
    assert.equal(await adapter.startLogin('main', '/?board=one'), authorizationUrl());
    assert.deepEqual(calls.map(call => [call.path, call.init?.method]), [
      ['/api/v1/session/login', 'POST'], ['/api/v1/session/login', 'POST'],
    ]);
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      entry: 'quick', returnPath: '/quick-task/?capture=clean',
    });
    assert.deepEqual(JSON.parse(String(calls[1]?.init?.body)), {
      entry: 'main', returnPath: '/?board=one',
    });
    assert.equal(calls[0]?.init?.credentials, 'same-origin');
    assert.equal(calls[0]?.init?.cache, 'no-store');
    for (const call of calls) {
      assert.equal(new Headers(call.init?.headers).get('x-projed-expected-account-id'), null);
    }
    assert.equal(validateLoginAuthorizationUrl(
      'http://127.0.0.1:4174/api/sso/authorize?client_id=projed'
        + `&redirect_uri=${encodeURIComponent('http://localhost:4173/api/auth/jenfu-sso/callback')}`
        + `&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&state=${state}`,
      'http://localhost:4173',
    ).startsWith('http://127.0.0.1:4174/'), true);
  } finally {
    restoreWindow();
  }
});

test('login URL and return path reject cross-client, duplicate, extra, malformed, and external values', async () => {
  const restoreWindow = installWindowOrigin(appOrigin);
  try {
    const invalidUrls = [
      'javascript:alert(1)',
      authorizationUrl({ client_id: 'platform' }),
      `${authorizationUrl()}&state=${state}`,
      `${authorizationUrl()}&scope=openid`,
      authorizationUrl({ code_challenge: 'short' }),
      authorizationUrl({ state: 'short' }),
      authorizationUrl({ redirect_uri: 'https://other.example.test/api/auth/jenfu-sso/callback' }),
      authorizationUrl().replace('https://broker.example.test', 'http://broker.example.test'),
    ];
    for (const value of invalidUrls) {
      assert.throws(() => validateLoginAuthorizationUrl(value, appOrigin), /HTTP_API_INVALID_LOGIN_URL/);
    }

    let requests = 0;
    const adapter = createHttpSessionAdapter(new HttpApiClient(async () => {
      requests += 1;
      return Response.json({ data: { authorizationUrl: authorizationUrl() } });
    }));
    await assert.rejects(adapter.startLogin('main', 'https://evil.example.test/'), /HTTP_API_INVALID_LOGIN_RETURN_PATH/);
    for (const path of ['//evil.example.test/', '/%2Fevil.example.test/', '/a/../api/auth/jenfu-sso/callback', '/%61pi/v1/session', '/%5Cevil.invalid']) {
      await assert.rejects(adapter.startLogin('main', path), /HTTP_API_INVALID_LOGIN_RETURN_PATH/);
    }
    assert.equal(requests, 0);
  } finally {
    restoreWindow();
  }
});

test('Google account selection only opens the broker login with a validated same-broker PKCE return', () => {
  const authorize = new URL(authorizationUrl());
  const login = new URL('/login', authorize.origin);
  login.searchParams.set('reason', 'account-selection');
  login.searchParams.set('returnTo', authorize.pathname + authorize.search);
  assert.equal(validateLoginAuthorizationUrl(login.toString(), appOrigin), login.toString());
  for (const returnTo of ['https://evil.example.test/', '//evil.example.test/', '/login?returnTo=/api/sso/authorize?', '/api/sso/authorize?client_id=other', new URL(authorizationUrl({ redirect_uri: 'https://evil.example.test/callback' })).pathname + new URL(authorizationUrl({ redirect_uri: 'https://evil.example.test/callback' })).search]) {
    const unsafe = new URL(login); unsafe.searchParams.set('returnTo', returnTo);
    assert.throws(() => validateLoginAuthorizationUrl(unsafe.toString(), appOrigin), /HTTP_API_INVALID_LOGIN_URL/);
  }
  for (const query of ['&reason=account-selection', '&returnTo=/api/sso/authorize?', '&next=https://evil.example.test']) {
    assert.throws(() => validateLoginAuthorizationUrl(login.toString() + query, appOrigin), /HTTP_API_INVALID_LOGIN_URL/);
  }
});

test('legacy or v1 maintenance preserves the bound actor and never retries POST', async () => {
  for (const body of ['ProJED maintenance', JSON.stringify({code:'SERVICE_MAINTENANCE'})]) {
    let count = 0;
    const client = new HttpApiClient(async () => {
      count++;
      return new Response(body, {status:503,headers:{'retry-after':'60'}});
    });
    const actor = {accountId:'first',contextId:'session'};
    client.bindExpectedActor(actor);
    await assert.rejects(createHttpSessionAdapter(client).getSession(), {code:'SERVICE_MAINTENANCE', retryAfterMs:60000});
    assert.deepEqual(client.getExpectedActor(),actor);
    await assert.rejects(client.request('/api/v1/quick-tasks',{method:'POST',body:{}}), {code:'SERVICE_MAINTENANCE'});
    assert.equal(count,2);
  }
});
