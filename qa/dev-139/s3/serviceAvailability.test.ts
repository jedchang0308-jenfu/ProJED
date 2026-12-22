import assert from 'node:assert/strict';
import test from 'node:test';
import { installServiceStatus, writesPaused } from '../../../src/services/httpApi/serviceAvailability';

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
    createElement: (tag: string) => tag === 'button' ? {style: {}} : banner,
    body: { append() {} },
  });
  let check: () => Promise<void> = async () => { throw Error('missing timer'); };
  let status = 200;
  let sessionReads = 0;
  let notice = {
    version: 1, eventId: 'd98fc5b2-7c04-4e33-853c-b4180f47fdb1', state: 'scheduled', scope: 'writes',
    updatedAt: new Date(Date.now() - 1000), startsAt: new Date(Date.now() + 600000), expiresAt: new Date(Date.now() + 1200000),
  };
  for (const [key, value] of Object.entries({
    document: page, window: Object.assign(new EventTarget(), {
      clearTimeout() {}, setTimeout(fn: typeof check) { check = fn; return 1; },
    }),
    fetch: async (url: string) => {
      if (url === '/api/v1/session') {
        sessionReads++;
        return Response.json({data:{localUserId:'qa',authContextId:'session'}});
      }
      return Response.json({ ...notice, code:'SERVICE_MAINTENANCE' }, {status});
    },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
  installServiceStatus();
  for (const scope of ['all', 'writes']) {
    notice = { ...notice, scope };
    await check();
    assert.match(banner.textContent, /預計維護時間.*請先儲存/);
    assert.match(banner.textContent, scope === 'writes' ? /暫停儲存/ : /全站暫停服務/);
    assert.ok(banner.textContent.includes(notice.startsAt.toLocaleString('zh-TW')));
    assert.equal(button?.textContent, '收起');
    button!.onclick();
    await check();
    assert.equal(banner.hidden, true);
    notice.startsAt = new Date(+notice.startsAt + 30000);
    await check();
    assert.equal(banner.hidden, false);
    assert.equal(writesPaused(), false);
  }
  notice.state = 'ready';
  notice.scope = 'all';
  await check();
  assert.equal(banner.hidden, true);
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
  let now = Date.now();
  t.mock.method(Date,'now',() => now);
  status = 503;
  notice = {...notice, state:'maintenance', scope:'all', expiresAt:new Date(now + 90000)};
  await check();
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
  await check();
  assert.equal(sessionReads,1);
  assert.equal(writesPaused(),false);
});
