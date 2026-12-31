/* global document */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { createPinnedEntryHtml } from './pwa-version-entry.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PROJED_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.PROJED_CHROMIUM });
const pin = ts.transpileModule(fs.readFileSync('src/services/pwaVersionPin.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const origin = 'http://127.0.0.1:1040';
const adopted = 'projed:pwa:adopted-version:v1';
const tab = 'projed:pwa:tab-version:v1';
const done = 'projed:pwa:toolbar-recovery:v1';
try {
  for (const entry of ['index.html', 'quick-task/index.html']) {
    const context = await browser.newContext({ viewport: { width: 300, height: 650 } });
    let version = 'release:B', mode = 'offline';
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/app-shell-meta.json') {
        return mode === 'offline' ? route.abort() : route.fulfill({ json: { version: mode === 'rollback' ? 'release:A' : version } });
      }
      const match = url.pathname.match(/^\/app-releases\/release-([ABC])\//);
      const id = match?.[1];
      if (id === 'B' && mode === 'missing') return route.fulfill({ status: 503 });
      const body = id ? '<meta name="projed-shell-version" content="release:' + id + '"><textarea></textarea>' +
        '<script type="module">' + pin + '\n document.title = confirmLoadedAppVersion("release:' +
        (mode === 'mismatch' ? 'X' : id) + '") ? "' + id + '" : "failed";</script>' :
        url.pathname === '/seed' ? '<textarea></textarea>' : createPinnedEntryHtml(version, entry);
      return route.fulfill({ contentType: 'text/html', body });
    });
    const editor = await context.newPage();
    await editor.goto(origin + '/seed');
    await editor.locator('textarea').fill('未儲存的編輯');
    await editor.evaluate(([a,t]) => {
      localStorage.setItem(a, 'release:A');
      sessionStorage.setItem(t, 'release:A');
      localStorage.setItem('draft', '草稿');
    }, [adopted, tab]);
    const page = await context.newPage();
    const open = async (p, expected) => {
      await p.goto(origin + '/seed');
      await p.goto(origin + '/' + entry + '?capture=1#board');
      await p.waitForFunction(value => document.title === value, expected, { timeout: 4000 });
      assert.ok(p.url().endsWith('?capture=1#board'));
    };
    for (mode of ['offline', 'rollback', 'missing', 'mismatch']) {
      await open(page, mode === 'mismatch' ? 'failed' : 'A');
      assert.equal(await page.evaluate(k => localStorage.getItem(k), done), null);
      assert.equal(await page.evaluate(k => localStorage.getItem(k), adopted), 'release:A');
    }
    mode = 'online';
    await open(page, 'A');
    assert.equal(await page.evaluate(k => localStorage.getItem(k), done), null);
    // Explicit confirmed navigation can advance a pin. Another tab keeps its own version.
    await page.evaluate(() => sessionStorage.setItem('projed:pwa:version-navigation:v1',
      JSON.stringify({version:'release:B',createdAt: Date.now()})));
    await page.goto(origin + '/' + entry + '?projed_update_latest=release%3AB');
    await page.waitForFunction(() => document.title === 'B');
    assert.equal(await page.evaluate(k => localStorage.getItem(k), adopted), 'release:B');
    assert.equal(await editor.locator('textarea').inputValue(), '未儲存的編輯');
    assert.equal(await editor.evaluate(() => localStorage.getItem('draft')), '草稿');
    await editor.locator('textarea').fill('');
    await open(editor, 'A');
    version = 'release:C';
    await open(await context.newPage(), 'B');
    await context.close();
    console.log(entry, 'PASS');
  }
} finally { await browser.close(); }
