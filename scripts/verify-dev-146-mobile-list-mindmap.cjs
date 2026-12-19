const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const cliPlaywright = (process.env.PATH || '')
  .split(path.delimiter)
  .filter((dir) => path.basename(dir) === '.bin')
  .map((dir) => path.resolve(dir, '..', 'playwright'))
  .find((dir) => fs.existsSync(path.join(dir, 'package.json')));
const { chromium } = require(process.env.PROJED_PLAYWRIGHT_MODULE || cliPlaywright || 'playwright');
const out = 'output/dev146/' + require('node:crypto').randomUUID();
let url;
async function scenario(browser, width, viewer = false, empty = false, startView = 'board', quick = false) {
  const mobile = width < 1000;
  const context = await browser.newContext({
    viewport: { width, height: 780 },
    hasTouch: mobile,
    isMobile: mobile,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('ERR', e.message);
  });
  await page.route('**/*', (route) =>
    route.request().url().startsWith(url) ? route.continue() : route.abort(),
  );
  const tag = [width, viewer ? 'viewer' : 'owner', startView, quick ? 'quick' : 'normal'].join('-');
  const shot = (name) => page.screenshot({ path: out + '/' + tag + '-' + name + '.png' });
  const el = (q) => page.locator(q).first();
  const tap = (q) => (mobile ? el(q).tap() : el(q).click());
  const mode = async (value) => {
    await tap('[data-mode-switcher-trigger]');
    await el('[data-mode-switcher-menu]').waitFor();
    const options = await page
      .locator('[data-mode-switcher-value]')
      .evaluateAll((es) => es.map((e) => e.dataset.modeSwitcherValue));
    assert.deepEqual(
      options,
      mobile ? ['board', 'mindmap', 'goal'] : ['board', 'mindmap', 'gantt', 'calendar', 'goal'],
    );
    await tap('[data-mode-switcher-value="' + value + '"]');
  };
  const cdp = await context.newCDPSession(page);
  const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const gesture = async (from, to, cancel = false) => {
    await touch('touchStart', from);
    for (let k = 1; k <= 10; k++) {
      await touch(
        'touchMove',
        from.map((point, i) => point.map((v, j) => v + ((to[i][j] - v) * k) / 10)),
      );
      await page.waitForTimeout(24);
    }
    // Hold the endpoint briefly so a momentum scroll cannot consume the next tap.
    if (from.length === 1 && !cancel) await page.waitForTimeout(240);
    await touch(cancel ? 'touchCancel' : 'touchEnd', []);
    // Avoid carrying a native scroll fling into the next independent tap.
    await page.waitForTimeout(from.length === 1 ? 1150 : 450);
  };
  const grid = el('[data-goal-view]');
  const surface = el('[data-mindmap-viewport]');
  const offsets = (l) =>
    l.evaluate((e) => [
      e.scrollLeft,
      e.scrollTop,
      e.clientWidth,
      e.scrollWidth,
      e.clientHeight,
      e.scrollHeight,
    ]);
  try {
    await page.addInitScript(
      ({ viewer, empty, startView }) => {
        if (localStorage.getItem('projed-local-test.session')) return;
        const id = viewer ? 'viewer' : 'owner';
        const account = { id, uid: id, email: id + '@projed.local', displayName: id };
        const ws = {
          id: 'ws146',
          ownerId: 'owner',
          title: '手機驗證',
          members: [id],
          order: 1,
          createdAt: 1704067200000,
          boards: [
            {
              id: 'b146',
              title: '開發驗證看板與長名稱',
              order: 1,
              dependencies: [],
              createdAt: 1704067200000,
            },
          ],
        };
        const nodes = {};
        function task(key, title, parentId, description = '', status = 'todo') {
          nodes[key] = {
            id: key,
            workspaceId: ws.id,
            boardId: 'b146',
            parentId,
            title,
            status,
            nodeType: 'task',
            order: Object.keys(nodes).length,
            description: empty ? '' : description,
            assigneeId: id,
            assigneeIds: [id],
            collaboratorIds: [],
            isArchived: false,
          };
        }
        task('A', '產品設計', null, '降低整機重量');
        task('A1', '調整外殼', 'A');
        task('A2', '電池選型', 'A', '延長續航', 'completed');
        task('B', '試產', null);
        task('C', '驗證長文', null, '第一段\n' + '降低使用負擔與提升操作便利性。\n'.repeat(15) + '末段');
        for (let i = 0; i < 30; i++) task('T' + i, '試產測試 ' + i, 'B', '', i === 0 ? 'completed' : 'todo');
        const meeting = (boardId) => ({
          id: boardId + '-note',
          type: 'meeting',
          workspaceId: ws.id,
          boardId,
          title: '會議',
          status: 'published',
          visibility: 'project',
          occurredAt: 1704067200000,
          content: '## 任務討論\n- 09:00 @[產品設計](task:A)：' + boardId,
          taskLinks: [{ nodeId: 'A', role: 'decision' }],
          metadata: {
            meetingTaskQuickNotes: {
              schemaVersion: 1,
              entries: [
                {
                  id: 'entry',
                  taskId: 'A',
                  text: boardId,
                  occurredAt: 1704067200000,
                  anchor: { lineIndex: 1, sourceToken: '09:00|A' },
                },
              ],
            },
          },
        });
        const data = {
          session: account,
          workspaces: [ws],
          nodes,
          dependencies: [],
          tags: [],
          activityEvents: [],
          knowledgeRecords: viewer ? [meeting('other-board')] : [meeting('other-board'), meeting('b146')],
          boardMembers: {
            'ws146:b146': [{ userId: id, role: viewer ? 'viewer' : 'owner', profile: account }],
          },
          'seeded.v1': true,
          'seeded.size': 12,
        };
        for (const [key, value] of Object.entries(data))
          localStorage.setItem('projed-local-test.' + key, JSON.stringify(value));
        localStorage.setItem('projed-local-test.selected-account', id);
        localStorage.setItem('projed-last-ws', ws.id);
        localStorage.setItem('projed-last-board', 'b146');
        localStorage.setItem('projed-last-view', startView);
      },
      { viewer, empty, startView },
    );
    await page.goto(quick ? url + '?quick_workbench=1' : url, { waitUntil: 'networkidle', timeout: 45000 });
    const fixed = page.getByRole('button', { name: /使用固定測試環境/ });
    if (await fixed.isVisible()) await fixed.click();
    if (startView !== 'board') {
      const restored = startView === 'mindmap' ? surface : grid;
      const panel = el('[data-task-workbench-panel]');
      const toggle = '[data-mobile-task-workbench-nav-entry]';
      await restored.waitFor({ timeout: 30000 });
      let expectedWidth;
      if (quick) {
        await panel.waitFor();
        const panelWidth = async () => Math.round((await panel.boundingBox()).width);
        const initial = await panelWidth();
        expectedWidth = initial - 32;
        const header = await el('[data-task-workbench-filter-control-area]').boundingBox();
        const y = header.y + header.height / 2;
        const x = header.x + header.width - 80;
        await gesture([[x, y]], [[x - 96, y + 4]]);
        assert.equal(await panelWidth(), initial - 96, 'header follows touch past the filter button');
        await shot('workbench-resized');
        const edge = await el('[data-task-workbench-resize-handle]').boundingBox();
        const right = edge.x + edge.width / 2;
        await gesture([[right, 190]], [[right + 64, 190]], true);
        assert.equal(await panelWidth(), initial - 96, 'cancel discards the preview');
        await gesture([[right, 190]], [[right + 64, 190]]);
        assert.equal(await panelWidth(), initial - 32, 'edge follows the complete swipe');
        const lane = el('[data-task-workbench-placed-board-lane]');
        const laneBox = await lane.boundingBox();
        const laneX = laneBox.x + laneBox.width - 6;
        const laneY = laneBox.y + laneBox.height - 30;
        await gesture([[laneX, laneY]], [[laneX, laneY - 120]]);
        assert.ok((await offsets(lane))[1] > 0, 'vertical edge swipe scrolls tasks');
        assert.equal(await panelWidth(), expectedWidth, 'vertical scroll keeps panel width');
        await tap('[data-task-workbench-filter-toggle]');
        await el('[data-task-workbench-filter-popover]').waitFor();
        await tap('[data-task-workbench-filter-toggle]');
        await tap('[data-task-workbench-collapse-toggle]');
      }
      await panel.waitFor({ state: 'hidden' });
      const available = (await offsets(restored))[2];
      assert.ok(available > width - 50, 'restored view width ' + available);
      await shot('restore');
      await tap(toggle);
      await panel.waitFor();
      if (quick) {
        assert.equal((await panel.boundingBox()).width, expectedWidth, 'reopening restores the chosen width');
      }
      await tap(toggle);
      await panel.waitFor({ state: 'hidden' });
      assert.equal((await offsets(restored))[2], available);
      assert.deepEqual(errors, []);
      console.log(tag, 'PASS', available);
      return;
    }
    await el('[data-mobile-pan-surface="board"]').waitFor({ timeout: 30000 });
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('projed-local-test.nodes')));
    const original = await stored();
    const boardTitle = () => el('[data-topbar-board-title]').innerText();
    assert.equal(await boardTitle(), '開發驗證看板與長名稱');
    await shot('board');
    await mode('goal');
    await el('[data-goal-task-table]').waitFor();
    await page.waitForTimeout(350);
    await shot('goal');
    const first = '[data-goal-task-row-id="A"]';
    const purpose = '[data-goal-owner="A"][data-goal-description-owner]';
    const long = '[data-goal-owner="C"] [data-goal-content-scroll]';
    const filter = '[data-topbar-board-controls] [data-task-filter-active]';
    const before = await offsets(grid);
    assert.ok(!(await grid.innerText()).includes('other-board'), 'foreign board meeting');
    if (viewer) {
      assert.equal(await page.locator('[data-goal-meeting-owner]').count(), 0);
      assert.equal(
        await page.locator('[data-goal-planning-control] :is(input,select):enabled:not([readonly])').count(),
        0,
      );
    } else {
      assert.match(await el('[data-goal-meeting-owner]').innerText(), /b146/);
    }
    assert.ok(before[2] > width - 50 || !mobile, 'usable viewport');
    assert.equal(await el('[data-goal-planning-control="status"] select').isDisabled(), viewer);
    assert.equal(
      await el('[data-goal-task-table]').getAttribute('data-goal-description-column-state'),
      'expanded',
    );
    if (!mobile) {
      assert.ok(Math.abs((await el('#goal-column-task').boundingBox()).width - 252) < 1, 'default task width');
      for (const column of ['owner', 'status', 'start-date', 'end-date', 'duration']) {
        const label = el('[data-goal-column-label="' + column + '"]');
        assert.ok(await label.evaluate(node => node.clientWidth > 1 && node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight), column + ' label fits');
      }
    }
    const firstX = async () => (await el(first + ' th').boundingBox()).x;
    const checkGuides = async () => {
      const gaps = await page.locator('[data-goal-task-cell]').evaluateAll(cells => cells.map(cell => {
        const title = cell.querySelector('[data-task-title-slot]').getBoundingClientRect();
        const edges = [...cell.querySelectorAll('[data-goal-hierarchy-guide-kind], [data-goal-collapse-toggle]')]
          .map(node => node.getBoundingClientRect()).filter(r => r.width).map(r => r.right);
        return title.left - Math.max(cell.getBoundingClientRect().left, ...edges);
      }));
      assert.ok(gaps.length > 1 && Math.min(...gaps) >= 3, 'title clearance ' + Math.min(...gaps));
    };
    await checkGuides();
    // Exercise disclosure both on first use and after panning back to the tree.
    if (width === 360) {
      await tap('[data-goal-collapse-toggle="A"]');
      await el('[data-goal-task-row-id="A1"]').waitFor({ state: 'hidden' });
      await tap('[data-goal-collapse-toggle="A"]');
      await el('[data-goal-task-row-id="A1"]').waitFor();
    }
    const left = await firstX();
    assert.ok(before[3] > before[2], 'fixture overflows horizontally');
    if (width < 472) {
      await gesture([[270, 305]], [[50, 305]]);
      assert.ok((await offsets(grid))[0] > 120, 'content scrolls');
      assert.ok(Math.abs((await firstX()) - left) < 1, 'pinned mobile name');
      assert.ok(Math.abs((await el('thead th').boundingBox()).x - left) < 1, 'pinned mobile header');
    } else {
      await grid.evaluate((e) => (e.scrollLeft = 300));
      assert.ok(Math.abs((await firstX()) - left) < 1, 'pinned name');
    }
    await shot('pan');
    await checkGuides();
    if (!empty) {
      assert.equal(await el(purpose).getAttribute('rowspan'), '2');
      assert.match(await el('[data-goal-owner="A2"]').innerText(), /延長續航/);
      const blank = page.locator('[data-goal-task-row-id="B"] [data-goal-column="description"]');
      assert.equal(await blank.count(), 1);
      assert.equal((await blank.innerText()).trim(), '');
      assert.equal(await blank.evaluate(cell => cell.rowSpan), 1);
      assert.equal(await blank.getAttribute('data-goal-description-owner'), viewer ? null : 'true');
      assert.equal(await blank.getAttribute('data-goal-owner'), viewer ? null : 'B');
    }
    if (width === 360) {
      const head = el('thead [data-goal-column-toggle="description"]');
      const headY = (await head.boundingBox()).y;
      await grid.evaluate((e) => (e.scrollLeft = 0));
      const rect = await el(purpose).boundingBox();
      assert.ok(rect.x >= left + (await el(first + ' th').boundingBox()).width - 1 && rect.x + rect.width <= left + before[2] + 1);
      await grid.evaluate((e) => (e.scrollLeft = e.scrollWidth));
      const last = await el('thead th:last-child').boundingBox();
      assert.ok(Math.abs((await firstX()) - left) < 1, 'pinned at far end');
      assert.ok(last.x + last.width <= width && last.x > 0);
      await gesture([[240, 600]], [[240, 220]]);
      assert.ok((await offsets(grid))[1] > 180);
      assert.ok(Math.abs((await head.boundingBox()).y - headY) < 2);
      await grid.evaluate((e) => e.scrollTo(0, 0));
      // Let the touch fling finish before tapping the hierarchy control.
      await page.waitForTimeout(1450);
      await tap('[data-goal-collapse-toggle="A"]');
      await el('[data-goal-task-row-id="A1"]').waitFor({ state: 'hidden' });
      assert.equal(await el(purpose).evaluate((e) => e.rowSpan), 1);
      await tap('[data-goal-collapse-toggle="A"]');
      await el('[data-goal-task-row-id="A1"]').waitFor();
      assert.equal(await el(purpose).evaluate((e) => e.rowSpan), 2);
      await grid.evaluate((e) => (e.scrollLeft = 0));
      await tap('[data-goal-column-toggle="description"]');
      assert.equal(
        await el('[data-goal-task-table]').getAttribute('data-goal-description-column-state'),
        'collapsed',
      );
      await page.setViewportSize({ width: 780, height: 360 });
      await page.waitForTimeout(300);
      assert.equal(
        await el('[data-goal-task-table]').getAttribute('data-goal-description-column-state'),
        'collapsed',
      );
      await tap('[data-goal-column-toggle="description"]');
      await grid.evaluate((e) => (e.scrollLeft = 160));
      assert.ok(Math.abs((await firstX()) - left) < 2);
      await shot('landscape');
      await page.setViewportSize({ width, height: 780 });
      await page.waitForTimeout(300);
      await grid.evaluate((e) => e.scrollTo(0, e.scrollHeight));
      const longBox = await el(long).boundingBox();
      await gesture([[longBox.x + 150, longBox.y + 70]], [[longBox.x + 60, longBox.y + 70]]);
      assert.ok((await offsets(grid))[0] > 40, 'horizontal swipe on purpose');
      await grid.evaluate((e) => (e.scrollLeft = 0));
      await page.waitForTimeout(700);
      await tap(long + ' [data-purpose-toggle]');
      await el(long + '[data-goal-content-expanded="false"]').waitFor();
      const info = await offsets(el(long));
      assert.ok(info[5] > info[4]);
      const box = await el(long).boundingBox();
      await gesture([[box.x + 55, box.y + box.height - 5]], [[box.x + 55, box.y - 250]]);
      assert.ok((await offsets(el(long)))[1] > 0, 'long purpose inner scroll');
      await el(long).evaluate((e) => (e.scrollTop = e.scrollHeight));
      const atEnd = await offsets(el(long));
      assert.ok(atEnd[1] + atEnd[4] >= atEnd[5] - 1);
      await shot('long');
      await tap(long + ' [data-purpose-toggle]');
      await el(long + '[data-goal-content-expanded="true"]').waitFor();
      await grid.evaluate((e) => e.scrollTo(0, 0));
      await tap(filter);
      await tap('[data-task-filter-group="status"] button:has-text("完成")');
      await tap(filter);
      await el('[data-goal-task-row-id="A2"]').waitFor({ state: 'hidden' });
      assert.equal(await el(filter).getAttribute('data-task-filter-active'), 'true');
      assert.equal(await el(purpose).evaluate((e) => e.rowSpan), 2);
    }
    await mode('mindmap');
    await el('[data-mindmap-node]').waitFor();
    await page.waitForTimeout(550);
    await shot('map');
    const fit = '[data-mindmap-zoom-fit]';
    assert.ok((await el(fit).boundingBox()).x < width - 24);
    assert.equal(await el('[data-mindmap-note-relationship-tool]').isDisabled(), viewer);
    if (width === 360) {
      assert.equal(await el(filter).getAttribute('data-task-filter-active'), 'true');
      assert.equal(await page.locator('[data-mindmap-node="A2"]').count(), 0);
      const center = async () => {
        const r = await el('[data-mindmap-center]').boundingBox();
        return [r.x + r.width / 2, r.y + r.height / 2];
      };
      const initial = await center();
      await gesture(
        [
          [70, 360],
          [200, 360],
        ],
        [
          [20, 360],
          [270, 360],
        ],
      );
      await shot('zoom');
      const zoomed = await center();
      assert.ok(
        Math.abs(zoomed[0] - 145 - ((initial[0] - 135) * 250) / 130) < 3 &&
          Math.abs(zoomed[1] - 360 - ((initial[1] - 360) * 250) / 130) < 3,
        'pinch anchor ' + JSON.stringify({ initial, zoomed }),
      );
      assert.equal(await el('[data-mindmap-zoom-label]').innerText(), '192%');
      const start = await offsets(surface);
      await gesture([[200, 180]], [[110, 100]]);
      assert.ok((await offsets(surface))[0] > start[0] + 40);
      await gesture(
        [
          [70, 360],
          [200, 360],
        ],
        [
          [30, 360],
          [240, 360],
        ],
        true,
      );
      await tap('[data-mindmap-zoom-reset]');
      await page.waitForTimeout(350);
      const node = '[data-mindmap-node="A"]';
      await el(node).evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' }));
      const box = await el(node).boundingBox();
      const x = box.x + 20,
        y = box.y + 14;
      const startNode = await offsets(surface);
      await gesture([[x, y]], [[x - 65, y - 40]]);
      assert.ok((await offsets(surface))[0] > startNode[0] + 20, 'pan over node');
      await tap(node);
      assert.equal(await el(node).getAttribute('aria-selected'), 'true');
      await tap('[data-mindmap-toggle-parent-id="A"]');
      await el('[data-mindmap-node="A1"]').waitFor({ state: 'hidden' });
      await tap('[data-mindmap-toggle-parent-id="A"]');
      await el('[data-mindmap-node="A1"]').waitFor();
      await tap(fit);
      await page.waitForTimeout(400);
      await shot('fit');
      assert.ok(parseInt(await el('[data-mindmap-zoom-label]').innerText()) < 100);
      const gap = await el('[data-mindmap-connector-path][data-to-node-id="A1"]').evaluate((path) => {
        const rect = document.querySelector('[data-mindmap-node="A1"]').getBoundingClientRect();
        const tip = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
        return Math.hypot(
          Math.min(Math.abs(tip.x - rect.x), Math.abs(tip.x - rect.right)),
          tip.y - rect.y - rect.height / 2,
        );
      });
      assert.ok(gap < 3, 'connector gap ' + gap);
      await tap(filter);
      await tap('[data-task-filter-group="status"] button:has-text("全部")');
      await tap(filter);
      await el('[data-mindmap-node="A2"]').waitFor();
    }
    await mode('board');
    await el('[data-mobile-pan-surface="board"]').waitFor();
    assert.equal(await boardTitle(), '開發驗證看板與長名稱');
    assert.deepEqual(await stored(), original);
    assert.deepEqual(errors, []);
    console.log(tag, 'PASS', before);
    fs.writeFileSync(
      out + '/' + tag + '.json',
      JSON.stringify({ tag, width, viewer, empty, before, errors }, null, 2),
    );
  } catch (e) {
    await shot('fail');
    console.log((await page.locator('body').innerText()).slice(0, 280));
    throw e;
  } finally {
    await context.close();
  }
}
(async () => {
  fs.mkdirSync(out, { recursive: true });
  process.env.VITE_DATA_BACKEND = 'local-test';
  const { createServer, preview } = await import('vite');
  const options = { mode: 'test', configLoader: 'runner', cacheDir: 'output/dev146/vite' };
  const network = { host: '127.0.0.1', port: 15146, open: false };
  const built = process.argv[2];
  const server = built
    ? await preview({ ...options, build: { outDir: built }, preview: network })
    : await createServer({ ...options, server: { ...network, watch: null } });
  try {
    if (!built) await server.listen();
    url = server.resolvedUrls.local[0];
    console.log(process.pid, url, out);
    const b = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE_PATH });
    try {
      const cases = [
        [390, false, false, 'list'],
        [390, false, false, 'mindmap'],
        [390, false, false, 'goal', true],
        [360],
        [390, true],
        [820, false, true],
        [1440],
      ];
      for (const args of cases) {
        try {
          await scenario(b, ...args);
        } catch (error) {
          console.error(error);
          process.exitCode = 1;
        }
      }
    } finally {
      await b.close();
    }
  } finally {
    await server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
