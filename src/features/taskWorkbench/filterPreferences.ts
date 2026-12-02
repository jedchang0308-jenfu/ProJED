import { decodePersistedTaskFilters, normalizeTaskFilters, type TaskFilterQuery } from '../taskFilters';
import { getAccountScopedStorageKey, getAccountBoardScopedStorageKey, writeStorageJson } from '../../utils/accountScopedStorage';
import { readTaskWorkbenchFilterPrefs, TASK_WORKBENCH_FILTER_PREFS_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_V2_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_V5_KEY, type TaskWorkbenchFilterPrefs } from './preferences';

export const WORKBENCH_SELECTION_KEY = 'projed-workbench-selection:v1';
export const WORKBENCH_BOARD_FILTER_KEY = 'projed-workbench-board-filter:v1';
export const WORKBENCH_MIGRATION_KEY = 'projed-workbench-filter-migration:v1';

const readJson = (key: string) => {
  const raw = window.localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
};

export const readWorkbenchFilters = (accountId: string): TaskWorkbenchFilterPrefs => {
  try {
    const selection = readJson(getAccountScopedStorageKey(WORKBENCH_SELECTION_KEY, accountId)!);
    if (!selection || selection.version !== 1 || !(selection.boardId === null || typeof selection.boardId === 'string')) throw new Error('selection');
    const filtersByBoardId: Record<string, TaskFilterQuery> = {};
    const prefix = `${getAccountScopedStorageKey(WORKBENCH_BOARD_FILTER_KEY, accountId)}:board:`;
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const boardId = decodeURIComponent(key.slice(prefix.length));
      const record = readJson(key);
      const decoded = decodePersistedTaskFilters(record?.filters, 6);
      if (!boardId || record?.version !== 1 || decoded.kind !== 'valid') throw new Error('filters');
      filtersByBoardId[boardId] = decoded.filters;
    }
    return { selectedBoardId: selection.boardId, filtersByBoardId, locked: false, warning: null };
  } catch {
    return { selectedBoardId: null, filtersByBoardId: {}, locked: true, warning: '所有任務篩選偏好無法讀取，原始資料已保留。' };
  }
};

// All new writers require the completion marker. Web Locks serializes first-use
// migration across tabs, so a resumed migration cannot overwrite a user's edit.
export const initializeWorkbenchFilters = async (accountId: string): Promise<TaskWorkbenchFilterPrefs> => {
  try {
    if (!navigator.locks) throw new Error('locks unavailable');
    return await navigator.locks.request(`projed-workbench-filters:${accountId}`, () => {
      const markerKey = getAccountScopedStorageKey(WORKBENCH_MIGRATION_KEY, accountId)!;
      const marker = readJson(markerKey);
      if (marker !== null) {
        if (marker.version !== 1) throw new Error('migration version');
        return readWorkbenchFilters(accountId);
      }
      // Do not reinterpret malformed legacy JSON as an empty first-use profile.
      for (const key of [TASK_WORKBENCH_FILTER_PREFS_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_V5_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_V2_KEY]) {
        const scopedKey = getAccountScopedStorageKey(key, accountId)!;
        if (window.localStorage.getItem(scopedKey) !== null) { readJson(scopedKey); break; }
      }
      if (!window.localStorage.getItem(getAccountScopedStorageKey(TASK_WORKBENCH_FILTER_PREFS_KEY, accountId)!)) {
        for (const key of [LEGACY_TASK_WORKBENCH_FILTER_PREFS_V2_KEY, LEGACY_TASK_WORKBENCH_FILTER_PREFS_KEY]) readJson(key);
      }
      const legacy = readTaskWorkbenchFilterPrefs(accountId, true);
      if (legacy.locked) return legacy;
      const selectionKey = getAccountScopedStorageKey(WORKBENCH_SELECTION_KEY, accountId)!;
      if (readJson(selectionKey) === null && !writeStorageJson(selectionKey, { version: 1, boardId: legacy.selectedBoardId })) throw new Error('write selection');
      for (const [boardId, filters] of Object.entries(legacy.filtersByBoardId)) {
        const key = getAccountBoardScopedStorageKey(WORKBENCH_BOARD_FILTER_KEY, accountId, boardId)!;
        if (readJson(key) === null && !writeStorageJson(key, { version: 1, filters: normalizeTaskFilters(filters) })) throw new Error('write filters');
      }
      const readback = readWorkbenchFilters(accountId);
      if (readback.locked) return readback;
      if (!writeStorageJson(markerKey, { version: 1 })) throw new Error('write marker');
      return readback;
    });
  } catch {
    return { selectedBoardId: null, filtersByBoardId: {}, locked: true, warning: '所有任務篩選偏好尚未完成儲存，請重試。原始資料已保留。' };
  }
};

const canWrite = (accountId: string) => {
  try { return readJson(getAccountScopedStorageKey(WORKBENCH_MIGRATION_KEY, accountId)!)?.version === 1; } catch { return false; }
};

export const saveWorkbenchSelection = (accountId: string, boardId: string | null) => canWrite(accountId)
  && writeStorageJson(getAccountScopedStorageKey(WORKBENCH_SELECTION_KEY, accountId), { version: 1, boardId });

export const saveWorkbenchBoardFilters = (accountId: string, boardId: string, filters: TaskFilterQuery) => canWrite(accountId)
  && writeStorageJson(getAccountBoardScopedStorageKey(WORKBENCH_BOARD_FILTER_KEY, accountId, boardId), { version: 1, filters: normalizeTaskFilters(filters) });
