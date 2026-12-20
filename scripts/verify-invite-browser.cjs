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
  } finally { await browser.close(); }
})();
