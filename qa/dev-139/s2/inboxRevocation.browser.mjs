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
 return <>{i.content}{i.dialog}</>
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
 if(path.endsWith(':lookup'))return {data:{status:'pending',message:'PRIVATE_NOTE'}}
 if(!path.endsWith(':inbox'))throw Error()
 if(window.mode==='deny')throw new HttpApiError()
 return {data:window.mode==='removed'?[]:[{id:'i',title:'PRIVATE_TITLE',created:Date.now(),expires:Date.now()+60000}]}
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
}finally{await browser.close()}
