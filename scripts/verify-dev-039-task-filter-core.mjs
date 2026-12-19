import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = {
  types: 'src/features/taskFilters/types.ts',
  defaults: 'src/features/taskFilters/defaults.ts',
  predicates: 'src/features/taskFilters/predicates.ts',
  deferredRefresh: 'src/features/taskFilters/deferredRefresh.ts',
  resultProjection: 'src/features/taskFilters/resultProjection.ts',
  assigneeOptions: 'src/features/taskFilters/assigneeOptions.ts',
  describe: 'src/features/taskFilters/describe.ts',
  storage: 'src/features/taskFilters/storage.ts',
  index: 'src/features/taskFilters/index.ts',
  utilsTaskFilters: 'src/utils/taskFilters.ts',
  boardStore: 'src/store/useBoardStore.ts',
  wbsStore: 'src/store/useWbsStore.ts',
  tagStore: 'src/store/useTagStore.ts',
  taskFilterStore: 'src/store/useTaskFilterStore.ts',
  statusFilterBar: 'src/components/ui/StatusFilterBar.tsx',
  mainLayout: 'src/components/MainLayout.tsx',
  app: 'src/App.tsx',
  sidebar: 'src/components/Sidebar.tsx',
  typesIndex: 'src/types/index.ts',
  localTestEnvironment: 'src/utils/localTestEnvironment.ts',
  taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
  taskWorkbenchPlacement: 'src/features/taskWorkbench/placement.ts',
  legacyInboxMigration: 'src/features/taskWorkbench/legacyInboxMigration.ts',
  quickCaptureStore: 'src/store/useQuickCaptureStore.ts',
  wbsListView: 'src/components/Wbs/WbsListView.tsx',
  wbsNodeItem: 'src/components/Wbs/WbsNodeItem.tsx',
  boardView: 'src/components/BoardView.tsx',
  kanbanColumn: 'src/components/Wbs/KanbanColumn.tsx',
  kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
  kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
  ganttView: 'src/components/GanttView.tsx',
  calendarView: 'src/components/CalendarView.tsx',
  mindMapTree: 'src/components/MindMap/mindMapTree.ts',
  mindMapView: 'src/components/MindMap/MindMapView.tsx',
  packageJson: 'package.json',
  spec: 'ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md',
  qa: 'ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md',
  devTask: 'ai-doc/dev_task.md',
  documentationMap: 'ai-doc/documentation_map.md',
  backlog: 'ai-doc/backlog.md',
  browserVerifier: 'scripts/verify-dev-039-task-filter-core-browser.pw.js',
  placementVerifier: 'scripts/verify-dev-039-task-workbench-placement-lanes.mjs',
  placementBrowserVerifier: 'scripts/verify-dev-039-task-workbench-placement-lanes-browser.pw.js',
  crossModeBrowserVerifier: 'scripts/verify-dev-039-task-workbench-cross-mode-browser.pw.js',
  parityVerifier: 'scripts/verify-dev-039-filter-result-parity.mjs',
  parityBrowserVerifier: 'scripts/verify-dev-039-filter-result-parity-browser.pw.js',
};

const read = file => readFileSync(resolve(file), 'utf8');
const results = [];
const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

for (const [label, file] of Object.entries(files)) {
  assert(`file exists:${label}`, existsSync(resolve(file)), file);
}

const source = Object.fromEntries(
  Object.entries(files)
    .filter(([, file]) => existsSync(resolve(file)))
    .map(([label, file]) => [label, read(file)]),
);

const taskWorkbenchFilterControlsStart = source.taskWorkbench?.indexOf('const WorkbenchFilterControls') ?? -1;
const taskWorkbenchPanelStart = source.taskWorkbench?.indexOf('const TaskWorkbenchPanel') ?? -1;
const taskWorkbenchBoardSelectIndex = source.taskWorkbench?.indexOf('data-task-workbench-board-select="true"') ?? -1;

