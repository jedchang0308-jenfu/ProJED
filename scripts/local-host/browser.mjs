import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const origin = process.env.PROJED_LOCAL_TEST_ORIGIN ?? 'http://localhost:22441';
const browser = await chromium.launch({channel:'msedge',headless:true});
const context = await browser.newContext({viewport:{width:1440,height:900}});
const page = await context.newPage();
const errors = [];
page.on('pageerror',error => errors.push(error.message));
try {
  await page.goto(origin);
  await page.getByRole('heading',{name:'ProJED 本機開發'}).waitFor();
  await page.getByLabel('測試身分').selectOption('admin');
  await page.getByRole('button',{name:'登入',exact:true}).click();
  await page.getByRole('heading',{name:'ProJED 本機開發'}).waitFor({state:'hidden',timeout:60000});
  await page.reload();
  const response = await page.request.get(origin+'/api/v1/session');
  if (response.status() !== 200) throw Error('Reload lost local session.');
  await page.getByText('共用測試看板',{exact:true}).first().waitFor({timeout:60000});
  mkdirSync('output/local-host',{recursive:true});
  await page.screenshot({path:'output/local-host/browser.png',fullPage:false});
  writeFileSync('output/local-host/browser.json',JSON.stringify({status:errors.length ? 'FAIL' : 'PASS',
    origin,mode:'standalone',browser:'headless Edge',errors},null,2));
  if (errors.length) throw Error(errors.join('\n'));
  console.log('PASS local identity menu, login, reload and persisted board');
} finally { await context.close(); await browser.close(); }
