import assert from 'node:assert/strict';

// Two real release builds share one origin, one worker registration and one Edge profile.
export async function verifySafeAutoUpdate({
  context, origin, publish, loaded, state, version, workerVersion, refreshCheck, observe, record,
}) {
  const foreground = async page => {
    await page.bringToFront();
    await refreshCheck(page);
  };
  await context.addInitScript(() => {
    window.__autoUpdateProbes = [];
    const send = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function(message, ...rest) {
      if (message?.type === 'PROJED_PWA_SAFE_UPDATE_V1' && typeof message.ok === 'boolean') {
        window.__autoUpdateProbes.push({ phase: message.phase + '-ack', ok: message.ok, target: message.targetVersion });
      }
      return send.call(this, message, ...rest);
    };
    navigator.serviceWorker?.addEventListener('message', event => {
      const message = event.data;
      if (message?.type === 'PROJED_PWA_SAFE_UPDATE_V1') {
        window.__autoUpdateProbes.push({ phase: message.phase, target: message.targetVersion });
      }
    });
  });
  const waitForProbe = (page, target) => page.waitForFunction(expected =>
    window.__autoUpdateProbes.some(probe => probe.phase === 'prepare' && probe.target === expected),
  version(target), { timeout: 30000 });
  publish('A');
  const main = context.pages()[0];
  await main.goto(origin);
  await loaded(main, 'A');
  const trigger = main.locator('[data-app-more-menu] > summary');
  const login = main.getByRole('button', { name: '使用固定測試環境' });
  await trigger.or(login).waitFor();
  if (!await trigger.isVisible()) await login.click();
  await trigger.waitFor();
  await workerVersion(main, 'A');
  // All test cases exercise the live installed client, including the previously
  // uncontrolled first document. Establish a controller for later manual checks.
  await main.reload();
  await loaded(main, 'A');
  const quick = await context.newPage();
  await quick.goto(origin + '/quick-task/');
  await loaded(quick, 'A');
  const title = quick.locator('#quick-task-title');
  await title.fill('保留離線草稿');
  const mainNavs = observe(main, 'auto-main'), quickNavs = observe(quick, 'auto-quick');
  publish('B');
  await foreground(main);
  await workerVersion(main, 'B', 'waiting');
  await waitForProbe(quick, 'B');
  assert.equal(await title.inputValue(), '保留離線草稿');
  assert.equal(mainNavs(), 0);
  assert.equal(quickNavs(), 0);
  record('AUTO-dirty-peer', { main: await state(main), quick: await state(quick) });

  // An older tab on this origin does not implement the coordination protocol.
  const legacy = await context.newPage();
  await legacy.goto(origin + '/__old.html');
  await legacy.getByText('Older client fixture').waitFor();
  await title.fill('');
  await foreground(main);
  await waitForProbe(legacy, 'B');
  assert.equal(mainNavs(), 0);
  assert.equal(quickNavs(), 0);
  record('AUTO-unresponsive-peer', { mainNavs: mainNavs(), quickNavs: quickNavs() });

  await context.setOffline(true);
  await legacy.close();
  await main.bringToFront();
  await main.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await main.evaluate(() => navigator.onLine), false);
  assert.equal((await state(main)).version, version('A'));
  assert.equal((await state(quick)).version, version('A'));
  await context.setOffline(false);
  await foreground(main);
  const diagnostics = async page => page.evaluate(() => ({
    online: navigator.onLine, visibility: document.visibilityState,
    version: document.querySelector('meta[name="projed-shell-version"]')?.content,
    probes: window.__autoUpdateProbes.slice(-24),
  }));
  try { await loaded(main, 'B'); }
  catch (error) {
    console.error('Automatic update state', JSON.stringify({ main: await diagnostics(main), quick: await diagnostics(quick) }));
    throw error;
  }
  await trigger.waitFor();
  await foreground(quick);
  try { await loaded(quick, 'B'); }
  catch (error) {
    console.error('Quick automatic update state', JSON.stringify({ main: await diagnostics(main), quick: await diagnostics(quick) }));
    throw error;
  }
  await title.waitFor();
  assert.equal(await title.inputValue(), '');
  assert.equal(mainNavs(), 1);
  assert.equal(quickNavs(), 1);
  record('AUTO-online-safe', { clicks: 0, mainNavs: mainNavs(), quickNavs: quickNavs(),
    main: await state(main), quick: await state(quick) });
}