assert(
  'task filter shared core exposes canonical types/defaults/predicate/summary/storage',
  (source.types.includes('TaskFilterQuery') || source.types.includes('TaskFilterState')) &&
    source.types.includes('TaskDisplaySettings') &&
    !source.types.includes('TaskWorkbenchFilterProfile') &&
    source.defaults.includes('TASK_STATUS_OPTIONS') &&
    source.defaults.includes('createDefaultTaskFilters') &&
    source.defaults.includes('version: 6') &&
    source.defaults.includes("mode: 'all'") &&
    !source.defaults.includes('createDefaultTaskWorkbenchProfile') &&
    source.predicates.includes('matchesTaskFilters') &&
    source.predicates.includes('matchesKeywordFilter') &&
    source.resultProjection.includes('projectTaskFilterResults') &&
    source.resultProjection.includes('matchedTaskIds') &&
    source.assigneeOptions.includes('createBoardAssigneeFilterOptions') &&
    source.describe.includes('countActiveTaskFilters') &&
    source.describe.includes('describeTaskFilters') &&
    source.storage.includes("BOARD_TASK_FILTER_STORAGE_KEY = 'projed-task-filters:v1'") &&
    source.storage.includes('BOARD_TASK_FILTER_PREFS_VERSION = 6') &&
    (source.storage.includes('migrateLegacyDefaultTaskFilters') || source.storage.includes('migrateLegacyTaskFilterStateV4')) &&
    !source.storage.includes('TASK_WORKBENCH_FILTER_PROFILES_STORAGE_KEY') &&
    !source.storage.includes('readTaskWorkbenchProfiles') &&
    !source.storage.includes('writeTaskWorkbenchProfiles') &&
    source.index.includes("export * from './predicates'") &&
    source.index.includes("export * from './resultProjection'") &&
    source.index.includes("export * from './assigneeOptions'"),
);

assert(
  'legacy task filter utils re-export shared core',
  source.utilsTaskFilters.includes("from '../features/taskFilters'") &&
    source.utilsTaskFilters.includes('matchesTaskFilters'),
);
const taskChecklistTreeSource = read('src/components/Wbs/TaskChecklistTree.tsx');

const filterTriggerIndex = source.mainLayout?.indexOf('<StatusFilterBar') ?? -1;
const undoButtonIndex = source.mainLayout?.indexOf('id="btn-undo"') ?? -1;

assert(
  'only status changes that alter current filter membership defer projection until refresh',
  source.deferredRefresh.includes('deferredStatusesByTaskId') &&
    source.deferredRefresh.includes('pendingOperationsByTaskId') &&
    source.deferredRefresh.includes('baselineStatus') &&
    source.deferredRefresh.includes('reconcileStatusOperation') &&
    source.deferredRefresh.includes('applyPendingStatusChanges') &&
    source.predicates.includes('getDeferredTaskStatusForFilters') &&
    source.predicates.includes('matchesTaskFiltersWithStatus') &&
    source.wbsStore.includes('const affectsFilterResult') &&
    source.wbsStore.includes('matchesTaskFiltersWithStatus(currentNode, taskFilters, change.baselineStatus)') &&
    source.wbsStore.includes('reconcileStatusOperation(') &&
    source.mainLayout.includes('selectPendingTaskFilterRefreshCount') &&
    source.mainLayout.includes('useTaskFilterStore.getState().refreshProjection()') &&
    source.wbsStore.includes('useTaskFilterStore.getState().filters'),
);

assert(
  'toolbar refresh is a compound filter control with minimal copy, badge and mobile icon',
  filterTriggerIndex >= 0 &&
    undoButtonIndex > filterTriggerIndex &&
    source.mainLayout.includes('pendingUpdateCount={pendingTaskFilterRefreshCount}') &&
    source.mainLayout.includes('onApplyPendingUpdate={handleApplyTaskFilterRefresh}') &&
    source.statusFilterBar.includes('data-task-filter-control-group="true"') &&
    source.statusFilterBar.includes('data-task-filter-control-pending=') &&
    source.statusFilterBar.includes('onClick={onApplyPendingUpdate}') &&
    source.statusFilterBar.includes('<span className="hidden sm:inline">更新</span>') &&
    source.statusFilterBar.includes('data-task-filter-update-count="true"') &&
    source.statusFilterBar.includes('className="sm:hidden"') &&
    source.statusFilterBar.includes("更新篩選結果（' + pendingUpdateCount"),
);

