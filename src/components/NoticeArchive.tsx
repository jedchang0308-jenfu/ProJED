import { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { OptionalIconReinstallDetails } from './OptionalIconReinstallGuide';
import { SystemNoticeDetailsDialog } from './SystemNoticeDetailsDialog';

export function CalendarGuide({ calendar }: {calendar: () => void}) {
  return <div className="space-y-3">
    <p>如果仍在使用舊版訂閱連結，行事曆可能看不到新任務。已能正常更新的人不必重設。</p>
    <ol className="list-decimal space-y-2 pl-5">
      <li>在「設定 → 行事曆訂閱」新增訂閱，選好看板、任務與日期，按「建立訂閱並複製連結」。請勿分享私人連結。</li>
      <li>在電腦版 Google 日曆，按「其他日曆」旁的 ＋，選「加入日曆網址」，貼上連結並新增。</li>
      <li>同步可能需要一些時間。確認符合條件的新任務已出現，再從外部日曆移除舊訂閱。</li>
    </ol>
    <button type="button" className="min-h-11 rounded-md bg-primary-600 px-4 font-semibold text-white hover:bg-primary-700" onClick={calendar}>前往行事曆訂閱</button>
  </div>;
}

const SYSTEM_NOTICES = [
  {
    id: 'calendar-transition',
    date: '2026-12-30',
    title: '行事曆訂閱與舊連結設定',
    message: '現在可以只選部分看板建立訂閱。舊連結沒有更新時，請查看設定教學。',
    details: null,
  },
  {
    id: 'optional-icon-reinstall-20260929',
    date: '2026-09-29',
    title: '手機 App 新圖示：可自行選擇更換',
    message: '網站圖示已更新，手機 App 可能仍顯示舊圖示。舊圖示可繼續使用；換圖是自願的。',
    details: <OptionalIconReinstallDetails />,
  },
] as const;

export function NoticeArchive({ calendar, guide, setGuide }: {calendar: () => void; guide: boolean; setGuide: (value: boolean) => void}) {
  const [selection, setSelectedNotice] = useState<(typeof SYSTEM_NOTICES)[number] | null>(null);
  const selectedNotice = guide ? SYSTEM_NOTICES[0] : selection;
  const closeNoticeDetails = useCallback(() => { setGuide(false); setSelectedNotice(null); }, [setGuide]);
  return <section>
    <h3 className="px-4 pt-4 text-sm font-semibold text-slate-600">公告與更新說明</h3>
    <ul className="divide-y divide-slate-100">
      {SYSTEM_NOTICES.map((notice) => (
        <li key={notice.id}>
          <button
            type="button"
            className="group flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-700"
            aria-haspopup="dialog"
            data-system-notice={notice.id}
            data-system-notice-item="true"
            onClick={() => setSelectedNotice(notice)}
          >
            <span className="min-w-0 flex-1 font-medium text-slate-800 group-hover:underline group-focus-visible:underline">{notice.title}</span>
            <time className="shrink-0 text-xs text-slate-500" dateTime={notice.date}>{notice.date.slice(5).replace('-', '/')}</time>
            <ChevronRight size={18} className="shrink-0 text-slate-600 transition-transform group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
    {selectedNotice && createPortal(
        <SystemNoticeDetailsDialog
          date={selectedNotice.date}
          title={selectedNotice.title}
          onClose={closeNoticeDetails}
        >
          <p className="mb-3 text-slate-600">{selectedNotice.message}</p>
          {selectedNotice.details ?? <CalendarGuide calendar={() => { closeNoticeDetails(); calendar(); }} />}
        </SystemNoticeDetailsDialog>, document.body
    )}
  </section>;
}
