import assert from 'node:assert/strict';
import test from 'node:test';
import { installServiceStatus, writesPaused } from '../../../src/services/httpApi/serviceAvailability';

test('scheduled notices accept writes and all scopes, expire and never announce a hold', async t => {
  const banner = { hidden: false, textContent: '', style: {}, setAttribute() {} };
  const page = Object.assign(new EventTarget(), { createElement: () => banner, body: { append() {} } });
  let check: () => Promise<void> = async () => { throw Error('missing timer'); };
  let status = 200;
  let sessionReads = 0;
  let notice = {
    version: 1, eventId: 'd98fc5b2-7c04-4e33-853c-b4180f47fdb1', state: 'scheduled', scope: 'writes',
    updatedAt: new Date(Date.now() - 1000), startsAt: new Date(Date.now() + 5000), expiresAt: new Date(Date.now() + 60000),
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
    assert.match(banner.textContent, /預計維護時間/);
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
  notice = {...notice, state:'scheduled', expiresAt:new Date(now + 90000)};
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