assert(
  'task filter ownership is independent from board display and tag data stores',
  source.boardStore.includes('readBoardTaskDisplaySettings') &&
    source.boardStore.includes('writeBoardTaskDisplaySettings') &&
    !source.boardStore.includes('statusFilters:') &&
    !source.boardStore.includes('selectedAssigneeIds:') &&
    !source.tagStore.includes('selectedTagIds:') &&
    (source.taskFilterStore.includes('filters: TaskFilterQuery') || source.taskFilterStore.includes('filters: TaskFilterState')) &&
    source.taskFilterStore.includes('setQuery: filters =>') &&
    source.taskFilterStore.includes('clearTagFilters') &&
    source.taskFilterStore.includes('clearAssigneeFilters'),
);

assert(
  'StatusFilterBar separates display settings from active task filter count',
  source.statusFilterBar.includes('countActiveTaskFilters') &&
    source.statusFilterBar.includes('data-task-display-settings="true"') &&
    source.statusFilterBar.includes('data-active-task-filter-count={activeFilterCount}') &&
    source.statusFilterBar.includes('const hasActiveFilter = activeFilterCount > 0') &&
    !source.statusFilterBar.includes('!showDependencies || !showTags'),
);

assert('wbsListView uses canonical projection', source.wbsListView.includes('projectTaskFilterResults') && source.wbsListView.includes('filterProjection={filterProjection}'));
assert('wbsNodeItem uses canonical visible IDs', source.wbsNodeItem.includes('filterProjection.visibleTaskIds.has(n.id)') && !source.wbsNodeItem.includes('matchesTaskFilters'));
assert('ganttView uses canonical projection', source.ganttView.includes('projectTaskFilterResults') && source.ganttView.includes('visibleTaskIds: filterProjection.visibleTaskIds'));
assert('calendarView uses canonical projection', source.calendarView.includes('projectTaskFilterResults') && source.calendarView.includes('visibleTaskIds: filterProjection.visibleTaskIds'));
assert('mindMapTree uses canonical visible IDs', source.mindMapTree.includes('visibleTaskIds') && !source.mindMapTree.includes('matchesTaskFilters'));

assert(
  'board hierarchy uses filter result projection so matching descendants keep context ancestors visible',
  source.boardView.includes('projectTaskFilterResults') &&
    source.boardView.includes('filterProjection.visibleTaskIds.has(n.id)') &&
    source.kanbanColumn.includes('filterProjection.visibleTaskIds.has(child.id)') &&
    (source.kanbanChecklist.includes('filterProjection.visibleTaskIds.has(n.id)') || taskChecklistTreeSource.includes('filterProjection.visibleTaskIds.has(n.id)')) &&
    source.kanbanCard.includes('filterProjection={filterProjection}') &&
    !source.kanbanColumn.includes('matchesTaskFilters') &&
    !source.kanbanChecklist.includes('matchesTaskFilters'),
);

assert(
  'Gantt and Calendar consume the complete task-filter store object',
  source.ganttView.includes('useTaskFilterStore(state => state.filters)') &&
    source.calendarView.includes('useTaskFilterStore(state => state.filters)') &&
    !source.ganttView.includes('useTagStore') &&
    !source.calendarView.includes('useTagStore'),
);

assert(
  'mindmap mode exposes the task filter entry',
  source.mainLayout.includes("['list', 'mindmap', 'board', 'goal', 'gantt', 'calendar'].includes(currentView)") &&
    source.mindMapView.includes('useTaskFilterStore(state => state.filters)') &&
    source.mindMapView.includes('projectTaskFilterResults') &&
    source.mindMapTree.includes('visibleTaskIds'),
);

