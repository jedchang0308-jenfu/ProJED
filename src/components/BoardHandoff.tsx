import { useCallback, useEffect, useState } from 'react';
import { httpApiClient } from '../services/httpApi/backend';
import { writesPaused, watchWrites } from '../services/httpApi/serviceAvailability';
import useAuthStore from '../store/useAuthStore';
import type { BoardMember } from '../types';

type Pending = { id:string; recipientId:string; keepAccess:boolean };
type Props = { workspaceId:string; boardId:string; members:BoardMember[] };

export function BoardHandoff({workspaceId,boardId,members}:Props) {
  const user=useAuthStore(s=>s.user);
  const accountId=user?.uid;
  const contextId=user && 'authContextId' in user ? user.authContextId : null;
  const [pending,setPending]=useState<Pending|null>(null);
  const [eligible,setEligible]=useState<string[]>([]);
  const [expanded,setExpanded]=useState(false);
  const [recipientId,choose]=useState('');
  const [keepAccess,keep]=useState(true);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [paused,pause]=useState(writesPaused);
  const candidates=members.filter(m=>m.role!=='owner' && m.userId!==accountId && (pending || eligible.includes(m.userId)));
  const request=useCallback(async <T,>(body:Record<string,unknown>,signal:AbortSignal)=>{
    if(!accountId || typeof contextId!=='string' || !contextId || writesPaused()) throw Error('Unavailable');
    return httpApiClient.request<{data:T}>('/api/v1/board-handoffs',{
      method:'POST',body,signal,expectedActor:{accountId,contextId}
    });
  },[accountId,contextId]);
  const load=useCallback(async(signal:AbortSignal)=>{
    setBusy(true);
    try {
      const {data}=await request<{pending:Pending|null;eligible:string[]}>({action:'pending',workspaceId,boardId},signal);
      if(!signal.aborted){setPending(data?.pending??null);setEligible(data?.eligible??[]);setError('');}
    } catch {
      if(!signal.aborted)setError('無法確認移交狀態，請重新整理。');
    } finally { if(!signal.aborted)setBusy(false); }
  },[request,workspaceId,boardId]);
  useEffect(()=>watchWrites(()=>pause(writesPaused())),[]);
  useEffect(()=>{
    if(paused)return;
    const controller=new AbortController();
    void load(controller.signal);
    return ()=>controller.abort();
  },[load,paused,members]);
  async function send() {
    if(busy||paused)return;
    setBusy(true);
    try {
      const {data}=await request<Pending>(pending?{action:'cancel',id:pending.id}:
        {action:'offer',workspaceId,boardId,recipientId,keepAccess},AbortSignal.timeout(30000));
      if(pending) await load(AbortSignal.timeout(30000));
      else setPending(data);
      setExpanded(false);
      choose('');
      keep(true);
      setError('');
    } catch {
      setError('無法確認結果，請重新整理。接收人須為有權限的站內成員。');
    } finally {setBusy(false);}
  }
  const label=(member:BoardMember)=>member.profile?.displayName || member.profile?.email || member.userId;
  const recipient=candidates.find(m=>m.userId===pending?.recipientId);
  const disabled=busy||paused;
  return <div className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">
    {error ? <div role="status">{error} <button type="button" disabled={disabled} className="text-primary-700" onClick={()=>void load(AbortSignal.timeout(30000))}>重新整理</button></div>
      : pending ? <div className="space-y-2">
        <p>等待{recipient?' '+label(recipient)+' ':'對方'}接受看板所有權</p>
        <p className="text-xs text-slate-500">{pending.keepAccess?'完成後你將成為協作者':'完成後你將退出看板'}</p>
        <button type="button" className="text-primary-700 disabled:opacity-50" disabled={disabled} onClick={send}>取消移交</button>
      </div> : !expanded ? <button type="button" className="font-medium text-primary-700 disabled:opacity-50"
        disabled={disabled} onClick={()=>setExpanded(true)}>移交看板所有權</button>
      : <fieldset disabled={disabled} className="space-y-3">
        <legend className="font-semibold">移交看板所有權</legend>
        <label className="block">新擁有者
          <select className="mt-1 w-full rounded border border-slate-300 bg-white p-2" value={recipientId}
            onChange={e=>choose(e.target.value)}>
            <option value="">{candidates.length?'選擇現有成員':'目前沒有符合資格的站內成員'}</option>
            {candidates.map(m=><option key={m.userId} value={m.userId}>{label(m)}{m.profile?.displayName && m.profile.email?' · '+m.profile.email:''}</option>)}
          </select>
        </label>
        <p>對方接受後</p>
        <label className="flex gap-2"><input type="radio" checked={keepAccess} onChange={()=>keep(true)}/>保留我的協作權限</label>
        <label className="flex gap-2"><input type="radio" checked={!keepAccess} onChange={()=>keep(false)}/>退出此看板</label>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={()=>{setExpanded(false);choose('');keep(true);}}>取消</button>
          <button type="button" className="rounded bg-primary px-3 py-2 text-white disabled:opacity-50"
            disabled={!candidates.some(m=>m.userId===recipientId)} onClick={send}>發送移交邀請</button>
        </div>
      </fieldset>}
  </div>;
}
