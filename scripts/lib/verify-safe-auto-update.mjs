import assert from 'node:assert/strict';

// Two real release builds share one origin, one worker registration and one Edge profile.
export async function verifySafeAutoUpdate({
  context, origin, publish, loaded, state, version, workerVersion, refreshCheck, observe, record,
}) {
  const foreground = async page => {
    await page.bringToFront();
    await refreshCheck(page);
  };
  // Observe for longer than the previous 500 ms auto-apply debounce. The
  // waiting worker is ready but navigation still requires a user action.
  const remainPinned = async (page, label) => {
    await page.waitForFunction(() => !!navigator.serviceWorker);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1100)));
    assert.equal((await state(page)).version, version('A'), label);
  };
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
  await main.locator('[data-notification-count]').waitFor();
  await remainPinned(main, 'dirty peer');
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
  await remainPinned(main, 'legacy peer');
  await legacy.getByText('Older client fixture').waitFor();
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
  await remainPinned(main, 'online after all clients safe');
  await foreground(quick);
  const menu = quick.locator('[data-quick-install-menu] summary');
  await quick.locator('[data-quick-update-badge]').waitFor();
  await menu.click();
  await quick.locator('[data-quick-update-later]').click();
  await remainPinned(quick, 'deferred safe quick');
  await quick.locator('[data-quick-update-badge]').waitFor();
  assert.equal(await title.inputValue(), '');
  assert.equal(mainNavs(), 0);
  assert.equal(quickNavs(), 0);
  record('DEV152-online-safe-no-navigation', { clicks: 0, mainNavs: mainNavs(), quickNavs: quickNavs(),
    main: await state(main), quick: await state(quick) });
  await menu.click();
  await quick.locator('[data-quick-update-reload]').click();
  await loaded(quick, 'B');
  assert.equal(quickNavs(), 1);
  assert.equal(mainNavs(), 0);
  await foreground(main);
  await remainPinned(main, 'another tab already updated');
  const bell = main.locator('[data-notification-bell]');
  const panel = main.locator('[data-notification-panel]');
  await bell.click();
  await panel.getByRole('button', { name: '先繼續工作' }).click();
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await main.locator('[data-notification-count]').textContent(), '1');
  await bell.click();
  await panel.getByRole('button', { name: '立即更新' }).click();
  await loaded(main, 'B');
  await bell.waitFor();
  assert.equal(await main.locator('[data-notification-count]').count(), 0);
  assert.equal(mainNavs(), 1);
  assert.equal(quickNavs(), 1);
  record('DEV152-online-explicit', { clicks: 2, mainNavs: mainNavs(), quickNavs: quickNavs(),
    main: await state(main), quick: await state(quick) });
}
