// @ts-nocheck
import React from 'react';
import { Check, Columns, Layers, MoreHorizontal, Plus, X } from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard';
import { toast } from '../store/useToastStore';
import { markLeftPanelClosed, markLeftPanelOpened } from '../utils/leftPanelEscapeStack';
import { usePanelPreview } from './panelPreviewContext';
import './WorkspacePicker.css';
import { useLongPress } from '../hooks/useLongPress';
import { boardChoices } from './boardOptions';
import { AddBoardButton } from './BoardChoices';
import { isHttpBackend } from '../services/dataBackend';
import { isPrimaryPointerActivation } from '../interactions/pointerActivation';
import { afterTaskDetailsSave } from './taskDetailsNavigation';

const BOARD_WORKSPACE_VIEWS = ['list', 'mindmap', 'board', 'goal', 'gantt', 'calendar'];
const SETTINGS_SCOPE_VIEWS = ['settings', 'calendar_subscriptions'];
const TITLE_INPUT_CLASS =
  'min-w-0 flex-1 rounded border border-primary/30 bg-white px-2 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20';

const isTextInputEvent = (event) => {
  const target = event.target;
  return target?.closest?.('input, textarea, select, [contenteditable="true"]');
};

const Sidebar = () => {
  const { previewedPanel } = usePanelPreview();
  const workspaces = useBoardStore(s => s.workspaces);
  const activeBoardId = useBoardStore(s => s.activeBoardId);
  const managingWorkspaces = useBoardStore(s => s.managingWorkspaces);
  const isSidebarOpen = useBoardStore(s => s.isSidebarOpen);
  const currentView = useBoardStore(s => s.currentView);
  const pendingWorkspaceTitleEditId = useBoardStore(s => s.pendingWorkspaceTitleEditId);
  const pendingWorkspaceCreateRequestId = useBoardStore(s => s.pendingWorkspaceCreateRequestId);
  const pendingBoardTitleEdit = useBoardStore(s => s.pendingBoardTitleEdit);
  const {
    requestCreateWorkspace, addWorkspace, switchBoard, setSidebarOpen, updateWorkspaceTitle,
    updateBoardTitle, setContextMenuState, setPendingWorkspaceTitleEditId,
    clearCreateWorkspaceRequest, setPendingBoardTitleEdit,
  } = useBoardStore.getState();

  const [editingWorkspaceId, setEditingWorkspaceId] = React.useState(null);
  const [workspaceTitleDraft, setWorkspaceTitleDraft] = React.useState('');
  const [editingBoard, setEditingBoard] = React.useState(null);
  const [boardTitleDraft, setBoardTitleDraft] = React.useState('');
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = React.useState(false);
  const [newWorkspaceTitle, setNewWorkspaceTitle] = React.useState('');
  const [newWorkspaceError, setNewWorkspaceError] = React.useState('');
  const [isCreatingWorkspace, setIsCreatingWorkspace] = React.useState(false);
  const isSettingsScopeView = SETTINGS_SCOPE_VIEWS.includes(currentView);
  const { canEditBoardSettings } = useBoardPermissions();
  const guardRecordDraft = useRecordDraftGuard();

  React.useEffect(() => {
    if (!isSidebarOpen) {
      markLeftPanelClosed('workspace-sidebar');
      return undefined;
    }
    markLeftPanelOpened('workspace-sidebar');
    return () => markLeftPanelClosed('workspace-sidebar');
  }, [isSidebarOpen]);

  const startWorkspaceTitleEdit = React.useCallback((workspace) => {
    setEditingBoard(null);
    setBoardTitleDraft('');
    setEditingWorkspaceId(workspace.id);
    setWorkspaceTitleDraft(workspace.title || '');
  }, []);

  const cancelWorkspaceTitleEdit = React.useCallback(() => {
    setEditingWorkspaceId(null);
    setWorkspaceTitleDraft('');
  }, []);

  const commitWorkspaceTitleEdit = React.useCallback((workspace) => {
    const title = workspaceTitleDraft.trim();
    if (title && title !== workspace.title) {
      updateWorkspaceTitle(workspace.id, title);
    }
    cancelWorkspaceTitleEdit();
  }, [cancelWorkspaceTitleEdit, updateWorkspaceTitle, workspaceTitleDraft]);

  const startBoardTitleEdit = React.useCallback((workspace, board) => {
    setEditingWorkspaceId(null);
    setWorkspaceTitleDraft('');
    setEditingBoard({ workspaceId: workspace.id, boardId: board.id });
    setBoardTitleDraft(board.title || '');
  }, []);

  const cancelBoardTitleEdit = React.useCallback(() => {
    setEditingBoard(null);
    setBoardTitleDraft('');
  }, []);

  const commitBoardTitleEdit = React.useCallback((workspace, board) => {
    const title = boardTitleDraft.trim();
    if (title && title !== board.title) {
      updateBoardTitle(workspace.id, board.id, title);
    }
    cancelBoardTitleEdit();
  }, [boardTitleDraft, cancelBoardTitleEdit, updateBoardTitle]);

  React.useEffect(() => {
    if (!pendingWorkspaceTitleEditId) return;
    const workspace = workspaces.find((item) => item.id === pendingWorkspaceTitleEditId);
    if (workspace) {
      startWorkspaceTitleEdit(workspace);
    }
    setPendingWorkspaceTitleEditId(null);
  }, [pendingWorkspaceTitleEditId, setPendingWorkspaceTitleEditId, startWorkspaceTitleEdit, workspaces]);

  React.useEffect(() => {
    if (!pendingBoardTitleEdit) return;
    const workspace = workspaces.find((item) => item.id === pendingBoardTitleEdit.workspaceId);
    const board = workspace?.boards.find((item) => item.id === pendingBoardTitleEdit.boardId);
    // A newly-created board is represented by a temporary local id until the
    // backend returns its canonical project id. Do not open the title editor
    // against that id; the update would race the create request and attempt to
    // resolve a project that does not exist yet.
    if (!workspace || !board || board.id.startsWith('b_')) return;
    startBoardTitleEdit(workspace, board);
    setPendingBoardTitleEdit(null);
  }, [pendingBoardTitleEdit, setPendingBoardTitleEdit, startBoardTitleEdit, workspaces]);

  const handleWorkspaceContextMenu = (event, workspace) => {
    event.preventDefault();
    setContextMenuState({
      kind: 'workspace',
      isOpen: true,
      x: event.clientX,
      y: event.clientY,
      workspaceId: workspace.id,
      title: workspace.title,
    });
  };

  const handleSidebarContextMenu = (event) => {
    const target = event.target;
    if (target?.closest?.('[data-sidebar-workspace-group="true"], button, input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    event.preventDefault();
    setContextMenuState({
      kind: 'sidebar',
      isOpen: true,
      x: event.clientX,
      y: event.clientY,
      title: '工作區',
    });
  };

  const handleBoardContextMenu = (event, workspace, board) => {
    event.preventDefault();
    setContextMenuState({
      kind: 'board',
      isOpen: true,
      x: event.clientX,
      y: event.clientY,
      workspaceId: workspace.id,
      boardId: board.id,
      title: board.title,
    });
  };

  const press = useLongPress(event => {
    const row = event.target.closest('[data-menu-workspace]');
    const ws = workspaces.find(item => item.id === row?.dataset.menuWorkspace);
    if (!ws) return;
    const board = ws.boards.find(item => item.id === row.dataset.menuBoard);
    const { clientX, clientY } = event.touches[0];
    if (row.isConnected) {
      setContextMenuState({
        isOpen: true, x: clientX, y: clientY, workspaceId: ws.id,
        ...(board ? { kind: 'board', boardId: board.id, title: board.title }
          : { kind: 'workspace', title: ws.title }),
      });
    };
  });
  const openCreateWorkspaceDialog = React.useCallback(() => {
    setNewWorkspaceTitle('');
    setNewWorkspaceError('');
    setIsCreateWorkspaceOpen(true);
  }, []);

  React.useEffect(() => {
    if (!pendingWorkspaceCreateRequestId) return;
    openCreateWorkspaceDialog();
    clearCreateWorkspaceRequest();
  }, [clearCreateWorkspaceRequest, openCreateWorkspaceDialog, pendingWorkspaceCreateRequestId]);

  const closeCreateWorkspaceDialog = React.useCallback(() => {
    if (isCreatingWorkspace) return;
    setIsCreateWorkspaceOpen(false);
    setNewWorkspaceTitle('');
    setNewWorkspaceError('');
  }, [isCreatingWorkspace]);

  const handleCreateWorkspaceSubmit = React.useCallback(async (event) => {
    event.preventDefault();
    const title = newWorkspaceTitle.trim();
    if (!title) {
      setNewWorkspaceError('請輸入工作區名稱。');
      return;
    }

    setIsCreatingWorkspace(true);
    setNewWorkspaceError('');
    try {
      const createdWorkspace = await addWorkspace(title);
      toast.success(`已建立工作區「${createdWorkspace.title || title}」。`);
      setIsCreateWorkspaceOpen(false);
      setNewWorkspaceTitle('');
    } catch (error) {
      const message = error instanceof Error ? error.message : '建立工作區失敗，請稍後再試。';
      setNewWorkspaceError(message);
      toast.error(message);
    } finally {
      setIsCreatingWorkspace(false);
    }
  }, [addWorkspace, newWorkspaceTitle]);

  if (!isSidebarOpen) {
    return null;
  }

  const title = managingWorkspaces ? '工作區管理' : '看板';
  const choices = boardChoices(workspaces);
  const renderBoard = (ws, board, ambiguous = false) => {
    const isCurrentBoard = activeBoardId === board.id;
    const isMainBoardActive = isCurrentBoard && (BOARD_WORKSPACE_VIEWS.includes(currentView) || isSettingsScopeView);
    const isEditingBoard = editingBoard?.workspaceId === ws.id && editingBoard?.boardId === board.id;
    const boardItemTitle = isSettingsScopeView && isCurrentBoard
      ? '點擊回到看板'
      : undefined;
    const handleBoardClick = () => {
      const switchToBoard = () => {
        switchBoard(ws.id, board.id);
        setSidebarOpen(false);
      };
      if (isCurrentBoard && isMainBoardActive) {
        switchToBoard();
        return;
      }
      void guardRecordDraft(() => afterTaskDetailsSave(switchToBoard), {
        title: isCurrentBoard ? '返回看板？' : '切換看板？',
        message: '切換看板會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。',
      });
    };

    return (
      <div
        key={JSON.stringify([ws.id, board.id])}
        role="button"
        tabIndex={0}
        data-menu-workspace={ws.id}
        data-menu-board={board.id}
        data-sidebar-board-row="true"
        data-sidebar-current-settings-project={isSettingsScopeView && isCurrentBoard ? 'true' : undefined}
        title={boardItemTitle}
        onClick={handleBoardClick}
        onContextMenu={(event) => handleBoardContextMenu(event, ws, board)}
        onKeyDown={(event) => {
          if (isTextInputEvent(event)) return;
          if (event.key === 'F2') {
            event.preventDefault();
            if (canEditBoardSettings) {
              startBoardTitleEdit(ws, board);
            }
            return;
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleBoardClick();
          }
        }}
        aria-current={isCurrentBoard ? 'true' : undefined}
        className="workspace-board"
      >
        <Columns size={16} aria-hidden="true" className="shrink-0" />
        {isEditingBoard ? (
          <input
            value={boardTitleDraft}
            autoFocus
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setBoardTitleDraft(event.target.value)}
            onBlur={() => commitBoardTitleEdit(ws, board)}
            onKeyDown={(event) => {
              if (event.nativeEvent?.isComposing) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelBoardTitleEdit();
              }
            }}
            className={`${TITLE_INPUT_CLASS} text-sm text-slate-700`}
            aria-label="編輯看板名稱"
            data-board-title-input="true"
          />
        ) : (
          <span
            data-sidebar-board-title="true"
            className="min-w-0 flex-1 break-words text-left text-sm"
            title={canEditBoardSettings ? '點擊開啟看板，右鍵開啟選單，F2 重新命名' : '點擊開啟看板'}
          >
            {board.title}
              {ambiguous && <span className="block text-xs opacity-80">{ws.title}</span>}
          </span>
        )}
        {isCurrentBoard && <Check size={17} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />}
      </div>
    );
  };

  return (
    <div
      className="viewport-layer fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/35 p-2 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.detail > 1) return;
        if (event.target === event.currentTarget && isPrimaryPointerActivation(event)) {
          setSidebarOpen(false);
        }
      }}
      data-sidebar-backdrop="true"
    >
      <aside
        id="workspace-board-sidebar"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-manage={managingWorkspaces}
        className="workspace-picker flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
        data-sidebar-panel="expanded"
        data-layout-region="workspace-sidebar"
        data-sidebar-inline="true"
        data-sidebar-popup="true"
        data-sidebar-modal-dialog="true"
        data-ui-container="workspace-sidebar"
        data-panel-previewed={previewedPanel === 'workspace-sidebar' ? 'workspace-sidebar' : undefined}
      >
      <div
        className={previewedPanel === 'workspace-sidebar' ? 'flex min-h-0 w-full flex-auto flex-col ring-2 ring-inset ring-primary-400/95' : 'flex min-h-0 w-full flex-auto flex-col'}
        data-panel-preview-subtree={previewedPanel === 'workspace-sidebar' ? 'workspace-sidebar' : undefined}
      >
        <div
          className="shrink-0 border-b border-slate-200 px-3 py-1.5"
          data-sidebar-control-area="true"
          data-panel-preview-source={previewedPanel === 'workspace-sidebar' ? 'workspace-sidebar' : undefined}
        >
          <div className="flex items-center gap-2">
            <div
              className="min-w-0 shrink-0 px-1 py-1"
              data-sidebar-title="true"
            >
              <div className="flex items-center gap-2 whitespace-nowrap text-base font-bold text-slate-900">
                <Layers size={18} className="text-slate-500" aria-hidden="true" />
                {title}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
              title={'關閉' + title}
              aria-label={'關閉' + title}
              data-sidebar-collapse-toggle="true"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          className="min-h-0 flex-auto overflow-y-auto bg-slate-50 p-2 sm:p-3"
          onContextMenu={managingWorkspaces ? handleSidebarContextMenu : undefined}
          {...press}
          onTouchStart={event => {
            if (!event.target.closest('button,input,textarea,select,a,[contenteditable]') && event.target.closest('[data-menu-workspace]')) press.onTouchStart(event);
          }}
          onContextMenuCapture={event => {
            if (event.nativeEvent.pointerType === 'touch' && event.target.closest('[data-menu-workspace]')) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          data-sidebar-workspace-list="true"
        >
          {!managingWorkspaces ? (
            <div className="board-choices" data-sidebar-board-tree="true">
              {choices.map(({ ws, board, ambiguous }) => renderBoard(ws, board, ambiguous))}
              {!choices.length && <p className="p-4 text-center text-sm text-slate-500">目前沒有可用的看板</p>}
            </div>
          ) : (
          <div className="space-y-2">
            {workspaces.map((ws, index) => (
              <section
                key={ws.id}
                className="workspace-group"
                data-sidebar-workspace-group="true"
              >
                <div
                  className="workspace-heading" data-menu-workspace={ws.id}
                  onContextMenu={(event) => handleWorkspaceContextMenu(event, ws)}
                >
                  <span className="workspace-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  {editingWorkspaceId === ws.id ? (
                    <input
                      value={workspaceTitleDraft}
                      autoFocus
                      onChange={(event) => setWorkspaceTitleDraft(event.target.value)}
                      onBlur={() => commitWorkspaceTitleEdit(ws)}
                      onKeyDown={(event) => {
                        if (event.nativeEvent?.isComposing) return;
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          event.currentTarget.blur();
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelWorkspaceTitleEdit();
                        }
                      }}
                      className={TITLE_INPUT_CLASS}
                      aria-label="編輯工作區名稱"
                      data-workspace-title-input="true"
                    />
                  ) : (
                    <span
                      tabIndex={0}
                      data-sidebar-workspace-title="true"
                      onKeyDown={(event) => {
                        if (isTextInputEvent(event)) return;
                        if (event.key === 'F2') {
                          event.preventDefault();
                          if (!isHttpBackend || ws.sessionCapabilities?.includes('manage_workspace_settings')) startWorkspaceTitleEdit(ws);
                        }
                      }}
                      className="min-w-0 flex-1 break-words rounded text-left text-sm font-bold outline-none transition-colors hover:text-primary focus:ring-2 focus:ring-primary/30"
                      title="右鍵開啟選單，F2 重新命名"
                    >
                      {ws.title}
                    </span>
                  )}
                  <button type="button" aria-label={ws.title + ' 選單'} className="p-2" onClick={event => handleWorkspaceContextMenu(event, ws)}>
                    <MoreHorizontal size={16} />
                  </button>
                </div>

                <div className="workspace-boards" data-sidebar-board-tree="true">
                  {ws.boards.length ? ws.boards.map(board => renderBoard(ws, board)) : (
                    <p className="col-span-full px-2 py-2 text-xs text-slate-400">
                      此工作區尚未建立看板
                    </p>
                  )}
                </div>
              </section>
            ))}
          </div>
          )}
        </div>
        {managingWorkspaces ? (
          <button type="button" className="flex min-h-11 shrink-0 items-center justify-center gap-2 text-sm font-semibold text-teal-700" onClick={requestCreateWorkspace}>
            <Plus size={16} />新增工作區
          </button>
        ) : <AddBoardButton />}

      </div>

        {isCreateWorkspaceOpen ? (
        <div
          className="viewport-layer fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm"
          data-workspace-create-dialog="true"
        >
          <form
            onSubmit={handleCreateWorkspaceSubmit}
            className="w-full max-w-sm rounded-lg bg-white p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">新增工作區</h3>
                <p className="mt-1 text-sm leading-5 text-slate-500">
                  工作區用來收納同一個團隊、部門或大型協作範圍下的看板。
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateWorkspaceDialog}
                disabled={isCreatingWorkspace}
                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
                title="取消新增工作區"
                aria-label="取消新增工作區"
              >
                <X size={18} />
              </button>
            </div>

            <label className="block text-sm font-semibold text-slate-700" htmlFor="new-workspace-title">
              工作區名稱
            </label>
            <input
              id="new-workspace-title"
              value={newWorkspaceTitle}
              autoFocus
              onChange={(event) => {
                setNewWorkspaceTitle(event.target.value);
                if (newWorkspaceError) setNewWorkspaceError('');
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              placeholder="例如：研發部"
              aria-invalid={newWorkspaceError ? 'true' : 'false'}
              aria-describedby={newWorkspaceError ? 'new-workspace-error' : undefined}
              disabled={isCreatingWorkspace}
            />
            {newWorkspaceError ? (
              <p id="new-workspace-error" role="alert" className="mt-2 text-sm font-medium text-red-600">
                {newWorkspaceError}
              </p>
            ) : null}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeCreateWorkspaceDialog}
                disabled={isCreatingWorkspace}
                className="rounded-lg border border-transparent px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-slate-200 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isCreatingWorkspace || !newWorkspaceTitle.trim()}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white shadow-md transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
              >
                {isCreatingWorkspace ? <span className="projet-wait">建立中...</span> : '建立'}
              </button>
            </div>
          </form>
        </div>
        ) : null}
      </aside>
    </div>
  );
};

export default Sidebar;
