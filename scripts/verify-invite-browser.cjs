const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dir = 'output/invite-browser';
const origin = 'https://projet.test';
const invite = '/?boardInviteToken=' + 'a'.repeat(43);
const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

(async () => {
  if (process.argv.includes('--build')) {
    process.env.VITE_DATA_BACKEND = 'http';
    process.env.PROJED_RELEASE_ENV_DIR = dir + '/empty-env';
    process.env.PROJED_RELEASE_ID = 'invite-test';
    const { build } = await import('vite');
    await build({ mode: 'production', logLevel: 'error', build: { outDir: dir + '/dist' } });
  }
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PW_EXE });
  try {
    for (const [name, userAgent, path, expected] of [
      ['iphone', ios + ' Line/15.0', invite, 'Safari'],
      ['android', 'Mozilla/5.0 (Linux; Android 14) Chrome/128 Mobile Line/14.0', invite, 'Chrome'],
      ['safari', ios + ' Safari/604.1', invite],
      ['chrome', 'Mozilla/5.0 (Linux; Android 14) Chrome/128 Mobile', invite],
      ['ordinary', ios + ' Line/15.0', '/'],
    ]) {
      const page = await browser.newPage({ userAgent, viewport: { width: 360, height: 698 },
        isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      page.setDefaultTimeout(6000);
      const attempts = [];
      await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async value => { window.copied = value; } },
      }));
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) {
          if (url.pathname === '/api/v1/session/login') attempts.push(request.postDataJSON());
          return route.fulfill({ status: 401, json: { error: { code: 'IDENTITY_INVALID', requestId: 'server-request' } } });
        }
        const file = dir + '/dist' + (url.pathname === '/' ? '/index.html' : url.pathname);
        return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
      });
      await page.goto(origin + path);
      if (expected) {
        await page.getByText('請用 ' + expected + ' 開啟邀請').waitFor();
        await page.getByRole('button', { name: '複製邀請連結' }).click();
        assert.equal(await page.evaluate(() => window.copied), origin + path);
        assert.equal(await page.getByRole('button', { name: /登入/ }).count(), 0);
        assert.equal(attempts.length, 0);
      } else {
        const login = page.getByRole('button', { name: '目前帳號登入' });
        await login.waitFor();
        const requested = page.waitForRequest('**/api/v1/session/login');
        await login.click();
        assert.equal((await requested).postDataJSON().returnPath, path);
      }
      await page.screenshot({ path: dir + '/' + name + '.png' });
      console.log(name, 'PASS');
      await page.close();
    }
    for (const scenario of ['expired', 'revoked', 'wrong', 'pending', 'unknown', 'accepted', 'fresh', 'denied', 'timeout', 'offline', 'reconnect', 'uncertain', 'sessionExpired']) {
      const page = await browser.newPage({ viewport: { width: 360, height: 698 }, serviceWorkers: 'block' });
      page.setDefaultTimeout(5000);
      const logins = [];
      let documents = 0;
      let sessions = 0;
      page.on('request', request => {
        if (request.isNavigationRequest()) documents++;
        if (new URL(request.url()).pathname === '/api/v1/session') sessions++;
      });
      let writes = 0;
      let checks = 0;
      let reads = 0;
      const target = { workspaceId: 'space1', boardId: 'board1' };
      const profile = { localUserId: 'user1', displayName: '測試', email: 'test@example.invalid',
        entry: 'main', authContextId: 'context1', createdAt: 1, expiresAt: Date.now() + 600000 };
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        const send = data => route.fulfill({ json: { data } });
        const fail = (status, code) => route.fulfill({ status, json: { error: { code, requestId: 'test' } } });
        if (url.origin !== origin) return route.abort();
        switch (url.pathname) {
          case '/api/v1/session': return send(profile);
          case '/api/v1/invites:status':
            checks++;
            if (scenario === 'sessionExpired') return fail(401, 'SESSION_EXPIRED');
            if (scenario === 'reconnect' || (scenario === 'uncertain' && checks > 1)) return send({ ...target, status: 'accepted' });
            if (scenario === 'wrong') return fail(404, 'RESOURCE_NOT_FOUND');
            return send({ ...target, status: scenario === 'offline' ? 'accepted' : ['expired', 'revoked', 'accepted'].includes(scenario) ? scenario : 'pending' });
          case '/api/v1/invites:accept':
            writes++;
            if (scenario === 'pending') return fail(403, 'EXTERNAL_APPROVAL_PENDING');
            if (scenario === 'unknown' || scenario === 'uncertain') return fail(503, 'DB_COMMIT_UNKNOWN');
            return send({ ...target, id: 'invite', status: 'accepted', defaultRole: 'member',
              email: profile.email, expiresAt: 3, createdAt: 1, updatedAt: 2 });
          case '/api/v1/session/login':
            logins.push(request.postDataJSON());
            return fail(409, 'DB_BUSY');
          case '/api/v1/workspaces':
            if (['offline', 'reconnect'].includes(scenario) && ++reads === 1) return fail(503, 'DEPENDENCY_UNAVAILABLE');
            return send(scenario === 'denied' ? [] : [{ id: 'space1', title: '測試', boards: [
              { id: 'board1', title: '邀請測試', dependencies: [] },
            ] }]);
        }
        if (url.pathname.startsWith('/api/')) return fail(404, 'RESOURCE_NOT_FOUND');
        const file = dir + '/dist' + (url.pathname === '/' ? '/index.html' : url.pathname);
        return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
      });
      const destination = '/?invitedWorkspace=space1&invitedBoard=board1';
      await page.goto(origin + (scenario === 'denied' ? destination : scenario === 'timeout' ? invite + '&inviteLogin=retry' : invite));
      const wait = text => page.getByText(text, { exact: false }).first().waitFor();
      if (scenario === 'timeout') {
        await page.getByRole('button', { name: '重新登入' }).click();
        await wait('未完成登入');
        assert.equal(logins[0].returnPath, invite);
        assert.equal(checks, 0);
      }
      if (scenario === 'expired') await wait('已過期');
      if (scenario === 'revoked') await wait('已撤回');
      if (scenario === 'wrong') {
        await wait('找不到這份邀請');
        await page.getByText('切換帳號').click();
        await wait('未完成登入');
        assert.equal(logins[0].accountSelection, true);
        assert.equal(logins[0].returnPath, invite);
      }
      const reconnect = () => page.evaluate(() => {
        window.dispatchEvent(new Event('online'));
        window.dispatchEvent(new Event('online'));
      });
      if (scenario === 'pending') {
        await wait('等待 OrgMaster 管理員核准');
        const card = await page.locator('main section').boundingBox();
        assert.ok(card && card.x >= 16 && card.x + card.width <= page.viewportSize().width - 16);
        await reconnect();
        await page.getByRole('button', { name: '核准後重試加入' }).waitFor();
        assert.equal(checks, 1);
      }
      if (scenario === 'sessionExpired') {
        await page.getByRole('button', { name: '重新登入' }).click();
        await wait('未完成登入');
        assert.equal(logins[0].returnPath, invite);
        assert.equal(checks, 1);
      }
      if (scenario === 'reconnect' || scenario === 'uncertain') {
        await wait(scenario === 'reconnect' ? '暫時無法讀取看板' : '無法確認邀請結果');
        await reconnect();
        await page.waitForURL(origin + '/');
        assert.equal(checks, scenario === 'reconnect' ? 1 : 2);
        assert.equal(logins.length, 0);
      }
      if (scenario === 'unknown') {
        await page.getByRole('button', { name: '重新查詢狀態' }).click();
        await wait('邀請尚未接受');
        assert.equal(checks, 2);
      }
      if (scenario === 'fresh') {
        await wait('未完成登入');
        assert.equal(logins[0].returnPath, destination);
        assert.equal(page.url(), origin + destination);
        await page.reload();
      }
      if (scenario === 'denied') {
        await wait('尚未取得此看板');
        assert.equal(logins.length, 0);
      }
      if (scenario === 'offline') {
        await page.getByRole('button', { name: '重試開啟看板' }).click();
        await page.waitForURL(origin + '/');
        assert.equal(checks, 1);
        assert.equal(logins.length, 0);
      }
      if (['fresh', 'accepted', 'offline', 'reconnect', 'uncertain'].includes(scenario)) {
        await page.waitForURL(origin + '/');
        await page.waitForLoadState('load');
        console.log(scenario, { documents, sessions });
        assert.equal(documents, scenario === 'fresh' ? 2 : 1);
        await page.locator('nav').waitFor();
        assert.equal(await page.evaluate(() => localStorage.getItem('projet-last-board')), 'board1');
      }
      assert.equal(writes, ['pending', 'unknown', 'fresh', 'uncertain'].includes(scenario) ? 1 : 0);
      await page.screenshot({ path: dir + '/' + scenario + '.png' });
      console.log(scenario, 'PASS');
      await page.close();
    }
  } finally { await browser.close(); }
})();
