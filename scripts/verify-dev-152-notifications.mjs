import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const cliPlaywright = (process.env.PATH || '').split(path.delimiter)
  .filter(dir => path.basename(dir) === '.bin')
  .map(dir => path.resolve(dir, '..', 'playwright'))
  .find(dir => fs.existsSync(path.join(dir, 'package.json')));
const { chromium } = require(process.env.PROJED_PLAYWRIGHT_MODULE || cliPlaywright || 'playwright');
const dir = path.resolve('output/dev152/grouped/test-dist');
if (!process.argv.includes('--reuse')) {
  process.env.VITE_DATA_BACKEND = 'http';
  await build({mode: 'test', logLevel: 'error', build: {outDir: dir, minify: false}});
}
const browser = await chromium.launch({headless:true, executablePath:process.env.PW_EXE, channel:process.env.PW_EXE || process.platform !== "win32" ? undefined : "msedge"});
const origin = 'http://127.0.0.1:4163';
try {
  for (const width of [390,1280,320]) {
    const context = await browser.newContext({viewport:{width,height:760},isMobile:width<640,hasTouch:width<640,serviceWorkers:'block'});
    const page = await context.newPage();
    const errors = [];
    const missed = new Set();
    page.setDefaultTimeout(5500);
    page.on('pageerror', e => {console.error(e.message); errors.push(e.message)});
    let service=null;
    let invites = 0, migration = false, confirmed = 0;
    await page.context().route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      const p = url.pathname;
      if (!p.startsWith('/api/')) {
        const file = path.resolve(dir,'.'+(p==='/'?'/index.html':p));
        return file.startsWith(dir+path.sep) && fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404});
      }
      const data = value => route.fulfill({json:{data:value}});
      if (p === '/api/service-status') return route.fulfill(service ? {json:service,headers:{'retry-after':'1'}} : {status:404});
      if (p === '/api/v1/session') return data({localUserId:'owner',email:'qa@example.invalid',displayName:'QA',createdAt:1,expiresAt:Date.now()+3600000,authContextId:'test-context',entry:'main'});
      if (p === '/api/v1/invites:inbox') return data(Array.from({length:invites},(_,i)=>({id:String(i),sender:['林怡君','陳志明','王雅婷'][i%3],title:['新品設計審查','年度採購計畫','產品上市準備','客服改善','包裝改版','供應商評鑑','專案週會','年度預算','市場調查','試產排程','跨部門協作與新產品上市前最後一輪設計審查及驗證'][i],role:'viewer',external:false,created:String(Date.now()),expires:String(Date.now()+86400000)})));
      if (p === '/api/v1/invites:join') {
        assert.equal(invites,1);
        invites=0;
        return data({status:'accepted',workspaceId:'ws',boardId:'a'});
      }
      if (p === '/api/v1/invites:lookup') return data({status:'pending',message:'請參與設計審查'});
      if (p === '/api/v1/calendar-subscriptions/transition') {
        if(req.method()==='POST'){
          assert.deepEqual(req.postDataJSON(),{confirmed:['fixture']});
          confirmed++;
          migration=false;
        }
        return data(migration?['fixture']:[]);
      }
      if (p === '/api/v1/session/login' && req.method()==='POST') return route.fulfill({status:503});
      if (req.method() !== 'GET') {missed.add(req.method()+' '+p); return route.abort()}
      if (p === '/api/v1/workspaces') return data([{id:'ws',title:'測試工作區',ownerId:'owner',sessionCapabilities:['read_workspace'],boards:[{id:'a',title:'設計看板',dependencies:[],sessionCapabilities:['read_board']}]}]);
      if (p.endsWith('/access')) return data({workspaceId:'ws',boardId:'a',workspaceRole:'owner',boardRole:'owner',capabilities:['read_board'],canConfigureRolePermissions:false,canInviteExternal:false});
      if (p === '/api/v1/preferences/layout') return data({});
      if (p.includes('/preferences/task-filters/') || p.endsWith('origin-switch/config')) return data(null);
      if (p.endsWith('/capability')) return data({supported:false,reason:'schema_not_ready'});
      return data([]);
    });
    await page.addInitScript(()=>{
      localStorage.setItem('projed-last-ws','ws');
      localStorage.setItem('projed-last-board','a');
      localStorage.setItem('projed-last-view','board');
    });
    await page.goto(origin);
    const bell=page.locator('[data-notification-bell]');
    const panel=page.locator('[data-notification-panel]');
    const number=async n=>page.waitForFunction(n=>(document.querySelector('[data-notification-count]')?.textContent||'')===n,n);
    const focus=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const esc=()=>page.keyboard.press('Escape');
    try{
      const shot=async name=>{
        await page.mouse.move(0,0);
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:dir+'/../'+name+'-'+width+'.png',animations:'disabled'});
      };
      await bell.waitFor();
      await number('');
      if (width===320) {
        await page.setViewportSize({width:280,height:480});
        const board=await page.locator('[data-board-switcher]').boundingBox();
        const more=await page.locator('[data-app-more-menu] > summary').boundingBox();
        const icon=await bell.boundingBox();
        assert.ok(board.width>=99 && board.x+board.width<=icon.x && icon.x+icon.width<=more.x && more.x+more.width<=281,JSON.stringify({board,icon,more}));
        await page.setViewportSize({width,height:760});
      }
      assert.equal(await page.locator('[data-app-more-badge],[data-inbox-envelope]').count(),0);
      await bell.click();
      await shot('archive');
      await panel.locator('[data-system-notice="calendar-transition"]').click();
      await page.locator('[data-system-notice-dialog]').waitFor();
      await esc();
      await page.locator('[data-system-notice-dialog]').waitFor({state:'hidden'});
      assert.ok(await panel.isVisible());
      await esc();
      await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-notification-bell'));
      invites=2; migration=true;
      await page.evaluate(()=>window.__projedPwaUpdateTest.simulateUpdateAvailable());
      await focus(); await number('4');
      await bell.click();
      await shot('center');
      const atTime=ms=>new Date(Date.now()+ms).toISOString();
      service={version:1,eventId:'preview',scope:'writes',updatedAt:atTime(-1000),startsAt:atTime(3600000),expiresAt:atTime(7200000),state:'scheduled'};
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
      await page.getByRole('button',{name:'關閉維護預告'}).waitFor();
      assert.equal(await panel.getByText(/預計維護時間/).count(),0);
      await page.setViewportSize({width,height:900});
      await page.waitForFunction(()=>{const el=document.querySelector('[data-notification-panel]');return el && el.scrollHeight<=el.clientHeight+1});
      await number('4');
      await shot('all');
      invites=11;await focus();await number('9+');
      const rows=panel.locator('[data-invitation-notice]');
      const expand=panel.getByRole('button',{name:'查看全部 11 封邀請'});
      await expand.waitFor();
      assert.equal(await rows.count(),2);
      assert.match(await bell.getAttribute('aria-label'),/13 件/);
      await shot('grouped');
      await page.setViewportSize({width,height:760});
      await shot('overflow');
      const update=panel.getByText('立即更新');
      const calendar=panel.getByText('前往設定',{exact:true});
      const positions=async()=>Promise.all([update,calendar,rows.first()].map(async el=>(await el.boundingBox()).y));
      const before=await positions();
      assert.ok(before[0]<before[1] && before[1]<before[2]);
      await expand.click();
      assert.equal(await rows.count(),11);
      assert.deepEqual(await positions(),before);
      await number('9+');
      await page.setViewportSize({width,height:1480});
      await shot('everything');
      await panel.getByRole('button',{name:'收合邀請'}).click();
      assert.equal(await rows.count(),2);
      await page.setViewportSize({width,height:760});
      invites=2;await focus();await number('4');
      service=null;
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
      await page.getByRole('button',{name:'關閉維護預告'}).waitFor({state:'hidden'});
      await panel.getByText('先繼續工作').click();
      await number('4');
      await bell.click();
      await panel.locator('[data-invitation-notice]').first().click();
      await page.locator('[data-invitation-letter]').waitFor();
      await shot('invite');
      await esc();
      await page.locator('[data-system-notice-dialog]').waitFor({state:'hidden'});
      await panel.getByText('查看設定教學',{exact:true}).click();
      const guide=page.locator('[data-system-notice-dialog]');
      await guide.getByText(/在電腦版 Google 日曆/).waitFor();
      await shot('guide');
      await esc();
      await guide.waitFor({state:'hidden'});
      await number('4');
      await panel.getByText('已確認正常').click();
      await number('3');assert.equal(confirmed,1);
      await esc();
      invites=1;await focus();await number('2');
      if(width===1280){
        await bell.click();
        await panel.locator('[data-invitation-notice]').click();
        await page.getByRole('button',{name:'婉拒',exact:true}).click();
        const other=await page.context().newPage();
        other.setDefaultTimeout(6000);
        await other.goto(origin);
        await other.locator('[data-notification-bell]').click();
        await other.locator('[data-invitation-notice]').click();
        await other.getByRole('button',{name:'接受邀請'}).click();
        await other.locator('[data-invitation-notice]').waitFor({state:'hidden'});
        await other.getByText('更新權限並開啟看板').waitFor();
        assert.equal(invites,0);
        await other.close();
        await page.bringToFront();
      } else invites=0;
      await focus();await number('1');
      await page.locator('[data-system-notice-dialog]').waitFor({state:'hidden'});
      if(await panel.isVisible()) await esc();
      await bell.click();await shot('update');await esc();
      await page.evaluate(()=>window.__projedPwaUpdateTest.simulateUpdated());
      await number('');
      await page.screenshot({path:dir+'/../resolved-'+width+'.png'});
      invites=1;
      await focus();await number('1');
      await page.evaluate(()=>window.__projedPwaUpdateTest.simulateUpdateAvailable());
      await number('2');
      await page.evaluate(()=>window.__projedPwaUpdateTest.simulateUpdated());
      await number('1');
      await bell.click();
      await panel.locator('[data-invitation-notice]').waitFor();
      invites=0;
      if(width===1280){
        // Leave the page alone until the real foreground timer refreshes the open panel.
        await page.locator('[data-notification-count]').waitFor({state:'hidden',timeout:68000});
      } else await focus();
      await number('');
      await esc();
      if(width===390){
        const at=ms=>new Date(Date.now()+ms).toISOString();
        const refresh=()=>page.evaluate(()=>window.dispatchEvent(new Event('online')));
        service={version:1,eventId:'fixture',scope:'writes',updatedAt:at(-1000),startsAt:at(60000),expiresAt:at(120000),state:'scheduled'};
        await refresh();
        await page.getByRole('button',{name:'關閉維護預告'}).click();
        await bell.click();
        await panel.getByText(/預計維護時間/).waitFor();
        await esc();
        service.scope='all';
        await refresh();
        await page.getByText(/全站暫停服務/).waitFor();
        service.state='degraded';service.scope='writes';
        await refresh();
        await page.getByText(/可讀取，暫停儲存/).waitFor();
        await shot('paused');
        service.state='ready';service.scope='all';
        await page.getByText(/可讀取，暫停儲存/).waitFor({state:'hidden'});
        assert.equal(await page.getByText(/尚未儲存，現在可以儲存|恢復正常|尚待確認/).count(),0);
        await number('');
      }
      invites=11;await focus();await number('9+');
      assert.match(await bell.getAttribute('aria-label'),/11 件/);
      await bell.click();
      await page.setViewportSize({width,height:285});
      await panel.locator('[data-system-notice]').last().scrollIntoViewIfNeeded();
      assert.ok(await panel.evaluate(p=>p.scrollHeight>p.clientHeight && p.scrollWidth<=p.clientWidth+1 && p.getBoundingClientRect().bottom<=innerHeight));
      await esc();
      await page.setViewportSize({width,height:760});
      await page.locator('[data-app-more-menu] > summary').click();
      await page.locator('[data-app-more-settings]').click();
      await page.locator('[data-settings-section-tab="notifications"]').click();
      await page.locator('[data-system-notifications] [data-system-notice="optional-icon-reinstall-20260929"]').waitFor();
      assert.equal(await page.locator('[data-invitation-notice]').count(),2);
      await page.getByRole('button',{name:'查看全部 11 封邀請'}).click();
      assert.equal(await page.locator('[data-invitation-notice]').count(),11);
      assert.deepEqual(errors,[]);
      assert.deepEqual([...missed],[]);
      console.log('Notification center PASS', width);
    }catch(e){
      console.log(await page.locator('body').innerText().then(t=>t.slice(0,500)),missed);
      await page.screenshot({path:dir+'/../failure.png'});
      throw e;
    }finally{await context.close()}
  }
}finally{await browser.close()}
