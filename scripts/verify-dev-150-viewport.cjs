// Build an isolated local-test bundle. Disable automatic QA reseeding only
// when an empty account fixture is selected, leaving app creation code intact.
async function buildFixture() {
  const { build } = await import('vite');
  await build({
    mode: 'test',
    logLevel: 'error',
    plugins: [
      {
        name: 'dev150-local-fixture',
        transform(code, id) {
          if (id.endsWith('/src/components/GlobalContextMenu.tsx'))
            return code.replace('boardService.previewWorkspaceTransfer(sourceWorkspaceId, boardId, targetWorkspaceId)',
              'Promise.resolve({blocked:true,counts:{},reasons:["需要目標工作區 owner/admin 權限"]})');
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
const dir = 'output/dev150';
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
  const resize = async (width,height) => {
    await page.setViewportSize({width,height})
    await page.waitForTimeout(300)
  }
  async function check(name,selector,top=0,bottom=0) {
    const el=loc(selector)
    await el.waitFor()
    await shot(name)
    const bounds=await el.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return [r.left, r.top, innerWidth-r.right,innerHeight-r.bottom,el.scrollWidth-el.clientWidth].map(Math.round)
    })
    console.log(name,bounds)
    assert(bounds[0]>=-1 && bounds[1]>=top-1 && bounds[2]>=-1 && bounds[3]>=bottom-1 && bounds[4]<=1,name)
  }
  async function contained(selector, child) {
    assert(await loc(selector).evaluate((el,child)=>{
      const outer=el.getBoundingClientRect()
      const inner=el.querySelector(child).getBoundingClientRect()
      return inner.top>=outer.top && inner.bottom<=outer.bottom && inner.left>=outer.left && inner.right<=outer.right
    },child),selector+' '+child)
  }
  const keyboard=async height=>{
    await page.evaluate(h=>{
      Object.defineProperty(visualViewport,'height',{configurable:true,value:h})
      Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:16})
      visualViewport.dispatchEvent(new Event('resize'))
    },height)
    await page.waitForTimeout(220)
  }
  const collapse=loc('[data-task-workbench-collapse-toggle]')
  if(await collapse.isVisible())await collapse.click()
  await page.waitForTimeout(330)
  if(mobile) await resize(360,698)
  await page.evaluate(()=>{
    const st=window.testBoards,w=st.getState().workspaces[0]
    st.setState({workspaces:[w,{...w,id:'target',title:'我的工作區',boards:[]}],contextMenuState:{kind:'board',workspaceId:w.id,boardId:w.boards[0].id,title:'JED工作',x:50,y:60,isOpen:true}})
  })
  if(mobile) await check('menu','[data-global-context-menu]')
  await page.getByText('移動到工作區',{exact:true}).click()
  await page.getByText('需要目標工作區 owner/admin 權限').waitFor()
  const dialog='[data-board-transfer-dialog]>div'
  await check('transfer',dialog)
  if(mobile){
    const body=loc(dialog+'>div:nth-child(2)')
    assert(await body.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0}))
    await check('transfer-end',dialog)
    await contained(dialog,':scope > div:last-child button:last-child')
    await resize(320,568)
    await page.evaluate(()=>document.documentElement.style.fontSize='20px')
    await check('large',dialog)
    await page.evaluate(()=>document.documentElement.style.fontSize='')
    await resize(844,390)
    await page.evaluate(()=>{
      for(const edge of ['left','right','top','bottom'])
        document.documentElement.style.setProperty('--safe-'+edge,'24px')
    })
    await check('landscape',dialog,24,24)
    await page.evaluate(()=>{
      for(const edge of ['left','right','top','bottom'])
        document.documentElement.style.removeProperty('--safe-'+edge)
    })
    await resize(360,698)
    await keyboard(410)
    await check('keyboard',dialog,16,272)
    await page.reload()
    await page.waitForTimeout(1400)
    if(await collapse.isVisible()) await collapse.click()
    await page.waitForTimeout(350)
    await loc(card).tap()
    await check('task','[data-task-details-dialog]')
    await resize(844,390)
    await check('task-landscape','[data-task-details-dialog]')
    await resize(360,698)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    await page.evaluate(()=>window.testBoards.getState().setSidebarOpen(true))
    await check('drawer','.workspace-picker')
    await page.getByRole('button',{name:'新增看板',exact:true}).first().click()
    await check('prompt','.global-dialog-content')
    await page.keyboard.press('Escape')
    await page.evaluate(()=>window.testBoards.getState().requestCreateWorkspace())
    await resize(360,240)
    await check('workspace','[data-workspace-create-dialog]>form')
    await contained('[data-workspace-create-dialog]>form','button[type=submit]')
    await resize(360,698)
  }
  await page.goto('http://127.0.0.1:4163/quick-task/index.html',{waitUntil:'domcontentloaded'})
  if(mobile) {
    await page.evaluate(()=>{
      document.documentElement.style.setProperty('--safe-top','38px')
      document.documentElement.style.setProperty('--safe-bottom','42px')
    })
    await check('quick-safe','.quick-task-header',38,42)
    await page.evaluate(()=>{
      document.documentElement.style.removeProperty('--safe-top')
      document.documentElement.style.removeProperty('--safe-bottom')
    })
  }
  await check('quick','#quick-task-title')
  await loc('summary[aria-label^="更多選項"]').click()
  await check('quick-menu','.quick-task-install-menu-panel')
  await loc('[data-quick-install-action]').click()
  if(mobile)await resize(844,390)
  await check('quick-dialog','.quick-task-install-dialog')
  if(mobile){
    await page.keyboard.press('Escape')
    await resize(360,698)
    await loc('#quick-task-title').fill('測試手機輸入')
    await keyboard(170)
    await check('quick-input','#quick-task-title',16,512)
  }
}
;(async()=>{
  if(process.argv.includes('--build'))await buildFixture()
  const b=await chromium.launch({headless:true,executablePath:process.env.PW_EXE})
  try{await run(b,true);await run(b,false)}finally{await b.close()}
})()