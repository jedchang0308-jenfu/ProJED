import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)(process.env.DEV151_PLAYWRIGHT || 'playwright')
const result=await build({bundle:true,write:false,jsx:'automatic',stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client'
import {useReceivedInvites} from './src/components/useReceivedInvites'
function Inbox(){
 const i=useReceivedInvites()
 window.reloadInbox=i.reload
 return <><output>{i.count}</output>{i.content}{i.dialog}</>
}
createRoot(document.getElementById('app')).render(<Inbox/>)`},
plugins:[{name:'fixtures',setup(b){
b.onResolve({filter:/useAuthStore$|taskDetailsNavigation$|useRecordDraftGuard$|SystemNoticeDetailsDialog$|httpApi\/(backend|httpApiClient)$/},()=>({path:'fixture',namespace:'mock'}))
b.onLoad({filter:/.*/,namespace:'mock'},()=>({resolveDir:process.cwd(),loader:'tsx',contents:`
const user={uid:'u',authContextId:'c'}
const store=f=>f({user})
store.getState=()=>({user})
export default store
export class HttpApiError extends Error {status=403}
export function SystemNoticeDetailsDialog({title,children}){return <section>{title}{children}</section>}
export const afterTaskDetailsSave=()=>{}
export const useRecordDraftGuard=()=>()=>{}
export const httpSessionService={}
export const httpApiClient={request:async path=>{
 if(path.endsWith(':lookup'))return {data:{status:window.mode==='removed'?'accepted':'pending',message:'PRIVATE_NOTE'}}
 if(path.endsWith(':join')||path.endsWith(':decline')){
   window.mode='removed'
   window.calls=(window.calls||0)+1
   if(path.endsWith(':join'))throw Error('lost response')
   return {data:null}
 }
 if(!path.endsWith(':inbox'))throw Error()
 if(window.mode==='deny')throw new HttpApiError()
 if(window.mode==='offline')throw Error('unavailable')
 if(window.mode==='late')await new Promise(done=>{window.finish=done})
 const row={id:'i',title:'PRIVATE_TITLE',created:Date.now(),expires:Date.now()+(window.mode==='expiring'?500:60000),
 external:!!window.approval,approval:window.approval}
 return {data:window.mode==='removed'?[]:[row,row]}
}}`}))
}}]})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 for(const mode of ['removed','deny']){
   await page.goto('about:blank')
   await page.setContent('<div id="app"></div>')
   await page.addScriptTag({content:result.outputFiles[0].text})
   await page.locator('[data-invitation-notice]').click()
   await page.getByText('PRIVATE_NOTE').waitFor()
   await page.evaluate(async m=>{window.mode=m;await window.reloadInbox()},mode)
   await page.getByText(/PRIVATE_/).first().waitFor({state:'hidden',timeout:1500}).catch(()=>{})
   const visible=await page.getByText(/PRIVATE_/).count()
   console.log(mode,visible)
   if(visible)process.exitCode=1
   if(mode==='deny')assert.equal(await page.getByText(/無法更新邀請/).count(),1)
 }
 await page.goto('about:blank')
 await page.setContent('<div id="app"></div>')
 await page.addScriptTag({content:result.outputFiles[0].text})
 const count=n=>page.waitForFunction(value=>document.querySelector('output')?.textContent===String(value),n)
 const row=page.locator('[data-invitation-notice]')
 const action=name=>page.getByRole('button',{name,exact:true}).click()
 const load=mode=>page.evaluate(async m=>{window.mode=m;await window.reloadInbox()},mode)
 await count(1)
 await row.click()
 await action('稍後處理')
 await count(1)
 await row.click()
 await action('婉拒')
 await action('取消')
 await action('婉拒')
 await page.evaluate(()=>{window.mode='late';void window.reloadInbox()})
 await page.waitForFunction(()=>!!window.finish)
 await page.evaluate(()=>{window.mode='removed';window.dispatchEvent(new Event('focus'))})
 await count(0)
 await page.evaluate(()=>window.finish())
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 assert.equal(await page.getByText('確定婉拒').count(),0)
 assert.equal(await row.count(),0)
 await load('active')
 await count(1)
 await load('offline')
 await page.getByText(/無法更新邀請/).waitFor()
 await count(1)
 assert.equal(await row.count(),0)
 await page.evaluate(async()=>{window.approval='PENDING';window.mode='active';await window.reloadInbox()})
 await count(0)
 await row.click()
 await page.getByText(/等待管理員核准/).waitFor()
 assert.equal(await page.getByText('接受邀請').count(),0)
 await page.evaluate(async()=>{window.approval='ACTIVE';await window.reloadInbox()})
 await count(1)
 await action('加入看板')
 await count(0)
 assert.equal(await page.evaluate(()=>window.calls),1)
 await load('active')
 await row.click()
 await action('婉拒')
 await action('確定婉拒')
 await count(0)
 assert.equal(await page.evaluate(()=>window.calls),2)
 await load('expiring')
 await count(1)
 await count(0)
 console.log('N07/N09/N10 inbox deduplication, dismiss, stale confirmation, late responses, timeout, approval, lost response, decline and expiry passed')
}finally{await browser.close()}
