import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpApiClient } from '../../../src/services/httpApi/httpApiClient';
import { getCollapsedNotice, getServiceNotice, installServiceStatus, subscribeServiceNotice, writesPaused } from '../../../src/services/httpApi/serviceAvailability';

test('scheduled notices accept writes and all scopes, expire and never announce a hold', async t => {
  let button: {onclick: () => void; textContent: string} | undefined;
  let text = '';
  const banner = {
    hidden: false, style: {}, setAttribute() {},
    get textContent() { return text; },
    set textContent(value: string) { text = value; button = undefined; },
    contains(value: unknown) { return value === button; },
    append(child: typeof button) { button = child; },
  };
  const page = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: (tag: string) => tag === 'button' ? {style: {}, setAttribute() {}} : banner,
    body: { append() {} },
  });
  let check: () => Promise<void> = async () => { throw Error('missing timer'); };
  let status = 200;
  let sessionReads = 0;
  let identity = 'session';
  let healthOnly = false;
  let notice = {
    version: 1, eventId: 'd98fc5b2-7c04-4e33-853c-b4180f47fdb1', state: 'scheduled', scope: 'writes',
    updatedAt: new Date(Date.now() - 1000), startsAt: new Date(Date.now() + 600000), expiresAt: new Date(Date.now() + 1200000),
  };
  for (const [key, value] of Object.entries({
    document: page, window: Object.assign(new EventTarget(), {
      clearTimeout() {}, setTimeout(fn: typeof check) { check = fn; return 1; },
    }),
    fetch: async (url: string, init: RequestInit) => {
      if (url === '/api/v1/session') {
        assert.equal(new Headers(init.headers).get('x-jenfu-session-probe'),'v1');
        sessionReads++;
        return Response.json({data:{localUserId:'qa',authContextId:identity}});
      }
      assert.equal(url,'/api/service-status');
      assert.equal(init.credentials,'omit');
      if (healthOnly) return new Response('OK');
      return Response.json({ ...notice, code:'SERVICE_MAINTENANCE' }, {status});
    },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
  installServiceStatus();
  const changes: string[] = [];
  t.after(subscribeServiceNotice(() => changes.push(getServiceNotice())));
  for (const scope of ['all', 'writes']) {
    notice = { ...notice, scope };
    await check();
    assert.match(banner.textContent, /預計維護時間.*請先儲存/);
    assert.match(banner.textContent, scope === 'writes' ? /暫停儲存/ : /全站暫停服務/);
    assert.ok(banner.textContent.includes(notice.startsAt.toLocaleString('zh-TW')));
    assert.equal(button?.textContent, '×');
    const scheduled = getServiceNotice();
    assert.equal(getCollapsedNotice(), '');
    const before = changes.length;
    assert.equal(scheduled, banner.textContent);
    button!.onclick();
    await check();
    assert.equal(banner.hidden, true);
    assert.equal(getServiceNotice(), scheduled);
    assert.equal(changes.length, before + 1);
    assert.equal(getCollapsedNotice(), scheduled);
    notice.startsAt = new Date(+notice.startsAt + 30000);
    await check();
    assert.equal(banner.hidden, false);
    assert.notEqual(getServiceNotice(), scheduled);
    assert.equal(writesPaused(), false);
  }
  notice.state = 'ready';
  notice.scope = 'all';
  await check();
  assert.equal(banner.hidden, true);
  assert.equal(getServiceNotice(), '');
  for (const startsAt of [new Date(0), notice.expiresAt, new Date(+notice.expiresAt + 1)]) {
    notice = {...notice, state: 'scheduled', startsAt};
    await check();
    assert.match(banner.textContent, /暫時無法確認/);
    assert.equal(writesPaused(), false);
  }
  notice = { ...notice, expiresAt: new Date(0) };
  await check();
  assert.match(banner.textContent, /暫時無法確認/);
  assert.equal(writesPaused(), false);
  // A delayed fetch may finish even after abort (e.g. the response was buffered).
  const queue: {signal:AbortSignal; done:(response:Response)=>void}[] = [];
  const originalFetch = fetch;
  Object.defineProperty(globalThis, 'fetch', {configurable:true, value: (_:string,init:RequestInit) =>
    new Promise<Response>(done => queue.push({done,signal:init.signal!}))});
  const old = check();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(queue.length, 2);
  assert.equal(queue[0].signal.aborted, true);
  const body = { ...notice, state:'scheduled', startsAt:new Date(Date.now()+60000), expiresAt:new Date(Date.now()+120000) };
  queue[0].done(Response.json({...body,state:'ready'}));
  await old;
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(queue.length, 2);
  queue[1].done(Response.json(body));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(banner.textContent,/預計維護時間/);
  const late = check();
  window.dispatchEvent(new Event('offline'));
  window.dispatchEvent(new Event('online'));
  assert.equal(queue.length,4);
  queue[3].done(Response.json({...body,state:'ready'}));
  await new Promise(resolve=>setImmediate(resolve));
  queue[2].done(Response.json(body));
  await late;
  assert.equal(banner.hidden,true);
  Object.defineProperty(globalThis, 'fetch', {configurable:true,value:originalFetch});
  let now = Date.now();
  t.mock.method(Date,'now',() => now);
  notice = { ...body, startsAt: new Date(now + 50000) };
  await check();
  assert.ok(button);
  button.onclick();
  assert.equal(banner.hidden, true);
  status = 503;
  notice = {...notice, state:'maintenance', scope:'all', expiresAt:new Date(now + 90000)};
  await check();
  assert.equal(banner.hidden,false);
  assert.match(getServiceNotice(), /維護中/);
  assert.equal(writesPaused(),true);
  now += 100000;
  status = 404;
  await check();
  assert.equal(writesPaused(),true);
  status = 200;
  notice.state = 'ready';
  await check();
  assert.equal(writesPaused(),true);
  notice = {...notice, state:'scheduled', startsAt:new Date(now + 60000), expiresAt:new Date(now + 90000)};
  await check();
  assert.equal(writesPaused(),true);
  notice.state='ready';
  await check();
  assert.equal(writesPaused(),true);
  assert.equal(sessionReads,0);
  const {httpApiClient} = await import('../../../src/services/httpApi/backend.js');
  httpApiClient.bindExpectedActor({accountId:'qa',contextId:'session'});
  for (const [offset,expiry] of [[2001,90000],[40,40],[40,39],[-1,0]] as const) {
    notice = {...notice, updatedAt:new Date(now+offset), expiresAt:new Date(now+expiry)};
    await check();
    assert.equal(writesPaused(),true);
    assert.equal(sessionReads,0);
  }
  notice = {...notice,updatedAt:new Date(now+2000),expiresAt:new Date(now+90000)};
  healthOnly = true;
  await check();
  assert.equal(sessionReads,0);
  assert.equal(writesPaused(),true);
  healthOnly = false;
  notice = {...notice,state:'degraded',scope:'writes'};
  await check();
  assert.match(banner.textContent,/可讀取.*暫停儲存/);
  assert.equal(writesPaused(),true);
  await assert.rejects(httpApiClient.request('/api/v1/tasks',{method:'PATCH',body:{title:'unsaved'}}),{code:'SERVICE_MAINTENANCE'});
  now += 61000;
  notice = {...notice,state:'ready',scope:'all'};
  identity = 'different';
  await check();
  assert.equal(sessionReads,1);
  assert.equal(writesPaused(),true);
  identity = 'session';
  await check();
  assert.equal(sessionReads,2);
  assert.equal(writesPaused(),false);
  assert.equal(getServiceNotice(),'');
  assert.equal(banner.hidden,true);

  for (const maintenance of [new Response('ProJED maintenance',{status:503}),
    Response.json({code:'SERVICE_MAINTENANCE'},{status:503})]) {
    let sent = 0;
    const client = new HttpApiClient(async (_,init) => {
      if (init?.method === 'GET') return Response.json({data:['task']});
      sent++;
      return maintenance;
    });
    const save = () => client.request('/api/v1/tasks',{method:'PATCH',body:{title:'held'}});
    await assert.rejects(save(),{code:'SERVICE_MAINTENANCE'});
    assert.equal(writesPaused(),true);
    await assert.rejects(save(),{code:'SERVICE_MAINTENANCE'});
    assert.equal(sent,1);
    assert.deepEqual(await client.request('/api/v1/tasks'),{data:['task']});
    now += 61000;
    notice = {...notice,updatedAt:new Date(now),expiresAt:new Date(now+90000)};
    await check();
    assert.equal(writesPaused(),false);
    assert.equal(sent,1);
  }
});
