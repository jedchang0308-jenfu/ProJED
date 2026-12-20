import { useState } from 'react';
import { toast } from '../store/useToastStore';
import { Plus } from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import useAuthStore from '../store/useAuthStore';
import { useMemberStore } from '../store/useMemberStore';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import { isHttpBackend } from '../services/dataBackend';
import useDialogStore from '../store/useDialogStore';
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard';
import { afterTaskDetailsSave } from './taskDetailsNavigation';

export function AddBoardButton({ primary = false }: { primary?: boolean }) {
  const status = useBoardStore(s => s.workspaceLoadStatus);
  const loadedFor = useBoardStore(s => s.workspaceLoadAccountId);
  const [busy, setBusy] = useState(false);
  const workspaces = useBoardStore(s => s.workspaces);
  const userId = useAuthStore(s => s.user?.uid);
  const access = useMemberStore(s => s.currentBoardAccess);
  const members = useMemberStore(s => s.workspaceMembers);
  const { canCreateBoard } = useBoardPermissions();
  const guard = useRecordDraftGuard();
  const [choosing, setChoosing] = useState(false);
  const targets = workspaces.filter(ws => {
    if (isHttpBackend) return ws.sessionCapabilities?.includes('create_board');
    if (userId && ws.ownerId === userId) return true;
    if (access?.workspaceId === ws.id && canCreateBoard) return true;
    const role = access?.workspaceId === ws.id ? access.workspaceRole :
      members.find(m => m.workspaceId === ws.id && m.userId === userId && m.status === 'active')?.role;
    return role === 'owner' || role === 'admin' || role === 'project_manager';
  });
  if (status !== 'ready' || loadedFor !== userId) {
    return <p role="status" className="p-3 text-center text-sm">{status === 'error' ? '工作區載入失敗，請重新整理' : '載入工作區中…'}</p>;
  }
  if (!targets.length && workspaces.length) {
    return <p className="p-3 text-center text-sm text-slate-600">請聯絡工作區管理員取得建立看板權限</p>;
  }
  const create = async (id?: string) => {
    setChoosing(false);
    const name = (await useDialogStore.getState().showPrompt('請輸入新看板名稱', ''))?.trim();
    if (!name) return;
    void guard(() => afterTaskDetailsSave(async () => {
      const store = useBoardStore.getState();
      if (!userId || userId !== useAuthStore.getState().user?.uid) return;
      if (store.workspaceLoadStatus !== 'ready' || store.workspaceLoadAccountId !== userId) return;
      if (!id && store.workspaces.length) return;
      setBusy(true);
      try {
        const target = id ? store.workspaces.find(ws => ws.id === id) : await store.addWorkspace('我的工作區');
        if (userId !== useAuthStore.getState().user?.uid) return;
        if (!target || (isHttpBackend && !target.sessionCapabilities?.includes('create_board'))) {
          toast.error('無法確認建立看板權限，請重新整理工作區。');
          return;
        }
        store.addBoard(target.id, name);
        store.setSidebarOpen(false);
      } catch {
        toast.error('無法確認工作區建立結果，請重新整理後確認。');
      } finally {
        setBusy(false);
      }
    }), { title: '新增看板？', message: '建立後會切換到新看板，請先確認目前的紀錄已保存。' });
  };
  return (
    <div className={primary ? 'w-full max-w-xs' : 'shrink-0 border-t border-slate-200 bg-white p-2'}>
      {choosing && targets.length > 1 ? (
        <div className="flex items-center gap-2 px-2 text-sm">
          <select className="h-10 min-w-0 flex-1 rounded border border-slate-300" aria-label="選擇看板歸屬" autoFocus
            value="" onChange={e => void create(e.target.value)}>
            <option value="" disabled>選擇所屬工作區</option>
            {targets.map(ws => <option key={ws.id} value={ws.id}>{ws.title}</option>)}
          </select>
          <button type="button" className="p-2" onClick={() => setChoosing(false)}>取消</button>
        </div>
      ) : (
        <button type="button" disabled={busy} className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:opacity-50 ${primary ? 'bg-teal-700 text-white hover:bg-teal-800' : 'text-teal-700 hover:bg-slate-100'}` }
          onClick={() => targets.length <= 1 ? void create(targets[0]?.id) : setChoosing(true)}>
          <Plus size={17} />新增看板
        </button>
      )}
    </div>
  );
}
