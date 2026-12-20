// Build an isolated local-test bundle. Disable automatic QA reseeding only
// when an empty account fixture is selected, leaving app creation code intact.
async function buildFixture() {
  const { build } = await import('vite');
  await build({
    mode: 'test',
    logLevel: 'error',
    plugins: [
      {
        name: 'dev149-local-fixture',
        transform(code, id) {
          if (!id.endsWith('/src/App.tsx')) return;
          return (
            code.replace(
              'seedLocalTestEnvironment();',
              'if (!window.emptyFixture) seedLocalTestEnvironment();',
            ) + '\nwindow.testBoards=useBoardStore;'
          );
        },
      },
    ],
    build: { outDir: dir + '/test-dist', minify: false, emptyOutDir: false },
  });
}
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'output/dev149';
fs.mkdirSync(dir, { recursive: true });
async function run(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(4500);
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== 'http://127.0.0.1:4163') return r.abort();
    const path = dir + '/test-dist' + (url.pathname === '/' ? '/index.html' : url.pathname);
    return fs.existsSync(path) ? r.fulfill({ path }) : r.fulfill({ status: 404 });
  });
  page.on('pageerror', (e) => console.error(e.message));
  const shot = async (name) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: dir + '/' + (mobile ? 'mobile' : 'desktop') + '-' + name + '.png' });
  };
  await page.addInitScript(() => {
    const uid = 'local-test-user';
    localStorage.setItem('projed-local-test.selected-account', uid);
    localStorage.setItem(
      'projed-local-test.session',
      JSON.stringify({
        uid,
        email: 'test@projed.local',
        displayName: '本機測試',
        createdAt: 1704067200000,
      }),
    );
    localStorage.setItem('projed-last-view', 'board');
    for (const k of ['v1', 'v2:account:' + uid])
      localStorage.setItem('projed-task-workbench-panel:' + k, JSON.stringify({ open: false }));
  });
  await page.goto('http://127.0.0.1:4163/?qcReset=1&qcSize=24', {
    timeout: 25000,
    waitUntil: 'domcontentloaded',
  });
  const loc = (s) => page.locator(s).first();
  const card = '[data-mobile-drop-target][data-task-drag-surface-kind="kanban-card"]';
  await page.waitForTimeout(1100);
  const collapse = loc('[data-task-workbench-collapse-toggle]');

  const hit = (el) => (mobile ? el.tap() : el.click());
  const c = await page.context().newCDPSession(page);
  const touch = (type, x, y) =>
    c.send('Input.dispatchTouchEvent', {
      type: 'touch' + type,
      touchPoints: x == null ? [] : [{ x, y, id: 1 }],
    });
  const rail = loc('[data-mobile-task-action-rail]');
  const menu = loc('[data-global-context-menu]');
  async function press(el, name, task = true) {
    await el.scrollIntoViewIfNeeded();
    if (mobile) {
      const { x, y, width, height } = await el.boundingBox();
      await touch('Start', x + Math.min(width / 2, 99), y + Math.min(height / 2, 21));
      await page.waitForTimeout(640);
      assert.equal(await rail.count(), 0);
      assert.ok(await menu.isVisible(), name + ' menu must appear before release');
      if (task) await shot(name + '-held');
      await touch('End');
    } else await el.click({ button: 'right' });
    await menu.waitFor();
    await shot(name + '-menu');
    if (mobile) {
      const b = await menu.boundingBox();
      assert.ok(Math.abs(b.y + b.height - page.viewportSize().height) < 3);
    }
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    console.log('PASS', mobile, name);
  }
  if (await collapse.isVisible()) {
    await press(loc('[data-task-workbench-task-card]'), 'workbench', false);
    await hit(collapse);
  }
  await shot('initial');
  await press(loc(card), 'board');
  if (mobile) {
    await press(loc('[data-task-drag-surface-kind="checklist-row"] [data-task-title-slot]'), 'child');
    const pos = await loc(card).boundingBox();
    await touch('Start', pos.x + 65, pos.y + 10);
    await menu.waitFor();
    await touch('Cancel');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await menu.isVisible(), false);
  }
  await hit(loc('[data-mode-switcher-trigger]'));
  await hit(loc('[data-mode-switcher-value="goal"]'));
  const row = loc('[data-goal-task-row][data-task-id="qc-card-1"] .task-title-text');
  await press(row, 'list');
  if (mobile) {
    const nodeState = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('projed-local-test.nodes')));
    const drag = async (target) => {
      const source = loc('[data-goal-task-row][data-task-id="qc-card-1"] .task-title-text');
      const { x, y } = await source.boundingBox();
      await touch('Start', x + 15, y + 6);
      await menu.waitFor();
      const dest = await target.boundingBox();
      await touch('Move', dest.x + 16, dest.y + dest.height - 4);
      await page.waitForTimeout(160);
      await touch('End');
      await page.waitForTimeout(450);
      assert.equal(await menu.isVisible(), false);
      assert.equal(
        await page.evaluate(() => window.__projedMobileTaskActionDebug.at(-1).status),
        'committed',
      );
    };
    let before = await nodeState();
    const archivePos = await row.boundingBox();
    await touch('Start',archivePos.x+15,archivePos.y+6);
    await menu.waitFor();
    await touch('End');
    await menu.getByText('封存任務',{exact:true}).tap();
    await hit(loc('[data-global-dialog-decision-index="0"]'));
    assert.deepEqual((await nodeState())['qc-card-1'],before['qc-card-1']);
    const pos = await row.boundingBox();
    await touch('Start',pos.x+15,pos.y+6);
    await menu.waitFor();
    await touch('End');
    await menu.getByText('標示完成',{exact:true}).tap();
    await menu.waitFor({state:'hidden'});
    await page.waitForTimeout(400);
    let after = await nodeState();
    assert.notEqual(after['qc-card-1'].status, before['qc-card-1'].status);
    await drag(loc('[data-goal-task-row][data-task-id="qc-card-4"]'));
    let moved = await nodeState();
    assert.ok(moved['qc-card-1'].order > moved['qc-card-4'].order);
    console.log('PASS full menu completion and reorder');
    await touch('Start', 106, 330);
    await touch('Move', 106, 200);
    await page.waitForTimeout(590);
    await touch('End');
    assert.equal((await menu.isVisible()) || (await rail.isVisible()), false);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    await press(loc('[data-goal-task-id] .task-title-text'), 'landscape');
    await page.setViewportSize({ width: 820, height: 1080 });
    await page.waitForTimeout(300);
    await press(loc('[data-goal-task-id] .task-title-text'), 'tablet');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
  }

  await hit(loc('[data-board-switcher]'));
  await page.waitForTimeout(400);
  await shot('drawer');
  await press(loc('[data-sidebar-board-row]'), 'drawer', false);
  await page.evaluate(() => window.testBoards.getState().setSidebarOpen(true, true));
  await page.waitForTimeout(300);
  await press(loc('.workspace-heading'), 'workspace', false);
  await page.evaluate(() => {
    window.emptyFixture = true;
    localStorage.setItem('projed-local-test.workspaces', '[]');
    window.testBoards.setState({
      workspaces: [],
      activeBoardId: null,
      activeWorkspaceId: null,
      currentView: 'home',
      isSidebarOpen: false,
    });
  });
  const add = page.getByRole('button', { name: '新增看板', exact: true });
  await add.waitFor();
  await page.mouse.click(24, 135);
  await shot('empty');
  await hit(add);
  await hit(loc('[data-global-dialog-decision-index="0"]'));
  assert.equal(await page.evaluate(() => window.testBoards.getState().workspaces.length), 0);
  await hit(add);
  await loc('.global-dialog-content input').fill('產品開發');
  await hit(loc('[data-global-dialog-decision-index="1"]'));
  await page.waitForFunction(() => window.testBoards.getState().activeBoardId);
  assert.deepEqual(
    await page.evaluate(() =>
      window.testBoards.getState().workspaces.map((w) => [w.title, ...w.boards.map((b) => b.title)]),
    ),
    [['我的工作區', '產品開發']],
  );
  await shot('created');
  console.log('PASS empty', mobile);

  await page.evaluate(() => {
    const store = window.testBoards;
    const original = store.getState().workspaces[0];
    store.setState({
      workspaces: [{ ...original, id: 'read-only', ownerId: 'other', boards: [] }],
      activeWorkspaceId: null,
      activeBoardId: null,
      currentView: 'home',
    });
  });
  await page.getByText('請聯絡工作區管理員取得建立看板權限').waitFor();
  assert.equal(await add.count(), 0);
  await page.evaluate(() => {
    window.testBoards.setState({
      workspaces: ['研發', '製造'].map((title, i) => ({
        title,
        id: 'ws' + i,
        ownerId: 'local-test-user',
        boards: [],
      })),
    });
  });
  await hit(add);
  assert.equal(await loc('[aria-label="選擇看板歸屬"]').locator('option').count(), 3);
  await shot('choose');
  console.log('PASS permissions and choices', mobile);
  if (mobile) {
    await page.reload();
    await loc(card).waitFor();
    if (await collapse.isVisible()) await hit(collapse);
    await page.waitForTimeout(300);
    await hit(loc(card));
    await loc('[data-task-details-modal]').waitFor();
    await press(loc('[data-task-details-modal] [data-task-drag-surface-kind="checklist-row"] [data-task-title-slot]'), 'detail');
  }
  await page.close();
}
(async () => {
  if (process.argv.includes('--build')) await buildFixture();
  const b = await chromium.launch({ headless: true, executablePath: process.env.PW_EXE });
  try {
    for (const m of [true, false]) await run(b, m);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
