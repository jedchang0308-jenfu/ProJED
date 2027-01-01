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
const dir = path.resolve('output/qa/dev-139/ownership-ui/dist');
if (!process.argv.includes('--reuse')) {
  process.env.VITE_DATA_BACKEND = 'http';
  await build({mode: 'test', logLevel: 'error', build: {outDir: dir, minify: false}});
}
const browser = await chromium.launch({headless:true, executablePath:process.env.PW_EXE, channel:process.env.PW_EXE || process.platform !== "win32" ? undefined : "msedge"});
const origin = 'http://127.0.0.1:4163';
try {
  for (const width of [1280,390]) {
    const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let pending=null;
    let incoming=[];
    const decisions=[];
    await context.route('**/*',async route=>{
      const req=route.request();
      const url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      const p=url.pathname;
      if(!p.startsWith('/api/')){
        const file=path.resolve(dir,'.'+(p==='/'?'/index.html':p));
        return file.startsWith(dir+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
      }
      const data=value=>route.fulfill({json:{data:value}});
      if(p==='/api/v1/invites:inbox')return route.fulfill({json:{data:[],handoffs:incoming}});
      if(p==='/api/v1/board-handoffs'){
        const input=req.postDataJSON();
        if(input.action==='pending')return data({pending,eligible:['member']});
        if(input.action==='offer') pending={...input,id:'h'};
        if(input.action==='cancel') pending=null;
        if(['accept','decline'].includes(input.action)){
          decisions.push(input.action);
          incoming=[];
          return data({status:input.action==='accept'?'accepted':'declined'});
        }
        return data(pending);
      }
      if(p==='/api/v1/session/login')return route.fulfill({status:503});
      if(p==='/api/v1/session')return data({localUserId:'owner',email:'qa@example.invalid',displayName:'QA',createdAt:1,expiresAt:Date.now()+3600000,authContextId:'test-context',entry:'main'});
      if(p==='/api/service-status')return route.fulfill({status:404});
      const capabilities=['read_board', 'edit_board_settings', 'move_board_between_workspaces', 'manage_board_members',
    'create_task', 'edit_task', 'move_task', 'delete_task', 'manage_task_reference', 'assign_task',
    'create_dependency', 'delete_dependency', 'read_activity', 'write_activity', 'read_audit', 'write_audit'];
      if(p==='/api/v1/workspaces')return data([{id:'ws',title:'工作區',ownerId:'owner',sessionCapabilities:['read_workspace'],boards:[{id:'a',title:'測試看板',dependencies:[],sessionCapabilities:capabilities}]}]);
      if(p.endsWith('/access'))return data({workspaceId:'ws',boardId:'a',workspaceRole:'owner',boardRole:'owner',capabilities,canConfigureRolePermissions:true,canInviteExternal:true});
      if(p.endsWith('/members'))return data(['owner','member'].map(role=>({boardId:'a',workspaceId:'ws',role,userId:role,profile:{id:role,displayName:role,email:null}})));
      if(p.endsWith('/role-permissions'))return data({owner:capabilities,member:['read_board'],admin:[],viewer:[],project_manager:[]});
      if(p.endsWith('/preferences/layout'))return data({});
      if(p.includes('/preferences/task-filters/')||p.endsWith('origin-switch/config'))return data(null);
      if(p.endsWith('/capability'))return data({supported:false,reason:'schema_not_ready'});
      return data([]);
    });
    await page.addInitScript(()=>{
      localStorage.setItem('projed-last-ws','ws');
      localStorage.setItem('projed-last-board','a');
      localStorage.setItem('projed-last-view','board');
    });
    await page.goto(origin,{waitUntil:'networkidle'});
    {
      await page.locator('[data-app-more-menu] summary').click();
      await page.locator('[data-board-share-open]').click();
      const dialog=page.locator('[data-board-share-dialog]');
      for(const keep of [true,false]){
        await dialog.getByText('移交看板所有權',{exact:true}).click();
        await dialog.getByLabel('新擁有者').selectOption('member');
        if(!keep)await dialog.getByLabel('退出此看板').check();
        await dialog.getByText('發送移交邀請').click();
        await dialog.getByText('取消移交').waitFor();
        assert.equal(pending.keepAccess,keep);
        assert.equal(pending.recipientId,'member');
        await dialog.getByText('取消移交').click();
        await dialog.getByText('移交看板所有權',{exact:true}).waitFor();
        assert.equal(pending,null);
      }
      await page.keyboard.press('Escape');
    }
    for(const action of ['decline','accept']){
      incoming=[{id:action,keepAccess:false,title:'移交測試',sender:'原擁有者',workspaceId:'ws',boardId:'a'}];
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      const panel=page.locator('[data-notification-panel]');
      if(!await panel.isVisible())await page.locator('[data-notification-bell]').click();
      await panel.getByText('看板所有權移交',{exact:true}).waitFor();
      await panel.getByText(action==='decline'?'拒絕':'接受移交',{exact:true}).click();
      await panel.getByText('看板所有權移交',{exact:true}).waitFor({state:'hidden'});
      assert.equal(decisions.at(-1),action);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS synthetic ownership UI',width);
    await context.close();
  }
} finally {await browser.close();}
