const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'output/mobile-refresh';
const http = require('node:http');
const path = require('node:path');

(async () => {
  if (process.argv.includes('--build')) {
    process.env.VITE_DATA_BACKEND = 'http';
    process.env.PROJED_RELEASE_ENV_DIR = dir + '/empty-env';
    process.env.PROJED_RELEASE_ID = 'refresh-test';
    const { build } = await import('vite');
    await build({ mode: 'production', logLevel: 'error', build: { outDir: dir + '/dist' } });
  }
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_EXE });
  // Let Chromium install the production worker from a real loopback origin.
  const root = path.resolve(dir, 'dist');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.statSync(file, {throwIfNoEntry:false})?.isFile()) {
      res.writeHead(404).end();
      return;
    }
    const mime = { '.js':'application/javascript', '.css':'text/css', '.html':'text/html',
      '.json':'application/json', '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml' };
    res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  try {
    await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true,
      isMobile: true });
    page.setDefaultTimeout(4000);
    const roles = require('../src/types/index.ts').createDefaultBoardRolePermissionMatrix();
    let tasks = 0, hold, boardMode = false, version = 1;
    let reads = 0, documents = 0, fail = false;
    const profile = { localUserId: 'user1', displayName: '測試', email: 'test@example.invalid',
      entry: 'main', authContextId: 'context1', createdAt: 1, expiresAt: Date.now() + 600000 };
    page.on('request', req => { if (req.isNavigationRequest()) documents++; });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const send = data => route.fulfill({ json: { data } });
      if (url.pathname === '/api/v1/session') return send(profile);
      if (url.pathname === '/api/v1/workspaces') {
        reads++;
        if (fail) return route.fulfill({status: 503, json: {error: {code:'DEPENDENCY_UNAVAILABLE', requestId:'test'}}});
        return send([{ id: 'space1', title: '測試', boards: Array.from({length:boardMode ? 1 : 14}, (_, i) => ({
          id: 'board' + i, title: i ? '看板 ' + i : '版本 ' + reads, dependencies: [],
        })) }]);
      }
      if (url.pathname.endsWith('/preferences/layout')) return send({});
      if (url.pathname.includes('/preferences/task-filters/')) return send(null);
      if (url.pathname.endsWith('/access')) return send({
        workspaceId:'space1', boardId:'board0', capabilities:roles.owner, canConfigureRolePermissions:true, canInviteExternal:true,
      });
      if (url.pathname.endsWith('/role-permissions')) return send(roles);
      if (url.pathname.endsWith('/board0/tasks')) {
        tasks++;
        if (hold) await hold;
        return send([{ id:'task1', title:'任務快照 ' + version, workspaceId:'space1', boardId:'board0',
          order:1, parentId:null, status:'todo' }]);
      }
      if (url.pathname.startsWith('/api/')) return send([]);
      return route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('projed-last-view', location.search.slice(1) || 'home');
      if (location.search) {
        localStorage.setItem('projed-last-ws','space1');
        localStorage.setItem('projed-last-board','board0');
      }
    });
    await page.goto(origin);
    const wait = text => page.getByText(text, {exact:true}).first().waitFor();
    await wait('版本 1');
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated',
      null, { timeout: 15000 });
    const menu = page.locator('[aria-label^="更多選項"]').first();
    const button = name => page.getByRole('button', { name, exact:true });
    const scroll = page.locator('main > .overflow-y-auto').first();
    await scroll.evaluate(el => el.scrollTop = 200);
    await menu.click();
    await page.screenshot({path:dir+'/menu.png'});
    await button('重新整理').click();
    await wait('版本 2');
    assert.equal(await scroll.evaluate(el => el.scrollTop), 200);
    await scroll.evaluate(el => el.scrollTop = 0);
    await wait('已重新整理');
    assert.equal(documents,1);
    await page.getByText('已重新整理',{exact:true}).waitFor({state:'hidden'});
    console.log('menu pass');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(([x,y],id) => ({ x, y, id })),
    });
    async function swipe(dx, dy, x = 90, y = 73, cancel = false) {
      await touch('touchStart', [x, y]);
      for (let n = 1; n <= 5; n++) await touch('touchMove', [x + dx*n/5, y + dy*n/5]);
      await touch(cancel ? 'touchCancel' : 'touchEnd');
    }
    await swipe(100, 110);
    await swipe(0, 40);
    await swipe(0, 120, 90, 73, true);
    await swipe(0, 120, 110, 140);
    await touch('touchStart', [90,73],[150,73]);
    await touch('touchMove', [90,193],[150,193]);
    await touch('touchEnd');
    await scroll.evaluate(el => el.scrollTop = 400);
    await swipe(0, 100, 14, 190);
    await scroll.evaluate(el => el.scrollTop = 0);
    assert.equal(reads,2);
    await touch('touchStart',[90,73]);
    await touch('touchMove',[90,94]);
    await touch('touchMove',[90,190]);
    await wait('放開即可重新整理');
    await page.screenshot({path:dir+'/pull.png'});
    await touch('touchEnd');
    await wait('版本 3');
    assert.equal(documents, 1);
    console.log('gestures pass');
    await page.context().setOffline(true);
    await menu.click();
    await button('重新整理').click();
    await wait('目前離線，連線後再重新整理。');
    assert.equal(reads,3);
    await page.context().setOffline(false);
    fail = true;
    await menu.click();
    await button('重新整理').click();
    await wait('部分資料未能更新，請稍後再試。');
    await wait('版本 3');
    fail = false;
    console.log('offline and 503 pass');
    await page.evaluate(() => document.body.setAttribute('data-task-drag-touch-active','true'));
    await menu.click();
    await button('重新載入應用程式').click();
    await wait('請先儲存或取消目前編輯。');
    assert.equal(documents,1);
    await page.evaluate(() => document.body.removeAttribute('data-task-drag-touch-active'));
    await menu.click();
    await Promise.all([page.waitForEvent('load'), button('重新載入應用程式').click()]);
    await wait('看板總覽');
    assert.equal(documents,2);
    assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
    console.log('guard and reload pass');
    boardMode = true;
    await page.goto(origin + '/?board');
    await page.locator('[data-layout-region="board-canvas"]').waitFor();
    await wait('任務快照 1');
    const before = reads, taskReads = tasks;
    version++;
    let release;
    hold = new Promise(resolve => { release = resolve; });
    await menu.click();
    await button('重新整理').click();
    await menu.click();
    assert(await button('重新整理中…').isDisabled());
    assert(await button('重新載入應用程式').isDisabled());
    await menu.click();
    release();
    await wait('任務快照 2');
    await wait('已重新整理');
    assert.equal(tasks, taskReads + 1);
    assert.equal(reads,before+1);
    assert.equal(documents,3);
    await page.getByText('已重新整理',{exact:true}).waitFor({state:'hidden'});
    await page.locator('[data-task-workbench-collapse-toggle]').click();
    await page.screenshot({path:dir+'/board.png'});
    version++;
    await swipe(0, 120, 120, 360);
    await wait('任務快照 3');
    assert.equal(tasks, taskReads + 2);
    await page.getByText('已重新整理',{exact:true}).waitFor({state:'hidden'});
    await page.evaluate(() => document.body.setAttribute('data-goal-edit-session-state','editing'));
    await menu.click();
    await button('重新整理').click();
    await wait('請先完成編輯或等待儲存完成，再重新整理。');
    assert.equal(tasks, taskReads + 2);
    await page.evaluate(() => document.body.removeAttribute('data-goal-edit-session-state'));
    console.log('board and duplicate guard pass');
    await page.goto(origin + '/?goal');
    await page.locator('[data-goal-record-state]').waitFor();
    await wait('任務快照 3');
    version++;
    await swipe(0,120,122,380);
    await wait('已重新整理');
    await wait('任務快照 4');
    console.log('list pull pass');
    await page.goto(origin + '/?mindmap');
    await page.locator('[data-mindmap-view]').waitFor();
    const canvasReads = reads;
    await swipe(0,120,122,380);
    await menu.click();
    assert.equal(reads,canvasReads);
    await button('重新整理').click();
    await wait('已重新整理');
    assert.equal(reads,canvasReads+1);
    console.log('mind map menu only pass');
    await page.setViewportSize({width:1366,height:820});
    await page.goto(origin + '/?board');
    await page.locator('[data-layout-region="board-canvas"]').waitFor();
    await menu.click();
    await page.screenshot({path:dir+'/desktop.png'});
    await button('重新整理').click();
    await wait('已重新整理');
    console.log('desktop menu pass');
  } catch (e) {
    const page = browser.contexts()[0].pages()[0];
    console.log((await page.locator('body').innerText()).slice(0,500));
    throw e;
  } finally { await browser.close(); server.close(); }
})();
