import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';

const source = buildSync({
  entryPoints: ['src/services/platformLogout.ts'], bundle: true, write: false,
  format: 'iife', globalName: 'portal', define: { 'import.meta.env.DEV': 'false' },
}).outputFiles[0]!.text;

function fixture(fetch: () => Promise<{ status: number }>) {
  const navigation: string[] = [];
  const window = Object.assign(new EventTarget(), {
    location: { origin: 'https://projed-prod-9536592944.asia-east1.run.app',
      replace: (url: string) => navigation.push(url), assign: (url: string) => navigation.push(url) },
    setInterval, clearInterval, open: () => null, alert: () => {},
  });
  const portal = runInNewContext(source + '\nportal', { window, document: new EventTarget(), fetch, AbortController, AbortSignal });
  return { window, navigation, portal };
}

test('focus checks stay in ProJet and only expire a live watch on 401', async () => {
  let status = 0;
  let expired = 0;
  const { window, navigation, portal } = fixture(async () => {
    if (!status) throw new Error('offline');
    return { status };
  });
  const stop = portal.watchSignedOut('/api/v1/session', () => expired++);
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