assert(
  'Task Workbench stays inline across task perspectives while BoardView retains drag integration',
  source.taskWorkbench.includes('data-task-workbench-panel="true"') &&
    source.taskWorkbench.includes('data-task-workbench-board-select="true"') &&
    source.taskWorkbench.includes('data-task-workbench-filter-toggle="true"') &&
    source.taskWorkbench.includes('data-task-workbench-filter-popover="true"') &&
    source.taskWorkbench.includes('data-task-workbench-filter-panel="true"') &&
    source.taskWorkbench.includes('data-task-workbench-task-card="true"') &&
    (source.taskWorkbench.includes('filterProjectionByBoardId.get(task.boardId)?.matchedTaskIds.has(task.id)') ||
      (source.taskWorkbench.includes('readWorkbenchTasks(boardScopeIds)') && source.taskWorkbench.includes('matchedTaskIds.add(taskId)'))) &&
    source.taskWorkbench.includes("source: 'task-workbench'") &&
    source.boardView.includes('<TaskWorkbenchPanel') &&
    source.boardView.includes("activeData?.source === 'task-workbench'") &&
    source.mainLayout.includes('<TaskWorkbenchPanel') &&
    source.mainLayout.includes("currentView !== 'board'") &&
    source.mainLayout.includes('if (!isTaskFilterView) setView') &&
    !source.app.includes("case 'task_workbench'") &&
    !source.typesIndex.includes("'task_workbench'") &&
    source.mainLayout.includes('data-mobile-task-workbench-nav-entry="true"') &&
    source.mainLayout.includes('toggleTaskWorkbenchPanel') &&
    !source.sidebar.includes('data-sidebar-task-workbench-button="true"') &&
    !source.localTestEnvironment.includes("'task_workbench'"),
);

assert(
  'Task Workbench keeps board selection inside the filter overlay button',
  taskWorkbenchFilterControlsStart >= 0 &&
    taskWorkbenchPanelStart > taskWorkbenchFilterControlsStart &&
    taskWorkbenchBoardSelectIndex > taskWorkbenchFilterControlsStart &&
    taskWorkbenchBoardSelectIndex < taskWorkbenchPanelStart &&
    source.taskWorkbench.includes('boardOptions: BoardOption[]') &&
    source.taskWorkbench.includes('boardOptions={boardOptions}') &&
    source.taskWorkbench.includes('selectedBoardId={selectedBoardId}') &&
    source.taskWorkbench.includes('await initializeWorkbenchFilters(accountId)') &&
    source.taskWorkbench.includes('readWorkbenchFilters(accountId)') &&
    source.taskWorkbench.includes('saveWorkbenchSelection(accountId, boardId)') &&
    source.taskWorkbench.includes('saveWorkbenchBoardFilters(accountId, boardId, snapshot)') &&
    source.taskWorkbench.includes('readTaskWorkbenchPanelPrefs') &&
    source.taskWorkbench.includes('onSelectedBoardChange={handleSelectedBoardChange}'),
);

assert(
  'Task Workbench removes crossed-out explanatory UI copy',
  !source.taskWorkbench.includes('data-task-workbench-source-summary="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-selected-board="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-filter-summary="true"') &&
    !source.taskWorkbench.includes('資料來源：目前已載入任務集合') &&
    !source.taskWorkbench.includes('清單跨看板顯示') &&
    !source.taskWorkbench.includes('真正全部可見任務查詢留待 Phase 2') &&
    !source.taskWorkbench.includes('設定：') &&
    !source.taskWorkbench.includes('同任務功能') &&
    !source.taskWorkbench.includes('拖到所選看板') &&
    !source.taskWorkbench.includes('全部看板') &&
    !source.taskWorkbench.includes('拖到已歸位看板') &&
    !source.taskWorkbench.includes('拖到此看板定位'),
);

assert(
  'Task Workbench restores unplaced task lane outside board filters with legacy inbox migration',
  source.taskWorkbench.includes("from '../store/useQuickCaptureStore'") &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-section="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-modal-add="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-unclassified-input="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-unclassified-add="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-list="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-item') &&
    source.taskWorkbench.includes('data-task-workbench-unplaced-lane="true"') &&
    source.taskWorkbench.includes('data-task-workbench-placed-board-lane="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unplaced-task-card') &&
    source.taskWorkbench.includes('data-task-workbench-placed-task-card') &&
    source.taskWorkbench.includes('selectOwnedLegacyInboxItems(inboxItems, accountId)') &&
    source.legacyInboxMigration.includes('item.createdBy === accountId') &&
    source.legacyInboxMigration.includes("item.captureStatus === 'untriaged'") &&
    source.legacyInboxMigration.includes('!item.promotedTaskNodeId') &&
    source.taskWorkbench.includes('createUnplacedTaskNodeFromInboxItem') &&
    source.taskWorkbenchPlacement.includes('TASK_WORKBENCH_UNPLACED_BOARD_ID') &&
    source.quickCaptureStore.includes("const QUICK_CAPTURE_STORAGE_KEY = 'projed.quickCapture.inboxItems'") &&
    source.quickCaptureStore.includes("captureStatus: 'untriaged'") &&
    source.quickCaptureStore.includes('markPromoted'),
);

