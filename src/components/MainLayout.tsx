import { usePullRefresh } from '../hooks/usePullRefresh';
import { agentSettingsUrls } from '../services/platformLogout'
import useAuthStore from '../store/useAuthStore';
import React, { useCallback, useEffect } from 'react';
import {
  CalendarDays,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Columns,
  LineChart,
  List,
  Menu,
  Network,
  Redo2,
  Target,
  Undo2,
} from 'lucide-react';
import useBoardStore from '../store/useBoardStore';
import useUndoStore from '../store/useUndoStore';
import useRecordStore, { isMeetingContinuityView } from '../store/useRecordStore';
import { useMemberStore } from '../store/useMemberStore';
import { useMeetingModeExitGuard } from '../hooks/useMeetingModeExitGuard';
import { useRecordDraftGuard } from '../hooks/useRecordDraftGuard';
import { useMeetingRecordAvailability } from '../utils/meetingRecordAvailability';
import { cn } from '../utils/cn';
import Sidebar from './Sidebar';
import { NotificationBell } from './NotificationCenter';
import AppMoreMenu from './AppMoreMenu';
import { GlobalContextMenu } from './GlobalContextMenu';
import { BoardShareDialog } from './BoardMembersPanel';
import RagSidebar from './Rag/RagSidebar';
import RecordSidebar from './Records/RecordSidebar';
import { closeTaskWorkbenchPanel, openTaskWorkbenchPanel, toggleTaskWorkbenchPanel } from './taskWorkbenchPanelCommands';
import { topbarClassNames } from './ui/compactTokens';
import { ModeSwitcher, type ModeSwitcherOption } from './ui/ModeSwitcher';
import { StatusFilterBar } from './ui/StatusFilterBar';
import type { ViewMode } from '../types';
import { getTopOpenLeftPanel } from '../utils/leftPanelEscapeStack';
import {
  PanelPreviewProvider,
  type PanelPreviewId,
} from './panelPreviewContext';
import {
  selectPendingTaskFilterRefreshCount,
  useDeferredTaskFilterRefreshStore,
} from '../features/taskFilters/deferredRefresh';
import { useWbsStore } from '../store/useWbsStore';
import { useTaskFilterStore } from '../store/useTaskFilterStore';
import { clearTaskSelection } from '../utils/taskInteractions';
import TaskDescriptionHoverCard from './TaskDescriptionHoverCard';
import TaskWorkbenchPanel from './TaskWorkbenchPanel';
import { getHostModeFromView } from '../interactions/task/taskInteractionContext';
import { TaskInteractionScope } from '../interactions/task/TaskInteractionScope';
import { consumeQuickWorkbenchIntent } from '../features/taskWorkbench/entryIntent';

interface MainLayoutProps {
  refreshData: () => Promise<boolean>;
  children: React.ReactNode;
}

