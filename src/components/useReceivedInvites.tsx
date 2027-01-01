import { useSyncExternalStore, createContext, useCallback, useEffect, useRef, useState } from 'react'
import { httpApiClient, httpSessionService } from '../services/httpApi/backend'
import { HttpApiError } from '../services/httpApi/httpApiClient'
import useAuthStore from '../store/useAuthStore'
import { afterTaskDetailsSave } from './taskDetailsNavigation'
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard'

import { watchWrites, writesPaused } from '../services/httpApi/serviceAvailability'
import { SystemNoticeDetailsDialog } from './SystemNoticeDetailsDialog'
import { ChevronRight } from 'lucide-react'

type Handoff = { id:string; title:string; sender:string|null; keepAccess:boolean; workspaceId:string; boardId:string }
type Invitation = {created:string;id:string; sender:string|null; title:string|null; external:boolean; role:string; expires:string;approval?:'PENDING'|'ACTIVE'}
type Result = {recipientEmail?:string;message?:string|null;status:string; workspaceId:string; boardId:string}
type Guard = {accountId:string; contextId:string}

export const InvitationContext = createContext<ReturnType<typeof useReceivedInvites>|null>(null)

function InvitationGroup({ rows, render }: { rows: Invitation[]; render: (item: Invitation) => React.ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const limit = 2
  return <section aria-label="看板邀請">
    <div className="flex min-h-11 items-center justify-between px-4">
      <h3 className="font-bold">看板邀請</h3>
      {rows.length > limit && <button type="button" aria-expanded={expanded}
        className="min-h-11 font-semibold text-primary-700 hover:underline"
        onClick={() => setExpanded(value => !value)}>
        {expanded ? '收合邀請' : '查看全部 '+rows.length+' 封邀請'}
      </button>}
    </div>
    <ul className="divide-y divide-slate-100">
      {(expanded ? rows : rows.slice(0, limit)).map(render)}
    </ul>
  </section>
}

export function useReceivedInvites() {
  const paused = useSyncExternalStore(watchWrites, writesPaused)
  const user = useAuthStore(s=>s.user)
  const actor = useRef<Guard|null>(null)
  const [handoffs,setHandoffs]=useState<Handoff[]>([])
  const [items,setItems] = useState<Invitation[]>([])
  const [selected,select] = useState<Invitation|null>(null)
  const [letter,setLetter] = useState<Result|null>(null)
  const [detailError,setDetailError] = useState(false)
  const [confirming,setConfirming] = useState(false)
  const close = useCallback(()=>{select(null); setLetter(null); setDetailError(false); setConfirming(false)},[])
  const [error,setError] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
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
    return httpApiClient.request<{data:T;handoffs?:Handoff[];externalNotificationPending?:boolean}>('/api/v1/invites:'+operation,{
      method:'POST', body:id?{id}:{}, expectedActor:actor.current, signal:AbortSignal.timeout(30000)
    })
  },[current])
  const reload = useCallback(async()=>{
    if (!current() || document.hidden || writesPaused() || running.current) return
    const ticket=++seq.current
    try {
      const {data,handoffs:incoming}=await post<Invitation[]>('inbox')
      if (!current() || ticket!==seq.current) return
      setHandoffs(incoming??[])
      setItems(Array.from(new Map(data.map(row=>[row.id,row])).values()))
      setError(false)
    } catch (failure) {
      if (current() && ticket===seq.current) {
        if (failure instanceof HttpApiError && [401,403,404].includes(failure.status)) {
          setHandoffs([])
          setItems([])
          setNotice('')
          setDestination(null)
          setRetry('')
        }
        close()
        setError(true)
      }
    }
  },[current,post,close])
  useEffect(()=>{
    if (!user || !('authContextId' in user) || typeof user.authContextId!=='string' || !user.authContextId) return
    actor.current={accountId:user.uid,contextId:user.authContextId}
    const stopWatching=watchWrites(reload)
    const timer=setInterval(reload,60000)
    document.addEventListener('visibilitychange',reload)
    window.addEventListener('focus',reload)
    void reload()
    return ()=>{
      ++seq.current
      actor.current=null
      stopWatching()
      clearInterval(timer)
      document.removeEventListener('visibilitychange',reload)
      window.removeEventListener('focus',reload)
    }
  },[user,reload])

  useEffect(()=>{
    if(!items.length)return
    const firstExpiry = Math.min(...items.map(row=>Number(row.expires)))
    const timer = window.setTimeout(()=>{
      setItems(old=>old.filter(row=>Number(row.expires)>Date.now()))
    },Math.min(Math.max(firstExpiry-Date.now(),0),2147483647))
    return ()=>window.clearTimeout(timer)
  },[items])

  useEffect(()=>{
    if (!selected) return
    let live=true
    void post<Result>('lookup',selected.id).then(({data})=>{
      if(!live || !current())return
      if(data.status!=='pending'){
        setItems(old=>old.filter(row=>row.id!==selected.id))
        void reload()
      }else setLetter(data)
    }).catch(failure=>{
      if(!live || !current())return
      if(failure instanceof HttpApiError && [401,403,404].includes(failure.status)){
        setItems(old=>old.filter(row=>row.id!==selected.id))
        void reload()
      }else setDetailError(true)
    })
    return ()=>{live=false}
  },[selected,current,post,reload])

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
    if (writesPaused() || running.current || !current() || error) return
    if (retry!==id && !items.some(row=>row.id===id && Number(row.expires)>Date.now())) return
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
            if(current()) setItems(old=>old.map(row=>row.id===id?{...row,approval:'PENDING'}:row))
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
      if (decline && retry!==id) {
        // A failed response may follow a committed withdrawal. Read back
        // before offering another attempt. Never resend on an unknown result.
        const state=await post<Result>('lookup',id).catch(()=>null)
        if(!current())return
        if(state?.data.status==='revoked'){
          setItems(old=>old.filter(row=>row.id!==id))
          close()
          setNotice('邀請已撤回。')
          return
        }
      }
      setNotice(e instanceof HttpApiError && e.status===403?'請確認受邀帳號及外部協作資格。':'未能確認結果，請重新整理邀請。')
    } finally {
      running.current=false
      setBusy(false)
      void reload()
    }
  }


  const rows=items.filter(i=>Number(i.expires)>Date.now())
    .sort((a,b)=>Number(a.approval==='PENDING')-Number(b.approval==='PENDING') || Number(a.expires)-Number(b.expires))
  const active=selected && rows.find(row=>row.id===selected.id)
  useEffect(()=>{
    if (selected && !active) close()
  },[selected,active,close])
  const feedback=notice && <div role="status" className="px-4 py-3 text-sm text-slate-700">{notice}</div>
  function show(i:Invitation) {
    setConfirming(false)
    setNotice('')
    setDetailError(false)
    setLetter(null)
    select(i)
  }
  async function decideHandoff(item:Handoff,action:'accept'|'decline') {
    if(!actor.current || running.current || writesPaused() || !current() || error)return
    const expectedActor=actor.current
    ++seq.current
    running.current=true
    setBusy(true)
    try {
      await httpApiClient.request('/api/v1/board-handoffs',{
        method:'POST',body:{action,id:item.id},expectedActor,signal:AbortSignal.timeout(30000)
      })
      if(!current() || actor.current!==expectedActor)return
      setHandoffs(old=>old.filter(h=>h.id!==item.id))
      if(action==='accept') {
        const target={...item,status:'accepted'}
        setNotice('已接任看板擁有者，正在更新權限。')
        setDestination(target)
        enter(target)
      } else setNotice('已拒絕移交，原擁有者維持不變。')
    } catch {
      if(current() && actor.current===expectedActor)setNotice('無法確認移交結果，請重新整理邀請或重新登入查看。')
    } finally {
      running.current=false
      setBusy(false)
      void reload()
    }
  }
  const count=handoffs.length+rows.filter(row=>row.approval!=='PENDING').length
  const content=<>{!selected && feedback}
    {!error && handoffs.map(item=><section key={item.id} className="space-y-2 border-b border-slate-100 px-4 py-3 text-sm">
      <h3 className="font-semibold text-slate-900">看板所有權移交</h3>
      <p className="break-words">{item.sender||'目前擁有者'} 邀請你接任「{item.title}」的擁有者。</p>
      <p className="text-xs text-slate-500">接受後，原擁有者將{item.keepAccess?'保留協作權限':'退出看板'}。</p>
      <div className="flex justify-end gap-4">
        <button type="button" disabled={paused||busy} onClick={()=>void decideHandoff(item,'decline')}>拒絕</button>
        <button type="button" disabled={paused||busy} className="rounded bg-primary px-3 py-2 text-white" onClick={()=>void decideHandoff(item,'accept')}>接受移交</button>
      </div>
    </section>)}
    {error && <button type="button" className="p-4 text-sm text-red-700" onClick={reload}>無法更新邀請，點此重試</button>}
    {destination && <button type="button" className="px-4 pb-3 text-primary-700" onClick={()=>enter(destination)}>更新權限並開啟看板</button>}
    {retry && <button type="button" className="p-4 text-primary-700" disabled={paused||busy||error} onClick={()=>act(retry,true)}>重試婉拒及撤回通知</button>}
    {!error && rows.length>0 && <InvitationGroup key={rows.length>2?"many":"few"} rows={rows} render={i=><li key={i.id}>
      <button type="button" data-invitation-notice aria-haspopup="dialog" disabled={paused||busy}
        className="group flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-slate-50"
        onClick={()=>show(i)}>
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="block font-bold text-slate-800">{i.title || '未命名看板'}{i.approval==='PENDING' && ' · 等候核准'}</span>
          <span className="text-slate-600">{i.sender || 'ProJet 使用者'} 邀請您加入</span>
          <span className="ml-2 inline-block font-semibold text-primary-700 group-hover:underline">查看邀請</span>
        </span>
        <time className="shrink-0 text-xs tabular-nums text-slate-500">{new Date(Number(i.created)).toLocaleDateString('zh-TW',{month:'numeric',day:'numeric'})}</time>
        <ChevronRight className="shrink-0 text-slate-600" size={16}/>
      </button>
    </li>} />}
  </>
  const dialog=selected && active && <SystemNoticeDetailsDialog date={new Date(Number(selected.created)).toLocaleDateString('zh-TW')}
      title={selected.title|| (selected.external?'外部協作邀請':'看板邀請')} onClose={close}>
      {active && rows.length>1 && <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
        <span>第 {rows.findIndex(i=>i.id===selected.id)+1} 封，共 {rows.length} 封</span>
        <button type="button" className="min-h-9 font-bold text-primary-700" disabled={busy}
          onClick={()=>show(rows[(rows.findIndex(i=>i.id===selected.id)+1)%rows.length]!)}>下一封</button>
      </div>}
      {!active || (letter && letter.status!=='pending') ? <p>這封邀請已處理或失效。</p> :
        detailError ? <p>無法讀取邀請，請確認帳號或稍後重試。</p> : !letter ? <p>正在讀取邀請…</p> : <>
        <p className="break-words"><b>{selected.sender || 'ProJet 使用者'}</b> 邀請您以「{selected.role==='admin'?'系統管理員':selected.role==='project_manager'?'專案負責人':selected.role==='viewer'?'檢視者':'成員'}」身分加入看板。</p>
        {letter.recipientEmail && <p className="mt-2 break-words text-sm">受邀帳號已確認：<bdi>{letter.recipientEmail}</bdi></p>}
        {letter.message && <p data-invitation-letter className="my-4 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-base leading-7 text-slate-800" dir="auto">{letter.message}</p>}
        <p className="mt-4 text-xs text-slate-500">有效期限 {new Date(Number(selected.expires)).toLocaleString('zh-TW')}</p>
        {selected.external && <p className="mt-2 text-amber-800">{active.approval==='PENDING'?'已確認接受意願，等待管理員核准。':active.approval==='ACTIVE'?'管理員已核准，可以加入看板。':'接受邀請後，需經管理員核准才能加入。'}</p>}
        {feedback}
        {confirming && <p role="alert" className="mt-4 text-red-700">婉拒後，原邀請連結將失效。</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          {confirming ? <>
            <button type="button" disabled={busy} className="min-h-11 px-3" onClick={()=>setConfirming(false)}>取消</button>
            <button type="button" disabled={paused||busy} className="min-h-11 rounded-md bg-red-700 px-3 text-white" onClick={()=>act(selected.id,true)}>確定婉拒</button>
          </> : <>
            <button type="button" disabled={busy} className="min-h-11 px-3" onClick={()=>setConfirming(true)}>婉拒</button>
            <button type="button" disabled={busy} className="min-h-11 px-3" onClick={close}>稍後處理</button>
            {active.approval!=='PENDING' && <button type="button" disabled={paused||busy} className="min-h-11 rounded-md bg-primary-600 hover:bg-primary-700 px-3 font-semibold text-white" onClick={()=>act(selected.id,false)}>{active.approval==='ACTIVE'?'加入看板':'接受邀請'}</button>}
          </>}
        </div>
      </>}
    </SystemNoticeDetailsDialog>
  return {count,content,dialog,reload}
}