assert(
  'Task Workbench avoids profile/save/copy UI and storage',
  !source.taskWorkbench.includes('data-task-workbench-profile') &&
    !source.taskWorkbench.includes('readTaskWorkbenchProfiles') &&
    !source.taskWorkbench.includes('writeTaskWorkbenchProfiles') &&
    !source.taskWorkbench.includes('writeTaskWorkbenchActiveProfileId') &&
    !source.taskWorkbench.includes('TaskWorkbenchFilterProfile') &&
    !source.taskWorkbench.includes('設定檔') &&
    !source.taskWorkbench.includes('複製') &&
    // Failed autosave has a warning and retry action, not a manual save control.
    !source.taskWorkbench.replaceAll("'此變更尚未儲存'", '').includes('儲存') &&
    !source.taskWorkbench.includes('另存') &&
    !source.taskWorkbench.includes('看板專屬') &&
    !source.taskWorkbench.replace(/全域任務平台/g, '').includes('全域'),
);

assert(
  'Task Workbench avoids forbidden source-scope and placement filter schema',
  !source.taskWorkbench.includes('目前工作區') &&
    !source.taskWorkbench.includes('目前看板') &&
    !source.taskWorkbench.includes('placementFilter') &&
    !source.taskWorkbench.includes('customWorkspaceIds') &&
    !source.taskWorkbench.includes('customBoardIds') &&
    !source.taskWorkbench.includes("scope: 'workspace'") &&
    !source.taskWorkbench.includes("scope: 'board'"),
);

assert(
  'DEV-039 documents capture all-phase coverage and authorization boundary',
  source.spec.includes('All-Phase Coverage Matrix') &&
    source.spec.includes('Deferred Scope Audit') &&
    source.qa.includes('All-Phase QA Coverage Matrix') &&
    source.qa.includes('Phase Exit Decision Rules') &&
    source.devTask.includes('DEV-039 [交付點] [驗證中]') &&
    source.devTask.includes('完成任務 filter core、跨看板工作台、row-root parity') &&
    source.documentationMap.includes('All-Phase Coverage Complete') &&
    source.qa.includes('DEV-090 Board-filter Follow-up Superseded by QA-DEV-090') &&
    source.backlog.includes('All-Phase Coverage Matrix'),
);

assert(
  'package scripts are registered',
  source.packageJson.includes('"verify:dev-039-task-filter-core"') &&
    source.packageJson.includes('"verify:dev-039-task-filter-core-browser"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-placement-lanes"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-placement-lanes-browser"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-cross-mode-browser"') &&
    source.packageJson.includes('"verify:dev-039-filter-result-parity"') &&
    source.packageJson.includes('"verify:dev-039-filter-result-parity-browser"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-cross-board-source"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-cross-board-source-browser"') &&
    source.browserVerifier.includes('task-workbench-board-filter') &&
    source.placementVerifier.includes('placement helper defines local unplaced task identity') &&
    source.placementBrowserVerifier.includes('task-workbench-placement-lanes') &&
    source.parityVerifier.includes('result projection exposes canonical matched and context-only sets') &&
    source.parityBrowserVerifier.includes('dev039-filter-parity-leaf'),
);

const failed = results.filter(result => !result.ok);

console.log(JSON.stringify({
  ok: failed.length === 0,
  summary: {
    pass: results.length - failed.length,
    fail: failed.length,
  },
  results,
}, null, 2));

if (failed.length > 0) {
  process.exit(1);
}
