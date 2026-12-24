import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { httpApiClient, httpSessionService } from '../services/httpApi/backend'
import { HttpApiError } from '../services/httpApi/httpApiClient'
import useAuthStore from '../store/useAuthStore'
import { afterTaskDetailsSave } from './taskDetailsNavigation'
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard'

import { SystemNoticeDetailsDialog } from './SystemNoticeDetailsDialog'
import { ChevronRight, Mail } from 'lucide-react'

type Invitation = {created:string;id:string; sender:string|null; title:string|null; external:boolean; role:string; expires:string}
type Result = {recipientEmail?:string;message?:string|null;status:string; workspaceId:string; boardId:string}
type Guard = {accountId:string; contextId:string}

export const InvitationContext = createContext<ReturnType<typeof useReceivedInvites>|null>(null)

export function useReceivedInvites() {
  const user = useAuthStore(s=>s.user)
  const actor = useRef<Guard|null>(null)
  const [items,setItems] = useState<Invitation[]>([])
  const [selected,select] = useState<Invitation|null>(null)
  const [letter,setLetter] = useState<Result|null>(null)
  const [detailError,setDetailError] = useState(false)
  const close = useCallback(()=>{select(null); setLetter(null); setDetailError(false)},[])
  const [error,setError] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [waiting,setWaiting] = useState<string[]>([])
  const [retry,setRetry] = useState('')
  const [destination,setDestination] = useState<Result|null>(null)
  const running = useRef(false)
  const seq = useRef(0)
  const guardDraft = useRecordDraftGuard()
  const current = useCallback(()=>{
    const u = useAuthStore.getState().user
    return !!u && u.uid===actor.current?.accountId && 'authContextId' in u && u.authContextId===actor.current?.contextId
  },[])
  const post = useCallback(<T,>(operation:string, id?:string) => {
    if (!current() || !actor.current) throw Error('Changed account')
    return httpApiClient.request<{data:T;externalNotificationPending?:boolean}>('/api/v1/invites:'+operation,{
      method:'POST', body:id?{id}:{}, expectedActor:actor.current, signal:AbortSignal.timeout(30000)
    })
  },[current])
  const reload = useCallback(async()=>{
    if (!current() || document.hidden || running.current) return
    const ticket=++seq.current
    try {
      const {data}=await post<Invitation[]>('inbox')
      if (!current() || ticket!==seq.current) return
      setItems(data)
      setError(false)
    } catch {
      if (current() && ticket===seq.current) {
        setItems([])
        setError(true)
      }
    }
  },[current,post])
  useEffect(()=>{
    if (!user || !('authContextId' in user) || typeof user.authContextId!=='string' || !user.authContextId) return
    actor.current={accountId:user.uid,contextId:user.authContextId}
    const timer=setInterval(reload,60000)
    document.addEventListener('visibilitychange',reload)
    window.addEventListener('focus',reload)
    void reload()
    return ()=>{
      actor.current=null
      clearInterval(timer)
      document.removeEventListener('visibilitychange',reload)
      window.removeEventListener('focus',reload)
    }
  },[user,reload])

  useEffect(()=>{
    if (!selected) return
    let live=true
    void post<Result>('lookup',selected.id).then(({data})=>{
      if(live && current()) setLetter(data)
    }).catch(()=>{if(live && current()) setDetailError(true)})
    return ()=>{live=false}
  },[selected,current,post])

  function enter(target:Result) {
    afterTaskDetailsSave(()=>void guardDraft(async()=>{
      if (!current()) return
      const params=new URLSearchParams({invitedWorkspace:target.workspaceId,invitedBoard:target.boardId})
      try {
        const remember=!!user && 'rememberedDevice' in user && user.rememberedDevice===true
        const url=await httpSessionService.startLogin('main','/?'+params,AbortSignal.timeout(30000),remember,false)
        if(current()) window.location.assign(url)
      } catch { if(current()) setNotice('已加入，暫時無法更新權限。請重試開啟看板。') }
    }))
  }
  async function act(id:string,decline:boolean) {
    if (running.current || !current()) return
    if (decline && retry!==id && !window.confirm('婉拒後，原邀請連結將失效。確定婉拒？')) return
    ++seq.current
    running.current=true
    setBusy(true)
    setNotice('')
    try {
      if (decline) {
        const result=await post<null>('decline',id)
        if (!current()) return
        setRetry(result.externalNotificationPending?id:'')
        setNotice(result.externalNotificationPending?'已婉拒，審核撤回通知尚未送達。':'已婉拒邀請。')
      } else {
        let data:Result
        try { data=(await post<Result>('join',id)).data }
        catch (e) {
          if (e instanceof HttpApiError && e.code==='EXTERNAL_APPROVAL_PENDING') {
            if(current()) setWaiting(old=>[...new Set([...old,id])])
            return
          }
          data=(await post<Result>('lookup',id)).data
          if (data.status!=='accepted') throw e
        }
        if (!current()) return
        if(data.status!=='accepted') throw Error('Incomplete acceptance')
        setDestination(data)
        setNotice('已加入，正在準備更新看板權限。')
        enter(data)
      }
      close()
      setItems(old=>old.filter(row=>row.id!==id))
    } catch (e) {
      if (!current()) return
      if (decline) setRetry(e instanceof HttpApiError && [400,403,404,409].includes(e.status)?'':id)
      setNotice(e instanceof HttpApiError && e.status===403?'請確認受邀帳號及外部協作資格。':'未能確認結果，請重新整理邀請。')
    } finally {
      running.current=false
      setBusy(false)
      void reload()
    }
  }


  const rows=items.filter(i=>Number(i.expires)>Date.now())
  const active=selected && rows.some(row=>row.id===selected.id)
  useEffect(()=>{
    if (selected && !active) close()
  },[selected,active,close])
  const feedback=notice && <div role="status" className="px-4 py-3 text-sm text-slate-700">{notice}</div>
  function show(i:Invitation) {
    setNotice('')
    setDetailError(false)
    setLetter(null)
    select(i)
  }
  const count=rows.length
  const envelope=count>0 && <button type="button" data-inbox-envelope
    className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-teal-800 hover:bg-teal-50 focus-visible:ring-2 focus-visible:ring-teal-700 sm:h-10 sm:w-10"
    title="開啟看板邀請" aria-label={'開啟看板邀請，共 '+count+' 封'} aria-haspopup="dialog"
    onClick={()=>show(rows.find(i=>!waiting.includes(i.id))??rows[0]!)}>
    <Mail size={21} aria-hidden="true"/>
    <span aria-hidden="true" className="absolute right-0 top-0 rounded-full bg-teal-700 px-1 text-[10px] font-bold leading-4 text-white">{count>9?'9+':count}</span>
  </button>
  const content=<>{!selected && feedback}
    {error && <button type="button" className="p-4 text-sm text-red-700" onClick={reload}>無法更新邀請，點此重試</button>}
    {destination && <button type="button" className="px-4 pb-3 text-teal-700" onClick={()=>enter(destination)}>更新權限並開啟看板</button>}
    {retry && <button type="button" className="p-4 text-teal-700" disabled={busy} onClick={()=>act(retry,true)}>重試婉拒及撤回通知</button>}
    <ul className="divide-y divide-slate-100">
    {rows.map(i=><li key={i.id}>
      <button type="button" data-invitation-notice aria-haspopup="dialog" disabled={busy}
        className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-4 text-left text-sm hover:bg-slate-50"
        onClick={()=>show(i)}>
        <span className="shrink-0 rounded bg-teal-50 px-2 py-1 text-xs font-bold text-teal-800">邀請</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{i.sender || 'ProJet 使用者'} 邀請您加入{i.title?'「'+i.title+'」':'看板'}</span>
        <time className="shrink-0 text-xs tabular-nums text-slate-500">{new Date(Number(i.created)).toLocaleDateString('zh-TW',{month:'numeric',day:'numeric'})}</time>
        <ChevronRight className="shrink-0 text-slate-400" size={16}/>
      </button>
    </li>)}
    </ul>
  </>
  const dialog=selected && active && <SystemNoticeDetailsDialog date={new Date(Number(selected.created)).toLocaleDateString('zh-TW')}
      title={selected.title|| (selected.external?'外部協作邀請':'看板邀請')} onClose={close}>
      {active && count>1 && <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
        <span>第 {rows.findIndex(i=>i.id===selected.id)+1} 封，共 {count} 封</span>
        <button type="button" className="min-h-9 font-bold text-teal-700" disabled={busy}
          onClick={()=>show(rows[(rows.findIndex(i=>i.id===selected.id)+1)%count]!)}>下一封 →</button>
      </div>}
      {!active || (letter && letter.status!=='pending') ? <p>這封邀請已處理或失效。</p> :
        detailError ? <p>無法讀取邀請，請確認帳號或稍後重試。</p> : !letter ? <p>正在讀取邀請…</p> : <>
        <p className="break-words"><b>{selected.sender || 'ProJet 使用者'}</b> 邀請您以「{selected.role==='admin'?'系統管理員':selected.role==='project_manager'?'專案負責人':selected.role==='viewer'?'檢視者':'成員'}」身分加入看板。</p>
        {letter.recipientEmail && <p className="mt-2 break-words text-sm">受邀帳號已確認：<bdi>{letter.recipientEmail}</bdi></p>}
        {letter.message && <p data-invitation-letter className="my-4 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-base leading-7 text-slate-800" dir="auto">{letter.message}</p>}
        <p className="mt-4 text-xs text-slate-500">有效期限 {new Date(Number(selected.expires)).toLocaleString('zh-TW')}</p>
        {selected.external && <p className="mt-2 text-amber-800">{waiting.includes(selected.id)?'已確認接受意願，等待 OrgMaster 核准。核准後請回到這封邀請加入看板。':'請按「接受邀請」。本人接受且 OrgMaster 核准後才能加入。'}</p>}
        {feedback}
        <div className="mt-5 flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button type="button" disabled={busy} className="min-h-11 rounded-md border border-slate-200 px-5" onClick={()=>act(selected.id,true)}>婉拒</button>
          <button type="button" disabled={busy} className="min-h-11 rounded-md bg-teal-700 px-5 font-semibold text-white" onClick={()=>act(selected.id,false)}>{waiting.includes(selected.id)?'核准後加入':'接受邀請'}</button>
        </div>
      </>}
    </SystemNoticeDetailsDialog>
  return {count,content,envelope,dialog,reload}
}