function AgentSettings({ folded }: { folded: boolean }) {
  const user = useAuthStore(s => s.user);
  const links = user && agentSettingsUrls();
  const petFrame = React.useRef<HTMLIFrameElement>(null)
  const [connected, setConnected] = React.useState(false)
  React.useLayoutEffect(() => {
    const frame = petFrame.current
    setConnected(false)
    if (!frame) return
    const origin = new URL(frame.src).origin
    function receive(event: MessageEvent) {
      if (event.origin !== origin || !event.source || event.source !== frame?.contentWindow ||
          event.data?.type !== 'jenfu.agent.pose.v1' || event.data.appKey !== 'projed') return
      setConnected(event.data.connected === true)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [links?.pet])
  // Keep the cross-origin document and its animation alive while the menu owns the link.
  return links ? <span className="jf-agent" data-status={connected ? "connected" : undefined}
    inert={folded}
    style={{ display: 'inline-flex', position: folded ? 'absolute' : 'relative', visibility: folded ? 'hidden' : 'visible',
      flex: '0 0 44px', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    <iframe ref={petFrame} src={links.pet} title="AI 代理人狀態" referrerPolicy="origin" width={40} height={40}
      scrolling="no" aria-hidden="true" tabIndex={-1} style={{ border: 0, pointerEvents: 'none' }} />
    {!folded && <a href={links.manage} target="_blank" rel="noopener noreferrer" aria-label="我的 AI 代理人"
      title="我的 AI 代理人（另開分頁）" style={{ position: 'absolute', inset: 0, borderRadius: 8 }} />}
  </span> : null;
}

const MainLayout: React.FC<MainLayoutProps> = ({ children, refreshData }) => {
  const currentView = useBoardStore(s => s.currentView);
  const activeWorkspaceId = useBoardStore(s => s.activeWorkspaceId);
  const activeBoardId = useBoardStore(s => s.activeBoardId);
  const activeBoard = useBoardStore(s => s.getActiveBoard());
  const activeWorkspace = useBoardStore(s => s.getActiveWorkspace());
  const isSidebarOpen = useBoardStore(s => s.isSidebarOpen);
  const dependencySelection = useBoardStore(s => s.dependencySelection);
  const { setView, setSidebarOpen } = useBoardStore.getState();

  const { undo, redo, canUndo, canRedo, undoStack, redoStack } = useUndoStore();
  const pendingTaskFilterRefreshCount = useDeferredTaskFilterRefreshStore(selectPendingTaskFilterRefreshCount);
  const isRecordOpen = useRecordStore(s => s.isPanelOpen);
  const isRecordPanelCollapsed = useRecordStore(s => s.isPanelCollapsed);
  const isMeetingMode = useRecordStore(s => s.isMeetingMode);
  const startMeetingRecord = useRecordStore(s => s.startMeetingRecord);
  const isTaskSelectionMode = useRecordStore(s => s.isTaskSelectionMode);
  const requestExitMeetingMode = useMeetingModeExitGuard();
  const guardRecordDraft = useRecordDraftGuard();
  const boardMemberCount = useMemberStore(state => state.boardMembers.length);
  const [isShareDialogOpen, setShareDialogOpen] = React.useState(false);
  const [previewedPanel, setPreviewedPanel] = React.useState<PanelPreviewId | null>(null);
  const [quickWorkbenchIntentActive, setQuickWorkbenchIntentActive] = React.useState(false);
  const { isMeetingRecordUnavailable } = useMeetingRecordAvailability();

  const isNonMeetingRecordOpen = isRecordOpen && !isMeetingMode;
  const isSelectingMode = Boolean(dependencySelection || isTaskSelectionMode);
  const meetingRecordReserveClass =
    isMeetingMode && isRecordOpen
      ? isRecordPanelCollapsed
        ? 'pb-12 sm:pb-0'
        : 'pb-[calc(var(--usable-height)*0.48)] sm:pb-0'
      : '';
  const lastUndoLabel = undoStack.length > 0 ? undoStack[undoStack.length - 1].label : '';
  const lastRedoLabel = redoStack.length > 0 ? redoStack[redoStack.length - 1].label : '';
  const isBoardWorkspaceView = ['list', 'mindmap', 'board', 'goal', 'gantt', 'calendar', 'records'].includes(currentView);
  const isTaskFilterView = ['list', 'mindmap', 'board', 'goal', 'gantt', 'calendar'].includes(currentView);
  const shouldRenderCrossModeTaskWorkbench = isTaskFilterView
    && currentView !== 'board'
    && Boolean(activeWorkspace && activeBoard);
  const shouldRenderQuickIntentTaskWorkbench = quickWorkbenchIntentActive
    && currentView !== 'board'
    && !shouldRenderCrossModeTaskWorkbench;
  const isSettingsScopeView = currentView === 'settings' || currentView === 'calendar_subscriptions';
  const isSystemPageView = isSettingsScopeView || currentView === 'records';
  const isMobileLayout = isMeetingRecordUnavailable;
  const toolbarRef = React.useRef<HTMLElement>(null);
  const [toolbarWidth, setToolbarWidth] = React.useState(() => window.innerWidth);
  const [compactDesktop, setCompactDesktop] = React.useState(false);
  React.useLayoutEffect(() => {
    const nav = toolbarRef.current;
    if (!nav) return;
    const observer = new ResizeObserver(([entry]) => {
      setToolbarWidth(entry.contentRect.width);
      // Compare the outer width so changing toolbar padding cannot oscillate at the breakpoint.
      setCompactDesktop(nav.offsetWidth < 38 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    });
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);
  const compactToolbar = isMobileLayout || compactDesktop;
  const syncFailed = useTaskFilterStore(s => s.syncStatus === 'sync-error');
  const showFilters = Boolean(isTaskFilterView && activeWorkspace && activeBoard);
  // Reserve 100px for the board, three 44px actions and the 48px view picker.
  const filterWidth = showFilters ? 44 + (pendingTaskFilterRefreshCount ? 48 : 0) + (syncFailed ? 48 : 0) : 0;
  const available = toolbarWidth - 232 - (showFilters ? 48 : 0);
  const foldAgent = compactToolbar && available < filterWidth + 44;
  const foldFilters = compactToolbar && available < filterWidth;
  const { mainRef, refresh, refreshing, pull } = usePullRefresh(
    refreshData,
    isMobileLayout && !isSelectingMode && !isRecordOpen && ['home', 'board', 'list', 'goal'].includes(currentView)
      ? JSON.stringify([currentView, activeWorkspaceId, activeBoardId]) : null,
  );
  const canPreviewPanels = !isMobileLayout;
  const mobileBlockedViews = React.useMemo(() => new Set<ViewMode>(['gantt', 'calendar']), []);

  // Restoring a saved task view bypasses the mode switcher. Collapse the
  // default workbench before the canvas measures its first viewport. An
  // explicit Quick Task handoff below still opens the workbench.
  const mobileTaskView = isMobileLayout && shouldRenderCrossModeTaskWorkbench
    && !mobileBlockedViews.has(currentView) ? currentView : null;
  React.useLayoutEffect(() => {
    if (mobileTaskView && !quickWorkbenchIntentActive) closeTaskWorkbenchPanel();
  }, [mobileTaskView, quickWorkbenchIntentActive]);

  React.useEffect(() => {
    if (!consumeQuickWorkbenchIntent()) return;
    setQuickWorkbenchIntentActive(true);
    openTaskWorkbenchPanel();
    if (isMobileLayout) setSidebarOpen(false);
  }, [isMobileLayout, setSidebarOpen]);

  React.useEffect(() => {
    if (!quickWorkbenchIntentActive) return;
    openTaskWorkbenchPanel();
  }, [quickWorkbenchIntentActive]);

  const handlePanelPreview = useCallback((panel: PanelPreviewId) => {
    if (!canPreviewPanels) return;
    setPreviewedPanel(panel);
  }, [canPreviewPanels]);

  const handleModeChange = (nextView: ViewMode) => {
    if (isSelectingMode || (isMobileLayout && mobileBlockedViews.has(nextView))) return;
    if (isMobileLayout) {
      setSidebarOpen(false);
      if (nextView === 'board' || quickWorkbenchIntentActive) closeTaskWorkbenchPanel();
    }
    setView(nextView);
  };

  const handleApplyTaskFilterRefresh = useCallback(() => {
    const appliedCount = useDeferredTaskFilterRefreshStore.getState().applyPendingStatusChanges();
    if (appliedCount === 0) return;

    // Refresh both node-driven projections and list roots whose memoization is
    // keyed by the active filter object.
    useWbsStore.setState(state => ({ nodes: { ...state.nodes } }));
    useTaskFilterStore.getState().refreshProjection();
  }, []);

  const returnToBoard = useCallback(() => {
    const nextView = activeWorkspace && activeBoard ? 'board' : 'home';
    void guardRecordDraft(() => setView(nextView), {
      title: '返回看板？',
      message: '返回看板會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。',
    });
  }, [activeBoard, activeWorkspace, guardRecordDraft, setView]);

  const isRecordsView = currentView === 'records';
  const handleOpenRecords = useCallback(() => {
    const nextView = isRecordsView ? (activeBoard ? 'board' : 'home') : 'records';
    void guardRecordDraft(() => {
      setView(nextView);
      const narrowViewport = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)').matches;
      if (narrowViewport) setSidebarOpen(false);
    }, {
      title: isRecordsView ? '返回看板？' : '開啟紀錄庫？',
      message: isRecordsView
        ? '返回看板會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。'
        : '開啟紀錄庫會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。',
    });
  }, [activeBoard, guardRecordDraft, isRecordsView, setSidebarOpen, setView]);

  const handleOpenSettings = useCallback(() => {
    const nextView = isSettingsScopeView ? (activeBoard ? 'board' : 'home') : 'settings';
    void guardRecordDraft(() => {
      setView(nextView);
      const narrowViewport = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)').matches;
      if (narrowViewport) setSidebarOpen(false);
    }, {
      title: isSettingsScopeView ? '返回看板？' : '開啟設定？',
      message: isSettingsScopeView
        ? '返回看板會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。'
        : '開啟設定會離開目前紀錄；若尚未完成本機保存，請先決定是否存草稿。',
    });
  }, [activeBoard, guardRecordDraft, isSettingsScopeView, setSidebarOpen, setView]);

  const handleToggleMobileTaskWorkbench = useCallback(() => {
    if (isMobileLayout) setSidebarOpen(false);
    if (!isTaskFilterView) setView(activeWorkspace && activeBoard ? 'board' : 'home');
    toggleTaskWorkbenchPanel();
  }, [activeBoard, activeWorkspace, isMobileLayout, isTaskFilterView, setSidebarOpen, setView]);

  const handleToggleWorkspaceSidebar = useCallback(() => {
    if (isMobileLayout && !isSidebarOpen) closeTaskWorkbenchPanel();
    setSidebarOpen(!isSidebarOpen);
  }, [isMobileLayout, isSidebarOpen, setSidebarOpen]);

  const handleStartMeetingRecord = () => {
    if (isMeetingRecordUnavailable) return;
    if (isMeetingMode) {
      void requestExitMeetingMode();
      return;
    }
    void guardRecordDraft(() => startMeetingRecord(), {
      title: '新增會議記錄？',
      message: '新增會議記錄會切到會議紀錄流程；若目前紀錄尚未儲存，請先決定是否存草稿。',
    });
  };

  const modeSwitcherOptions: ModeSwitcherOption<ViewMode>[] = [
    { value: 'board', label: '看板模式', icon: <Columns size={13} /> },
    { value: 'mindmap', label: '心智圖模式', icon: <Network size={13} /> },
    { value: 'gantt', label: '甘特圖模式', icon: <LineChart size={13} /> },
    {
      value: 'calendar',
      label: '日曆模式',
      icon: <CalendarDays size={13} />,
      title: '日曆功能開發中，內容可能尚未穩定',
    },
    { value: 'goal', label: '清單模式', icon: isMobileLayout ? <List size={13} /> : <Target size={13} /> },
  ];
  const visibleModeSwitcherOptions = modeSwitcherOptions.filter(option =>
    (!isMobileLayout || !mobileBlockedViews.has(option.value))
    && (!isMeetingMode || isMeetingContinuityView(option.value)),
  );
  useEffect(() => {
    if (!isMobileLayout || !activeWorkspace || !activeBoard) return;
    if (!mobileBlockedViews.has(currentView)) return;
    setView('board');
  }, [activeBoard, activeWorkspace, currentView, isMobileLayout, mobileBlockedViews, setView]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const narrowViewport = window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)');
    const closeDesktopSidebarAfterViewportNarrowing = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpen(false);
    };

    narrowViewport.addEventListener?.('change', closeDesktopSidebarAfterViewportNarrowing);
    return () => narrowViewport.removeEventListener?.('change', closeDesktopSidebarAfterViewportNarrowing);
  }, [setSidebarOpen]);

  if (!canPreviewPanels && previewedPanel !== null) setPreviewedPanel(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isMac = navigator.platform.toLowerCase().includes('mac');
      const ctrlOrCmd = isMac ? event.metaKey : event.ctrlKey;
      const target = event.target as HTMLElement;
      const isEditable = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      if (isEditable || document.querySelector('[data-system-notice-dialog], [data-notification-panel]')) return;

      if (event.key === 'Escape') {
        const hasBlockingOverlay = Boolean(document.querySelector([
          '[data-task-details-modal="true"]',
          '[data-filter-menu-panel]',
          '[data-mode-switcher-menu="true"]',
          '[data-tag-picker-panel]',
          '[data-workspace-create-dialog="true"]',
          '.global-dialog-content',
        ].join(','))) || Boolean(useBoardStore.getState().contextMenuState?.isOpen);
        const topLeftPanel = hasBlockingOverlay ? null : getTopOpenLeftPanel();

        if (topLeftPanel) {
          event.preventDefault();
          if (topLeftPanel === 'task-workbench') {
            closeTaskWorkbenchPanel();
          } else {
            setSidebarOpen(false);
          }
          return;
        }

        if (!hasBlockingOverlay) {
          clearTaskSelection();
        }
      }

      if (event.key === 'Escape' && isSystemPageView) {
        event.preventDefault();
        returnToBoard();
        return;
      }

      if (ctrlOrCmd && !event.shiftKey && event.key === 'z') {
        event.preventDefault();
        if (canUndo()) undo();
      } else if (ctrlOrCmd && ((event.shiftKey && event.key === 'z') || event.key === 'y')) {
        event.preventDefault();
        if (canRedo()) redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canRedo, canUndo, isSystemPageView, redo, returnToBoard, setSidebarOpen, undo]);

  const filters = showFilters && (
    <StatusFilterBar
      inMenu={foldFilters}
      pendingUpdateCount={pendingTaskFilterRefreshCount}
      onApplyPendingUpdate={handleApplyTaskFilterRefresh}
    />
  );

  return (
    <PanelPreviewProvider value={{ previewedPanel, setPreviewedPanel }}>
      <div className="viewport-screen flex flex-col bg-slate-100 text-slate-800" data-mobile-density="compact">
      <nav
        ref={toolbarRef}
        className="app-main-nav z-40 flex h-10 shrink-0 items-center justify-between gap-2 border-b border-slate-300/80 bg-white/95 px-2 shadow-[0_1px_8px_rgba(15,23,42,0.08)] backdrop-blur sm:px-3"
        data-layout-region="topbar"
        data-app-topbar="true"
        data-mobile-toolbar={compactToolbar}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <button
            type="button"
            onClick={handleToggleMobileTaskWorkbench}
            onPointerEnter={() => handlePanelPreview('task-workbench')}
            onPointerLeave={() => setPreviewedPanel(null)}
            onFocus={() => handlePanelPreview('task-workbench')}
            onBlur={() => setPreviewedPanel(null)}
            className={cn(
              topbarClassNames.textButton,
              'px-2',
              previewedPanel === 'task-workbench' && 'z-50 border-primary-500 bg-primary-100 ring-2 ring-primary-300 shadow-[0_0_0_4px_rgba(99,102,241,0.28)]',
            )}
            title="開啟或收合所有任務"
            aria-label="開啟或收合所有任務"
            data-mobile-task-workbench-nav-entry="true"
          >
            {compactToolbar && <Menu size={20} aria-hidden="true" />}
            <span
              aria-hidden="true"
              className="min-w-0 truncate"
              data-task-workbench-nav-label="all"
            >
              所有任務
            </span>
          </button>
          <button
            type="button"
            onClick={handleToggleWorkspaceSidebar}
            onPointerEnter={() => handlePanelPreview('workspace-sidebar')}
            onPointerLeave={() => setPreviewedPanel(null)}
            onFocus={() => handlePanelPreview('workspace-sidebar')}
            onBlur={() => setPreviewedPanel(null)}
            className={cn(
              topbarClassNames.textButton,
              'app-board-switcher min-w-0 max-w-[48vw] justify-start px-2 sm:max-w-none',
              isSidebarOpen && 'border-primary-300 bg-primary-50',
              previewedPanel === 'workspace-sidebar' && 'z-50 border-primary-500 bg-primary-100 ring-2 ring-primary-300 shadow-[0_0_0_4px_rgba(99,102,241,0.28)]',
            )}
            title={activeWorkspace && activeBoard
              ? `${isSidebarOpen ? '收合' : '展開'}看板：${activeBoard.title}`
              : `${isSidebarOpen ? '收合' : '展開'}看板`}
            aria-label={activeBoard
              ? `${isSidebarOpen ? '收合' : '展開'}看板，目前看板：${activeBoard.title}`
              : `${isSidebarOpen ? '收合' : '展開'}看板，選擇看板`}
            aria-expanded={isSidebarOpen}
            aria-controls="workspace-board-sidebar"
            data-main-sidebar-toggle="true"
            data-board-switcher="true"
          >
            <span
              data-topbar-board-title="true"
              className="app-board-title min-w-0 truncate text-slate-600"
            >
              {activeBoard?.title || '選擇看板'}
            </span>
            {compactToolbar && <ChevronDown size={15} className="shrink-0" aria-hidden="true" />}
          </button>

          <div
            className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium sm:gap-2"
            data-topbar-context-group="true"
          >
            {isSettingsScopeView && (
              <>
                <ChevronRight size={14} className="hidden text-slate-300 sm:block" />
                <span className="font-bold text-slate-700">設定</span>
                {currentView === 'calendar_subscriptions' ? (
                  <>
                    <ChevronRight size={14} className="text-slate-300" />
                    <span className="font-bold text-slate-500">日曆訂閱</span>
                  </>
                ) : null}
              </>
            )}

            {currentView === 'recycle_bin' ? (
              <>
                <ChevronRight size={14} className="hidden text-slate-300 sm:block" />
                <span className="font-bold text-slate-700">回收桶</span>
              </>
            ) : null}

            {isBoardWorkspaceView && activeWorkspace && activeBoard ? (
              <>
                <h1 className="sr-only" data-topbar-board-heading="true">
                  {activeBoard.title}
                </h1>

                <div
                  className="ml-0 flex shrink-0 items-center gap-1 sm:ml-[10px]"
                  data-topbar-board-controls="true"
                >
                  <ModeSwitcher
                    value={currentView === 'list' ? 'goal' : currentView}
                    options={visibleModeSwitcherOptions}
                    onChange={handleModeChange}
                    disabled={isSelectingMode}
                    disabledTitle="選取模式中無法切換檢視"
                  />

                  {!foldFilters && filters}

                  <div className="ml-1 hidden items-center gap-1 border-l border-slate-300 pl-2 sm:flex" data-history-actions>
                    <button
                      id="btn-undo"
                      type="button"
                      onClick={undo}
                      disabled={!canUndo()}
                      title={canUndo() ? `復原：${lastUndoLabel}\nCtrl+Z` : '沒有可復原的操作'}
                      className={cn(topbarClassNames.iconButton, !canUndo() && 'text-slate-300 hover:border-slate-300 hover:bg-white hover:text-slate-300')}
                    >
                      <Undo2 size={15} />
                    </button>
                    <button
                      id="btn-redo"
                      type="button"
                      onClick={redo}
                      disabled={!canRedo()}
                      title={canRedo() ? `重做：${lastRedoLabel}\nCtrl+Shift+Z` : '沒有可重做的操作'}
                      className={cn(topbarClassNames.iconButton, !canRedo() && 'text-slate-300 hover:border-slate-300 hover:bg-white hover:text-slate-300')}
                    >
                      <Redo2 size={15} />
                    </button>
                  </div>
                </div>
              </>
            ) : null}

            {currentView === 'home' ? (
              <>
                <ChevronRight size={14} className="hidden text-slate-300 sm:block" />
                <span className="font-bold text-slate-700">看板總覽</span>
              </>
            ) : null}
          </div>
        </div>

        <div
          className="relative z-20 flex shrink-0 items-center gap-1 rounded-lg sm:gap-2"
          data-topbar-action-group="true"
        >
          <AgentSettings folded={foldAgent} />
          <NotificationBell />
          <AppMoreMenu
            agentInMenu={foldAgent}
            filters={foldFilters && filters}
            onRefresh={refresh}
            refreshing={refreshing}
            isRecordsView={isRecordsView}
            isSettingsScopeView={isSettingsScopeView}
            showShareAction={isBoardWorkspaceView && Boolean(activeWorkspace && activeBoard)}
            boardMemberCount={boardMemberCount}
            isMeetingRecordUnavailable={isMeetingRecordUnavailable}
            isMeetingMode={isMeetingMode}
            isNonMeetingRecordOpen={isNonMeetingRecordOpen}
            onOpenRecords={handleOpenRecords}
            onOpenSettings={handleOpenSettings}
            onOpenShareDialog={() => setShareDialogOpen(true)}
            onToggleMeetingRecord={handleStartMeetingRecord}
          />
        </div>
      </nav>

      <BoardShareDialog open={isShareDialogOpen} onOpenChange={setShareDialogOpen} />

      <div className="flex flex-1 gap-2 overflow-hidden bg-slate-400 p-2">
        <Sidebar />

        {shouldRenderCrossModeTaskWorkbench ? (
          <TaskInteractionScope
            hostMode={getHostModeFromView(currentView)}
            origin="task-workbench"
            enablePlacementHoverSync={false}
          >
            <TaskWorkbenchPanel />
          </TaskInteractionScope>
        ) : null}

        {shouldRenderQuickIntentTaskWorkbench ? (
          <TaskInteractionScope
            hostMode={getHostModeFromView(currentView)}
            origin="task-workbench"
            enablePlacementHoverSync={false}
          >
            <TaskWorkbenchPanel onClosed={() => setQuickWorkbenchIntentActive(false)} />
          </TaskInteractionScope>
        ) : null}

        <main ref={mainRef} className={`relative flex h-full min-w-0 flex-1 flex-col ${meetingRecordReserveClass}`} data-app-main="true">
          {(pull > 0 || refreshing) && (
            <div role="status" className="pointer-events-none absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-white px-3 py-2 text-sm shadow-md">
              <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin' : ''}
                style={pull ? { transform: `rotate(${pull * 240}deg)` } : undefined} />
              {refreshing ? '重新整理中…' : pull === 1 ? '放開即可重新整理' : '下拉重新整理'}
            </div>
          )}
          {children}
        </main>

        <RecordSidebar />
        <RagSidebar />
      </div>

        <GlobalContextMenu key={JSON.stringify([activeWorkspaceId, activeBoardId])} />
        <TaskDescriptionHoverCard />
      </div>
    </PanelPreviewProvider>
  );
};

export default MainLayout;
