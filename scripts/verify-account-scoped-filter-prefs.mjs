import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

// Run the versioned storage, migration and remote sync cases. Any failing case exits nonzero.
execFileSync(process.execPath,['--import','tsx','scripts/verify-dev-118-task-filter-migration.ts'],{stdio:'inherit'});
const read = (file) => readFileSync(resolve(file), 'utf8');
const source = {
  storage: read('src/features/taskFilters/storage.ts'),
  accountStorage: read('src/utils/accountScopedStorage.ts'),
  boardStore: read('src/store/useBoardStore.ts'),
  tagStore: read('src/store/useTagStore.ts'),
  taskFilterStore: read('src/store/useTaskFilterStore.ts'),
  preferenceRepository: read('src/features/taskFilters/preferenceRepository.ts'),
  app: read('src/App.tsx'),
  workbenchStorage: read('src/features/taskWorkbench/filterPreferences.ts'),
  workbenchPrefs: read('src/features/taskWorkbench/preferences.ts'),
  workbenchPanel: read('src/components/TaskWorkbenchPanel.tsx'),
  workbenchCommands: read('src/components/taskWorkbenchPanelCommands.ts'),
  calendarService: read('src/services/supabase/calendarSubscriptionService.ts'),
  calendarRls: read('supabase/migrations/20260527064347_calendar_subscriptions.sql'),
};

const checks = [
  [
    'account-scoped localStorage keys encode the authenticated account',
    source.accountStorage.includes('getAccountScopedStorageKey') &&
      source.accountStorage.includes('encodeURIComponent(accountId)'),
  ],
  [
    'board filter cache and journal use exact account-board migration keys',
    source.accountStorage.includes('getAccountBoardScopedStorageKey') &&
      source.storage.includes("LEGACY_BOARD_TASK_FILTER_CACHE_V5_STORAGE_KEY = 'projed-task-filters:v5'") &&
      source.storage.includes("BOARD_TASK_FILTER_CACHE_STORAGE_KEY = 'projed-task-filters:v6'") &&
      source.storage.includes("LEGACY_BOARD_TASK_FILTER_PENDING_V5_STORAGE_KEY = 'projed-task-filter-pending:v5'") &&
      source.storage.includes("BOARD_TASK_FILTER_PENDING_STORAGE_KEY = 'projed-task-filter-pending:v6'") &&
      source.storage.includes("LEGACY_BOARD_TASK_FILTER_CACHE_STORAGE_KEY = 'projed-task-filters:v4'") &&
      source.storage.includes('getAccountBoardScopedStorageKey(BOARD_TASK_FILTER_CACHE_STORAGE_KEY, accountId, boardId)') &&
      source.storage.includes('getAccountBoardScopedStorageKey(BOARD_TASK_FILTER_PENDING_STORAGE_KEY, accountId, boardId)') &&
      !source.storage.includes('writeStorageJson(BOARD_TASK_FILTER_STORAGE_KEY') &&
      !source.storage.includes('writeStorageJson(LEGACY_BOARD_FILTER_STORAGE_KEY'),
  ],
  [
    'legacy board filters are discarded only after display readback and migration marker',
    source.storage.includes('extractLegacyDisplaySettings') &&
      source.storage.includes('if (!writeStorageJson(displayKey(accountId), payload)) return false') &&
      source.storage.includes('readback?.version !== 4 || !sameCanonical(normalizeTaskDisplaySettings(readback.displaySettings), displaySettings)') &&
      source.storage.includes('BOARD_TASK_FILTER_MIGRATION_MARKER_KEY') &&
      source.storage.includes('legacyCandidates.forEach'),
  ],
  [
    'display and task filter stores hydrate only after account-board scope is known',
    source.boardStore.includes('hydrateTaskDisplayPrefs') &&
      !source.boardStore.includes('statusFilters:') &&
      !source.tagStore.includes('selectedTagIds:') &&
      source.taskFilterStore.includes('activateScope: async (accountId, boardId)') &&
      source.app.includes('useBoardStore.getState().hydrateTaskDisplayPrefs()') &&
      source.app.includes('visibleFilterBoard(userId, loadedAccount, workspaces, activeWorkspaceId, activeBoardId)') &&
      source.app.includes('useTaskFilterStore.getState().activateScope(userId, filterBoardId)'),
  ],
  [
    'workbench panel stays account-scoped and filters use v6 without cloud coupling',
    source.workbenchPrefs.includes("TASK_WORKBENCH_PANEL_PREFS_KEY = 'projed-task-workbench-panel:v2'") &&
      source.workbenchPrefs.includes("LEGACY_TASK_WORKBENCH_FILTER_PREFS_V5_KEY = 'projed-task-workbench-filters:v5'") &&
      source.workbenchPrefs.includes("TASK_WORKBENCH_FILTER_PREFS_KEY = 'projed-task-workbench-filters:v6'") &&
      source.workbenchPrefs.includes('getAccountScopedStorageKey') &&
      source.workbenchPanel.includes('useAuthStore(state => state.user?.uid ?? null)') &&
      source.workbenchPanel.includes('saveWorkbenchBoardFilters(accountId, boardId, filters)') &&
      source.workbenchStorage.includes('getAccountBoardScopedStorageKey(WORKBENCH_BOARD_FILTER_KEY, accountId, boardId)') &&
      !source.workbenchStorage.includes('taskFilterPreferenceService') &&
      source.workbenchCommands.includes('useAuthStore.getState().user?.uid') &&
      !source.workbenchPrefs.includes('taskFilterPreferenceService'),
  ],
  [
    'legacy workbench filters migrate while selected board survives verified migration',
    source.workbenchPrefs.includes('LEGACY_TASK_WORKBENCH_FILTER_PREFS_V2_KEY') &&
      source.workbenchPrefs.includes('selectedBoardId: typeof legacyRecord.selectedBoardId') &&
      source.workbenchPrefs.includes('filtersByBoardId: migratedFilters') &&
      source.workbenchPrefs.includes('decodeEnvelope(readStorageJson<unknown>(scopedKey), 6)') &&
      source.workbenchPrefs.includes('readback.selectedBoardId === migrated.selectedBoardId') &&
      source.workbenchPrefs.includes('JSON.stringify(readback.filtersByBoardId) === JSON.stringify(migrated.filtersByBoardId)') &&
      source.workbenchPrefs.includes('legacyCandidates.forEach'),
  ],
  [
    'calendar subscription filters are server-side and owner-scoped',
    source.calendarService.includes(".from('calendar_subscriptions')") &&
      source.calendarService.includes('owner_user_id: ownerUserId') &&
      source.calendarRls.includes('owner_user_id = (select auth.uid())'),
  ],
];

const failed = checks.filter(([, ok]) => !ok);
console.log(JSON.stringify({
  ok: failed.length === 0,
  summary: { pass: checks.length - failed.length, fail: failed.length },
  results: checks.map(([name, ok]) => ({ name, ok })),
}, null, 2));

if (failed.length > 0) process.exit(1);
