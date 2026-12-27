import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';

const source = buildSync({
  entryPoints: ['src/services/platformLogout.ts'], bundle: true, write: false,
  format: 'iife', globalName: 'portal', define: { 'import.meta.env.DEV': 'false' },
}).outputFiles[0]!.text;

function fixture(fetch: (path:string, init:RequestInit) => Promise<{ status: number }>) {
  const navigation: string[] = [];
  const window = Object.assign(new EventTarget(), {
    location: { origin: 'https://projed-prod-9536592944.asia-east1.run.app',
      replace: (url: string) => navigation.push(url), assign: (url: string) => navigation.push(url) },
    setInterval, clearInterval, open: () => null, alert: () => {},
  });
  const document = Object.assign(new EventTarget(),{hidden:false});
  const portal = runInNewContext(source + '\nportal', { window, document, navigator: { onLine: true }, fetch, AbortController, AbortSignal });
  return { window, navigation, portal, document };
}

test('focus checks stay in ProJet and only expire a live watch on 401', async () => {
  let status = 0;
  let expired = 0;
  const { window, navigation, portal } = fixture(async () => {
    if (!status) throw new Error('offline');
    return { status };
  });
  const stop = portal.watchSignedOut('/api/v1/session', (reason:string) => { assert.equal(reason,'denied'); expired++; });
  try {
    for (status of [0, 503, 200, 401]) {
      window.dispatchEvent(new Event('focus'));
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(expired, status === 401 ? 1 : 0);
    }
    window.dispatchEvent(new Event('focus'));
  } finally { stop(); }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(expired, 1);
  assert.deepEqual(navigation, []);
});

test('logout confirmation checks the bound actor, opens separately or warns when blocked', async () => {
  const target = 'a'.repeat(32) + '.' + 'b'.repeat(64);
  const { window, navigation, portal } = fixture(async () => ({ status: 200, ok: true, json: async () => ({ target }) }));
  let alerts = 0;
  window.alert = () => { alerts++; };
  await portal.requestPlatformLogout('user-a', 'context-a');
  assert.equal(alerts, 1);
  let destination = '';
  const popup = { opener: window, location: { replace: (url: string) => { destination = url; } } };
  Object.assign(window, { open: () => popup });
  await portal.requestPlatformLogout('user-a', 'context-a');
  assert.equal(popup.opener, null);
  assert.equal(destination, 'https://jenfu-platform-prod-9536592944.asia-east1.run.app/logout/projed#' + target);
  assert.deepEqual(navigation, []);
});

test('DEV-151 linked Quick and staging logout stay on their own platform and require the original actor', async () => {
  const target = 'a'.repeat(32) + '.' + 'b'.repeat(64);
  for (const [origin, issuer] of [
    ['https://projed-prod-56gnizku7q-de.a.run.app', 'https://jenfu-platform-prod-9536592944.asia-east1.run.app'],
    ['https://projed-stg-1055054506544.asia-east1.run.app', 'https://jenfu-platform-stg-1055054506544.asia-east1.run.app'],
  ] as const) {
    let destination = '';
    const calls: Array<[string, RequestInit]> = [];
    const { window, portal } = fixture(async (path, init) => {
      calls.push([path, init]);
      return { status: 200, ok: true, json: async () => ({ target }) };
    });
    window.location.origin = origin;
    Object.assign(window, { open: () => ({ location: { replace: (url: string) => { destination = url; } } }) });
    assert.equal(portal.isLinkedPortal(), true);
    if (origin.includes('-stg-')) assert.equal(portal.agentSettingsUrls(), null);
    await portal.requestPlatformLogout('actor', '');
    assert.equal(calls.length, 0);
    await portal.requestPlatformLogout('actor', 'context');
    assert.equal(destination, issuer + '/logout/projed#' + target);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]![0], '/api/v1/session');
    const headers = new Headers(calls[0]![1].headers);
    assert.equal(headers.get('x-projed-expected-account-id'), 'actor');
    assert.equal(headers.get('x-projed-expected-context-id'), 'context');
    window.location.origin = origin + '.invalid';
    assert.equal(portal.isLinkedPortal(), false);
    await portal.requestPlatformLogout('actor', 'context');
    assert.equal(calls.length, 1);
  }
});

test('DEV-151 a pending logout blocks quick writes before dispatch even on a fresh page', async () => {
  const clientSource = buildSync({
    entryPoints: ['src/services/httpApi/httpApiClient.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'http', define: { 'import.meta.env': '{}' },
  }).outputFiles[0]!.text;
  const marker = 'e'.repeat(64);
  const localStorage = { getItem: (key: string) => key === 'projed.pendingGlobalLogout.v1' ? marker : null };
  const http = runInNewContext(clientSource + '\nhttp', { localStorage, Headers, URL, AbortSignal, setTimeout, clearTimeout });
  let sent = 0;
  const client = new http.HttpApiClient(async () => { sent++; throw new Error('not expected'); });
  client.bindExpectedActor({ accountId: 'actor', contextId: 'context' });
  await assert.rejects(client.request('/api/v1/quick-tasks', {
    method: 'POST', body: { title: 'offline' }, expectedActor: client.getExpectedActor(),
  }), { code: 'ACTOR_CHANGED' });
  assert.equal(sent, 0);
});

test('changed account, older server and errors do not fall back to company logout', async () => {
  for (const status of [200, 401, 409, 503]) {
    let closed = false;
    let navigated = false;
    const { window, portal } = fixture(async () => ({ status, ok: status === 200, json: async () => ({}) }));
    Object.assign(window, { open: () => ({ close: () => { closed = true; }, location: { replace: () => { navigated = true; } } }) });
    await portal.requestPlatformLogout('user-a', 'context-a');
    assert.equal(closed, true);
    assert.equal(navigated, false);
  }
});

test('A12 bound logout checks stay passive and stale 401 cannot sign out a resumed tab', async t => {
  let expired=0, finish!:(response:{status:number})=>void;
  const old=new Promise<{status:number}>(resolve=>{finish=resolve});
  const calls:RequestInit[]=[];
  const {window,document,portal}=fixture(async (_path,init)=>{
    calls.push(init);
    return calls.length===1?old:{status:calls.length===2?200:401};
  });
  const stop=portal.watchSignedOut('/api/v1/session',()=>expired++);
  t.after(stop);
  window.dispatchEvent(new Event('focus'));
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('online'));
  assert.equal(calls.length,1);
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  finish({status:401});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(expired,0);
  assert.equal(calls.length,2);
  assert.equal(calls[0]!.signal!.aborted,true);
  assert.equal(new Headers(calls[1]!.headers).get('x-jenfu-session-probe'),'v1');
  window.dispatchEvent(new Event('focus'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(expired,1);
});

test('A06 a successful session for another account or context closes the old editor without adopting it', async () => {
  let expired = 0;
  let data:unknown;
  const {window,portal,navigation} = fixture(async () => Response.json({data}));
  const stop = portal.watchSignedOut('/api/v1/session', (reason:string) => { assert.equal(reason,'changed'); expired++; }, {accountId:'company',contextId:'old'});
  try {
    for (const [account, context, expected] of [
      ['company','old',0], ['personal',null,0], ['personal','new',1], ['company','new',2],
    ] as const) {
      data = {localUserId:account,authContextId:context,entry:'main',email:null,displayName:null,createdAt:0,expiresAt:Date.now()+60000};
      window.dispatchEvent(new Event('focus'));
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(expired,expected);
    }
    assert.deepEqual(navigation,[]);
  } finally { stop(); }
});
