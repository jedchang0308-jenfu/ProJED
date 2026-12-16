import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Workspace } from '../types';
import useBoardStore from '../store/useBoardStore';
import useAuthStore from '../store/useAuthStore';
import { useMemberStore } from '../store/useMemberStore';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import { isHttpBackend } from '../services/dataBackend';
import useDialogStore from '../store/useDialogStore';
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard';
import { afterTaskDetailsSave } from './taskDetailsNavigation';

export function boardChoices(workspaces: Workspace[]) {
  const entries = workspaces.flatMap(ws => ws.boards.map(board => ({ ws, board })));
  const seen = new Set<string>();
  const duplicate = new Set<string>();
  for (const { board } of entries) {
    const key = board.title.trim().toLowerCase();
    if (seen.has(key)) duplicate.add(key);
    seen.add(key);
  }
  return entries.map(entry => ({
    ...entry, ambiguous: duplicate.has(entry.board.title.trim().toLowerCase()),
  }));
}

export function AddBoardButton() {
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
  if (!targets.length) return null;
  const create = async (id: string) => {
    setChoosing(false);
    const name = (await useDialogStore.getState().showPrompt('請輸入新看板名稱', ''))?.trim();
    if (!name) return;
    void guard(() => afterTaskDetailsSave(() => {
      const store = useBoardStore.getState();
      const target = store.workspaces.find(ws => ws.id === id);
      if (!target || (isHttpBackend && !target.sessionCapabilities?.includes('create_board'))) return;
      store.addBoard(id, name);
      store.setSidebarOpen(false);
    }), { title: '新增看板？', message: '建立後會切換到新看板，請先確認目前的紀錄已保存。' });
  };
  return (
    <div className="shrink-0 border-t border-slate-200 bg-white p-2">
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
        <button type="button" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-teal-700 hover:bg-slate-100"
          onClick={() => targets.length === 1 ? void create(targets[0].id) : setChoosing(true)}>
          <Plus size={17} />新增看板
        </button>
      )}
    </div>
  );
}
