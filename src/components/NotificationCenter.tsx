import { Bell, ChevronRight, X } from 'lucide-react';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { InvitationContext } from './useReceivedInvites';
import { NoticeArchive } from './NoticeArchive';
import { CalendarNoticeContext } from './useCalendarNotice';
import { getCollapsedNotice, subscribeServiceNotice, watchWrites, writesPaused } from '../services/httpApi/serviceAvailability';
import { getPwaCheckPresentation } from '../services/pwaUpdatePresentation';
import { applyPwaUpdate, getPwaUpdateState, subscribePwaUpdateState } from '../services/pwaUpdateService';
import useBoardStore from '../store/useBoardStore';
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard';
import { afterTaskDetailsSave } from './taskDetailsNavigation';

function useUpdate() {
  const [state, setState] = useState(getPwaUpdateState);
  useEffect(() => subscribePwaUpdateState(setState), []);
  const presentation = getPwaCheckPresentation(state, {pending: false, result: null});
  return {state, presentation};
}

export function Notifications({ calendar, close }: {calendar: () => void; close?: () => void}) {
  const inbox = useContext(InvitationContext);
  const reminder = useContext(CalendarNoticeContext);
  const service = useSyncExternalStore(subscribeServiceNotice, getCollapsedNotice);
  const paused = useSyncExternalStore(watchWrites, writesPaused);
  const { state, presentation } = useUpdate();
  const reload = inbox?.reload;
  const check = reminder?.check;
  useEffect(() => { void reload?.(); void check?.(); }, [reload, check]);
  const [guide, setGuide] = useState(false);
  const target = state.targetVersion || state.latestVersion;
  return <div className="divide-y divide-slate-200 bg-white text-sm leading-6 text-slate-800">
    {inbox?.content}
    {presentation.showUpdate && target && <section className="px-4 py-3">
      <h3 className="font-bold">ProJet 有新版本</h3>
      <p className="text-slate-600">更新會重新載入畫面，請先儲存工作。</p>
      <div className="flex flex-wrap gap-2 pt-2">
        <button type="button" className="min-h-11 rounded-md bg-primary-600 hover:bg-primary-700 px-4 font-semibold text-white disabled:opacity-60"
          disabled={paused || state.localUpdateBusy}
          onClick={() => void applyPwaUpdate(target).catch(() => { /* service owns recovery feedback */ })}>立即更新</button>
        {close && <button type="button" className="min-h-11 px-3 text-slate-600" onClick={close}>先繼續工作</button>}
      </div>
      <p role="status">{paused ? '服務恢復後再更新。' : presentation.statusMessage}</p>
    </section>}
    {reminder?.pending && <section className="px-4 py-3">
      <h3 className="font-bold">行事曆訂閱需要重新設定</h3>
      <p className="text-slate-600">舊連結可能看不到新任務。請確認訂閱是否正常。</p>
      <button type="button" aria-haspopup="dialog" onClick={() => setGuide(true)}
        className="flex min-h-11 items-center gap-1 font-semibold text-primary-700 hover:underline">
        查看設定教學<ChevronRight size={16} className="text-slate-600" aria-hidden="true"/>
      </button>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-md bg-primary-600 px-4 font-semibold text-white hover:bg-primary-700" onClick={calendar}>前往設定</button>
        <button type="button" className="min-h-11 px-3 text-slate-600 disabled:opacity-60" disabled={paused || reminder.busy || reminder.failed}
          onClick={reminder.confirm}>已確認正常</button>
      </div>
    </section>}
    {reminder?.failed && <button type="button" className="min-h-11 px-4 text-red-700" onClick={reminder.check}>未能確認行事曆提醒，點此重查</button>}
    {service && <section className="px-4 py-3"><h3 className="font-bold">服務狀態</h3><p className="text-amber-800">{service}</p></section>}
    <NoticeArchive calendar={calendar} guide={guide} setGuide={setGuide}/>
  </div>;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const guard = useRecordDraftGuard();
  const inbox = useContext(InvitationContext);
  const calendarNotice = useContext(CalendarNoticeContext);
  const { presentation } = useUpdate();
  const count = (inbox?.count ?? 0) + Number(presentation.showBadge) + Number(!!calendarNotice?.pending);
  const close = () => { setOpen(false); trigger.current?.focus({preventScroll: true}); };
  useEffect(() => {
    if (!open) return;
    panel.current?.focus({preventScroll:true});
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('[data-system-notice-dialog]')) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const outside = (event: Event) => {
      const node = event.target;
      if (!(node instanceof Node) || document.querySelector('[data-system-notice-dialog]')) return;
      if (!panel.current?.contains(node) && !trigger.current?.contains(node)) setOpen(false);
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  const calendar = () => {
    close();
    afterTaskDetailsSave(() => void guard(() => {
      const board = useBoardStore.getState();
      board.setView('calendar_subscriptions');
      board.setSidebarOpen(false);
    }));
  };
  return <>
    <button ref={trigger} type="button" data-notification-bell="true" aria-expanded={open}
      aria-label={count ? '通知中心，' + count + ' 件需要處理' : '通知中心'} title="通知中心"
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-primary-700"
      onClick={() => setOpen(!open)}>
      <Bell size={19} aria-hidden="true"/>
      {count > 0 && <span data-notification-count="true" aria-hidden="true"
        className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary-700 px-1 text-[11px] font-bold text-white">
        {count > 9 ? '9+' : count}
      </span>}
    </button>
    {open && createPortal(<div ref={panel} tabIndex={-1} role="region" aria-label="通知中心" data-notification-panel="true"
      className="fixed z-[9900] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl outline-none [overflow-wrap:anywhere]"
      style={{right:'calc(var(--safe-right, 0px) + 8px)',top:'calc(var(--view-top, 0px) + var(--safe-top, 0px) + 46px)',
        width:'min(400px, var(--usable-width, 100vw) - 16px)',maxHeight:'calc(var(--usable-height, 100dvh) - 54px)'}}>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white pl-4 pr-1">
        <h2 className="font-bold">通知中心</h2>
        <button type="button" aria-label="關閉通知中心" className="grid h-11 w-11 place-items-center" onClick={close}><X size={18}/></button>
      </div>
      <Notifications calendar={calendar} close={close}/>
    </div>, document.body)}
  </>;
}
