// @ts-nocheck
import React from 'react';
import { Layout as LayoutIcon, Trash2 } from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import useDialogStore from '../store/useDialogStore';
import { afterTaskDetailsSave } from './taskDetailsNavigation';
import { isHttpBackend } from '../services/dataBackend';

import { boardChoices } from './boardOptions';
import { AddBoardButton } from './BoardChoices';

const HomeView = () => {
    const { workspaces, removeBoard, switchBoard } = useBoardStore();

    const ready = useBoardStore(state => state.workspaceLoadStatus === 'ready');
    const choices = boardChoices(workspaces);
    if (!choices.length) return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 rounded-xl bg-slate-50 p-6">
        {ready && <h2 className="text-xl font-semibold text-slate-800">目前沒有可用的看板</h2>}
        <AddBoardButton primary />
      </div>
    );
    return (
        <div className="flex-1 overflow-y-auto p-4 sm:p-8">
          <div className="mx-auto max-w-5xl space-y-3">
            <h2 className="text-xl font-bold text-slate-800">看板總覽</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {choices.map(({ ws: workspace, board, ambiguous }) => (
                <div key={JSON.stringify([workspace.id, board.id])} className="group relative">
                    <button
                        onClick={() => afterTaskDetailsSave(() => switchBoard(workspace.id, board.id))}
                        className="min-h-20 w-full break-words overflow-hidden rounded-lg border border-slate-200 bg-white p-4 pr-12 text-left transition-all hover:border-primary hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                        <div className="relative z-10">
                            <h4 className="font-bold text-slate-800 transition-colors group-hover:text-primary">
                                {board.title}
                            </h4>
                            {ambiguous && <p className="mt-1 text-xs font-medium text-slate-500">{workspace.title}</p>}
                        </div>
                        <div className="absolute right-0 top-0 p-4 opacity-5 transition-opacity group-hover:opacity-10">
                            <LayoutIcon size={48} />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 h-1 translate-y-full bg-primary transition-transform group-hover:translate-y-0" />
                    </button>
                    <button
                        disabled={isHttpBackend && !board.sessionCapabilities?.includes('edit_board_settings')}
                        onClick={async (event) => {
                            event.stopPropagation();
                            const confirmed = await useDialogStore.getState().showConfirm(`確定要刪除看板「${board.title}」嗎？您可以隨時使用 Ctrl+Z 復原。`);
                            if (confirmed) {
                                try {
                                    await removeBoard(workspace.id, board.id);
                                } catch (error) {
                                    console.error('[HomeView] delete board failed:', error);
                                }
                            }
                        }}
                        className="absolute right-2 top-2 z-20 rounded-lg border border-slate-100 bg-white p-1.5 text-slate-300 opacity-0 shadow-sm transition-all hover:border-red-100 hover:text-red-500 group-hover:opacity-100"
                        title="刪除看板"
                    >
                        <Trash2 size={14} />
                    </button>
                </div>
              ))}
            </div>
            <AddBoardButton />
          </div>
        </div>
    );
};

export default HomeView;
