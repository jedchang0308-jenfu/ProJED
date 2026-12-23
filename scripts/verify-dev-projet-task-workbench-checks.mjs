import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["039-task-workbench-cross-board-source", check039TaskWorkbenchCrossBoardSource],
  ["039-task-workbench-cross-device", check039TaskWorkbenchCrossDevice],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check039TaskWorkbenchCrossBoardSource() {
  const files = {
    taskWorkbenchSource: 'src/features/taskWorkbench/source.ts',
    taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
    resultProjection: 'src/features/taskFilters/resultProjection.ts',
    wbsStore: 'src/store/useWbsStore.ts',
    dataBackend: 'src/services/dataBackend.ts',
    firestoreService: 'src/services/firestoreService.ts',
    localTestService: 'src/services/localTestService.ts',
    supabaseSync: 'src/hooks/useSupabaseSync.ts',
    firestoreSync: 'src/hooks/useFirestoreSync.ts',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md',
    qa: 'ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md',
    devTask: 'ai-doc/dev_task.md',
    documentationMap: 'ai-doc/documentation_map.md',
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

  assert(
    'workbench source exposes cross-board list helpers',
    source.taskWorkbenchSource.includes('listWorkbenchTasks') &&
      source.taskWorkbenchSource.includes('isTaskWorkbenchSortableTask') &&
      source.taskWorkbenchSource.includes("task.nodeType !== 'group'") &&
      source.taskWorkbenchSource.includes('nodeService.listByProject') &&
      source.taskWorkbenchSource.includes('Promise.all') &&
      source.taskWorkbenchSource.includes('loadedBoardIds') &&
      source.taskWorkbenchSource.includes('failedBoardIds') &&
      source.taskWorkbenchSource.includes('results.flatMap(result => result.tasks)'),
  );

  assert(
    'generic nodeService exposes listByProject for all supported backends',
    source.dataBackend.includes('listByProject: (workspaceId: string, boardId: string, signal?: AbortSignal): Promise<TaskNode[]>') &&
      source.dataBackend.includes('httpDomainReadService.listTasks(workspaceId, boardId, signal)') &&
      source.dataBackend.includes('localTestNodeService.listByProject(workspaceId, boardId)') &&
      source.dataBackend.includes('supabaseNodeService.listByProject(workspaceId, boardId, signal)') &&
      source.dataBackend.includes('firestoreNodeService.listByProject(workspaceId, boardId)') &&
      source.firestoreService.includes('listByProject: async (wsId: string, bId: string): Promise<TaskNode[]>') &&
      source.firestoreService.includes("collection(db, 'workspaces', wsId, 'boards', bId, 'nodes')") &&
      source.localTestService.includes('listByProject: async (workspaceId: string, boardId: string): Promise<TaskNode[]>') &&
      source.localTestService.includes('node.workspaceId === workspaceId && node.boardId === boardId'),
  );

  assert(
    'local-test node sanitizer does not re-root missing-parent or cycle nodes into visible containers',
    source.localTestService.includes("current === 'root' || current === node.boardId") &&
      source.localTestService.includes('isArchived: true') &&
      !source.localTestService.includes("nodeType: node.nodeType === 'milestone' ? 'milestone' : 'group'"),
  );

  assert(
    'WBS setNodes supports board-scoped replacement without overwriting cross-board source',
    source.wbsStore.includes('export type SetNodesOptions') &&
      source.wbsStore.includes('scopeBoardIds?: string[]') &&
      source.wbsStore.includes('preserveOutOfScope?: boolean') &&
      source.wbsStore.includes('setNodes: (nodes: TaskNode[], options?: SetNodesOptions) => void') &&
      source.wbsStore.includes('mergeLocalUnplacedTasksForSetNodes(') &&
      source.wbsStore.includes('currentState.nodes,') &&
      source.wbsStore.includes('currentState.pendingPlacementNodeIds,') &&
      source.wbsStore.includes('options.preserveOutOfScope') &&
      source.wbsStore.includes('const hasScopedBoards = scopedBoardIds.size > 0') &&
      source.wbsStore.includes('scopedBoardIds.has(task.boardId)'),
  );

  assert(
    'active board sync preserves out-of-scope workbench boards',
    source.supabaseSync.includes('scopeBoardIds: [activeBoardId]') &&
      source.supabaseSync.includes('preserveOutOfScope: true') &&
      source.firestoreSync.includes('scopeBoardIds: [activeBoardId]') &&
      source.firestoreSync.includes('preserveOutOfScope: true'),
  );

  assert(
    'TaskWorkbenchPanel loads all boardOptions and does not source placed tasks from active board only',
    source.taskWorkbench.includes("from '../features/taskWorkbench/source'") &&
      source.taskWorkbench.includes('listWorkbenchTasks(boardOptions)') &&
      source.taskWorkbench.includes('setNodes(workbenchSource.tasks, {') &&
      source.taskWorkbench.includes('scopeBoardIds: workbenchSource.loadedBoardIds') &&
      source.taskWorkbench.includes('preserveOutOfScope: workbenchSource.failedBoardIds.length > 0') &&
      source.taskWorkbench.includes('showContainersInAllTasks') &&
      source.taskWorkbench.includes('data-task-workbench-show-containers-toggle="true"') &&
      source.taskWorkbench.includes('isTaskWorkbenchSortableTask(task)') &&
      source.taskWorkbench.includes('!panelPrefs.showContainersInAllTasks && !isTaskWorkbenchSortableTask(task)') &&
      source.taskWorkbench.includes('boardScopeIds') &&
      ((source.taskWorkbench.includes('boardScopeIdSet.has(task.boardId)') &&
        source.taskWorkbench.includes('isTaskEffectivelyVisible(task, nodes, { boardId: task.boardId })') &&
        source.taskWorkbench.includes('filterProjectionByBoardId.get(task.boardId)?.matchedTaskIds.has(task.id)')) ||
        (source.taskWorkbench.includes('readWorkbenchTasks(boardScopeIds)') && source.taskWorkbench.includes('workbenchProjectionByBoardId') && source.taskWorkbench.includes('matchedTaskIds.add(taskId)'))) &&
      source.taskWorkbench.includes('sortTasksByDueDate(visiblePlacedTasks)') &&
      source.taskWorkbench.includes('tasks={unplacedTasks}') &&
      source.taskWorkbench.includes('placement="placed"') &&
      (source.taskWorkbench.includes('filterProjectionByBoardId.get(task.boardId)?.matchedTaskIds.has(task.id)') ||
        (source.taskWorkbench.includes('readWorkbenchTasks(boardScopeIds)') && source.taskWorkbench.includes('workbenchProjectionByBoardId'))) &&
      !source.taskWorkbench.includes('mergeUnplacedTasks') &&
      !source.taskWorkbench.includes('Object.values(nodes)\n    .filter((task): task is TaskNode => Boolean(task) && !task.isArchived'),
  );

  assert(
    'filter projection excludes archived ancestors before matching',
    source.resultProjection.includes('isTaskEffectivelyVisible') &&
      source.resultProjection.includes('currentParentId') &&
      source.resultProjection.includes('isStructuralRootParent') &&
      source.resultProjection.includes("parentId === 'root'") &&
      source.resultProjection.includes('if (!parent) return false') &&
      source.resultProjection.includes('if (parent.isArchived) return false') &&
      source.resultProjection.includes('if (!isSameBoard(parent, boardId)) return false') &&
      source.resultProjection.includes('if (!isTaskEffectivelyVisible(node, nodesById, { boardId })) return') &&
      source.resultProjection.indexOf('if (!isTaskEffectivelyVisible(node, nodesById, { boardId })) return') <
        source.resultProjection.indexOf('compiled.matches(node)'),
  );

  assert(
    'Phase 2 docs record cross-board source and deletion visibility gates',
    source.spec.includes('listWorkbenchTasks()') &&
      source.spec.includes('mergeUnplacedTasks()') &&
      source.spec.includes('effectiveVisibility()') &&
      source.spec.includes('active board A') &&
      source.qa.includes('Active board independence') &&
      source.qa.includes('Archived ancestor removal') &&
      source.devTask.includes('所有任務排序') &&
      (source.devTask.includes('setNodes(activeBoardNodes)') || source.devTask.includes('setNodes')) &&
      source.documentationMap.includes('所有任務排序'),
  );

  assert(
    'package script is registered',
    source.packageJson.includes('"verify:dev-039-task-workbench-cross-board-source"'),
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
}

async function check039TaskWorkbenchCrossDevice() {
  const files = {
    migration: 'supabase/migrations/20260810093403_task_workbench_unplaced_items.sql',
    databaseTypes: 'src/services/supabase/database.types.ts',
    service: 'src/services/supabase/taskWorkbenchUnplacedService.ts',
    placement: 'src/features/taskWorkbench/placement.ts',
    wbsStore: 'src/store/useWbsStore.ts',
    panel: 'src/components/TaskWorkbenchPanel.tsx',
    spec: 'ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md',
    devTask: 'ai-doc/dev_task.md',
    packageJson: 'package.json',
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

  assert(
    'migration defines account-owned unplaced task storage',
    source.migration.includes('create table if not exists public.task_workbench_unplaced_items') &&
      source.migration.includes('owner_id uuid not null references public.profiles(id)') &&
      source.migration.includes('primary key (owner_id, id)') &&
      source.migration.includes('jsonb_typeof(task) = \'object\'') &&
      source.migration.includes('sort_order integer not null') &&
      source.migration.includes('updated_at timestamptz not null'),
  );

  assert(
    'migration enables RLS with authenticated owner policies and grants',
    source.migration.includes('enable row level security') &&
      source.migration.includes('owners read unplaced task items') &&
      source.migration.includes('owners insert unplaced task items') &&
      source.migration.includes('owners update unplaced task items') &&
      source.migration.includes('owners delete unplaced task items') &&
      (source.migration.match(/\(select auth\.uid\(\)\) = owner_id/g) || []).length >= 5 &&
      source.migration.includes('to authenticated') &&
      source.migration.includes('grant select, insert, update, delete on public.task_workbench_unplaced_items to authenticated'),
  );

  assert(
    'migration keeps updated_at maintained by the shared trigger',
    source.migration.includes('task_workbench_unplaced_items_touch_updated_at') &&
      source.migration.includes('execute function public.touch_updated_at()'),
  );

  assert(
    'generated database contract includes the new table',
    source.databaseTypes.includes('export type TaskWorkbenchUnplacedItemRow') &&
      source.databaseTypes.includes('task_workbench_unplaced_items: Table<TaskWorkbenchUnplacedItemRow>'),
  );

  assert(
    'Supabase service implements owner-scoped list, upsert, and delete',
    source.service.includes(".from(TABLE_NAME)") &&
      source.service.includes(".select('owner_id,id,workspace_id,task,sort_order,created_at,updated_at')") &&
      source.service.includes(".upsert(payload, { onConflict: 'owner_id,id' })") &&
      source.service.includes(".delete()") &&
      source.service.includes(".eq('id', taskId)"),
  );

  assert(
    'remote table rollout failure preserves the local fallback',
    source.service.includes('Remote unplaced-task table is not available yet') &&
      source.placement.includes('Failed to load remote unplaced tasks; using local fallback') &&
      source.placement.includes('Failed to migrate a local unplaced task') &&
      source.placement.includes('merged.set(localTask.id, localTask)') &&
      source.placement.includes('local fallback retained') &&
      source.placement.includes('clearTaskWorkbenchUnplacedLocalCaches(accountId)') &&
      source.placement.includes('if (!migrationFailed) clearTaskWorkbenchUnplacedLocalCaches(accountId)'),
  );

  assert(
    'placement layer provides account-scoped cache and one-time local merge',
    source.placement.includes('TASK_WORKBENCH_UNPLACED_ACCOUNT_STORAGE_KEY') &&
      source.placement.includes('getAccountStorageKey') &&
      source.placement.includes('loadTaskWorkbenchUnplacedTasks') &&
      source.placement.includes('persistTaskWorkbenchUnplacedTask') &&
      source.placement.includes('persistRemoveTaskWorkbenchUnplacedTask') &&
      source.placement.includes('updatedAt'),
  );

  assert(
    'WBS store avoids global localStorage leakage for Supabase accounts',
    source.wbsStore.includes('isSupabaseBackend ? [] : readTaskWorkbenchUnplacedTasks()') &&
      source.wbsStore.includes('hydrateUnplacedTasks') &&
      source.wbsStore.includes('useAuthStore.getState().user?.uid') &&
      source.wbsStore.includes('persistTaskWorkbenchUnplacedTask') &&
      source.wbsStore.includes('persistRemoveTaskWorkbenchUnplacedTask'),
  );

  assert(
    'workbench hydrates account-owned remote tasks before legacy inbox promotion',
    source.panel.includes('loadTaskWorkbenchUnplacedTasks(accountId)') &&
      source.panel.includes('hydrateUnplacedTasks(storedTasks)') &&
      source.panel.includes('legacyItems') &&
      source.panel.includes('addNode(task)'),
  );

  assert(
    'spec and dev task record the Phase 2B cross-device contract',
    source.spec.includes('## Phase 2B：未歸位任務帳號同步') &&
      source.spec.includes('task_workbench_unplaced_items') &&
      source.spec.includes('同一 Supabase 帳號') &&
      source.spec.includes('跨裝置') &&
      source.devTask.includes('正式環境已交付 / authenticated two-device smoke待補') &&
      source.devTask.includes('migration history/readback'),
  );

  assert(
    'package script is registered',
    source.packageJson.includes('"verify:dev-039-task-workbench-cross-device"'),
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

  if (failed.length > 0) process.exit(1);
}
