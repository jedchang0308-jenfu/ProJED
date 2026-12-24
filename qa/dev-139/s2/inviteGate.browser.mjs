import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
// Run from repository root. DEV151_PLAYWRIGHT may name an installed Playwright module.
const {chromium}=createRequire(import.meta.url)(process.env.DEV151_PLAYWRIGHT || 'playwright')
const result=await build({define:{"import.meta.env.VITE_PROJED_APP_URL":"undefined"},bundle:true,write:false,jsx:'automatic',stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client'
import InviteGate from './src/components/InviteGate'
createRoot(document.getElementById('app')).render(<InviteGate>OPENED</InviteGate>)`},
plugins:[{name:'fixtures',setup(b){
b.onResolve({filter:/useAuthStore$|useBoardStore$|httpApi\/(backend|httpApiClient)$/},a=>({path:'api',namespace:'fixture'}))
b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
const user={uid:'u',email:'u@example.invalid'}
const store=f=>f({user})
store.getState=()=>({user,setActiveWorkspace(){},setActiveBoard(){},setView(){}})
export default store
export class HttpApiError extends Error {code='RESOURCE_NOT_FOUND';status=404}
export const httpApiClient={request:async()=>{if(window.deny)throw new HttpApiError();return {data:{status:'pending',title:'PRIVATE_BOARD',message:'PRIVATE_MESSAGE'}}}}
export const httpDomainReadService={listWorkspaces:async()=>[{id:'w',boards:[{id:'b'}]}]}
export const httpCollaborationService={acceptInvite:async()=>{window.writes=(window.writes||0)+1;if(window.denyAccept)throw new HttpApiError();return {workspaceId:'w',boardId:'b'}}}
export const httpSessionService={startLogin:async()=>{throw Error()}}`}))
}}]})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
const page=await browser.newPage()
page.setDefaultTimeout(5000)
await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div id="app"></div>'}))
async function open(query){
 await page.goto('http://localhost:1040/?'+query)
 await page.addScriptTag({content:result.outputFiles[0].text})
}
const link='boardInviteToken=synthetic-token-123456'
await open(link)
await page.getByText('接受邀請',{exact:true}).click()
await page.getByText('重新登入',{exact:true}).waitFor()
assert.equal(await page.evaluate(()=>window.writes),1)
assert.ok(!page.url().includes('boardInviteToken'))
await open('invitedWorkspace=w&invitedBoard=b')
await page.getByText('OPENED').waitFor()
await open(link)
await page.getByText('PRIVATE_MESSAGE').waitFor()
await page.evaluate(()=>window.deny=true)
await page.getByText('接受邀請',{exact:true}).click()
await page.getByText(/目前帳號找不到/).waitFor()
assert.equal(await page.evaluate(()=>window.writes??0),0)
assert.equal(await page.getByText(/PRIVATE_/).count(),0,'stale invitation visible after denial')
await open(link)
await page.getByText('PRIVATE_MESSAGE').waitFor()
await page.evaluate(()=>window.denyAccept=true)
await page.getByText('接受邀請',{exact:true}).click()
await page.getByText(/目前帳號找不到/).waitFor()
assert.equal(await page.evaluate(()=>window.writes),1)
assert.equal(await page.getByText(/PRIVATE_/).count(),0)
console.log('INVITE_UI_PASS')
}finally{await browser.close()}
