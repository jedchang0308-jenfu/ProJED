import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scenarios = new Map([
  ["046-universal-task-surface-drag", check046UniversalTaskSurfaceDrag],
  ["058-desktop-drag-origin-insertion-feedback", check058DesktopDragOriginInsertionFeedback],
  ["039-task-workbench-cross-board-source", check039TaskWorkbenchCrossBoardSource],
  ["039-task-workbench-cross-device", check039TaskWorkbenchCrossDevice],
  ["061-kanban-tag-collapse", check061KanbanTagCollapse],
  ["073-task-title-edit-defaults", check073TaskTitleEditDefaults],
  ["002-records", check002Records],
  ["007-meeting-activity", check007MeetingActivity],
  ["016-records-list-view", check016RecordsListView],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
await scenario();

async function check046UniversalTaskSurfaceDrag() {
  const files = {
    kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
    kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
    taskChecklistTree: 'src/components/Wbs/TaskChecklistTree.tsx',
    kanbanColumn: 'src/components/Wbs/KanbanColumn.tsx',
    boardView: 'src/components/BoardView.tsx',
    wbsNodeItem: 'src/components/Wbs/WbsNodeItem.tsx',
    sharedTaskSidebar: 'src/components/SharedTaskSidebar.tsx',
    taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
    dragSensors: 'src/hooks/useDragSensors.ts',
    kanbanMousePan: 'src/hooks/useKanbanMousePan.ts',
    taskInteractions: 'src/utils/taskInteractions.ts',
    useLongPress: 'src/hooks/useLongPress.ts',
    taskGestureSurface: 'src/components/Wbs/taskDrag/useTaskGestureSurface.ts',
    taskDragSession: 'src/components/Wbs/taskDrag/useTaskDragSession.ts',
    globalContextMenu: 'src/components/GlobalContextMenu.tsx',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-046-universal-task-surface-drag.md',
    qa: 'ai-doc/qa/QA-DEV-046-universal-task-surface-drag.md',
    devTask: 'ai-doc/dev_task.md',
    browserVerifier: 'scripts/verify-dev-046-universal-task-surface-drag-browser.pw.js',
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

  const taskSurfaceFiles = [
    'kanbanCard',
    'kanbanChecklist',
    'kanbanColumn',
    'wbsNodeItem',
    'sharedTaskSidebar',
  ];

  assert(
    'WBS task surfaces no longer import or render TaskDragHandle',
    taskSurfaceFiles.every(label => !source[label].includes('TaskDragHandle')) &&
      taskSurfaceFiles.every(label => !source[label].includes('data-task-drag-handle')) &&
      source.taskWorkbench.includes("data-task-workbench-drag-surface={canUseDragSurface ? 'task-row-root' : undefined}") &&
      !source.taskWorkbench.includes('TaskDragHandle') &&
      !source.taskWorkbench.includes('data-task-drag-handle'),
  );

  assert(
    'Kanban cards expose root task drag surface bindings',
    source.kanbanCard.includes('useTaskPlacementController') &&
      source.kanbanCard.includes('const dragSurfaceBindings = taskGesture.mobileActionMode || isSelectingMode || isRecordCaptureMode || taskGesture.isPlacementPending') &&
      source.kanbanCard.includes('data-task-placement-pending') &&
      (source.kanbanCard.includes('{...dragSurfaceBindings}') || source.kanbanCard.includes('...dragSurfaceBindings,')) &&
      (source.kanbanCard.includes('data-task-drag-surface="true"') || source.kanbanCard.includes("'data-task-drag-surface': 'true'")) &&
      (source.kanbanCard.includes('data-task-drag-surface-kind="kanban-card"') || source.kanbanCard.includes("'data-task-drag-surface-kind': 'kanban-card'")) &&
      (source.kanbanCard.includes('data-mobile-drop-target={nodeId}') || source.kanbanCard.includes("'data-mobile-drop-target': nodeId")) &&
      (source.kanbanCard.includes('selectAndOpenTaskDetails(nodeId)') || source.kanbanCard.includes("interactionBinding.dispatch('pointer.primary')")) &&
      (source.kanbanCard.includes('onContextMenu={(e) => {') || source.kanbanCard.includes('onContextMenu: (e) => {')) &&
      !source.kanbanCard.includes('ignoreTaskDragHandle'),
  );

  assert(
    'Checklist rows expose root task drag surface bindings for all recursive depths',
    source.kanbanChecklist.includes('TaskChecklistTree') &&
      source.taskChecklistTree.includes('useTaskPlacementController') &&
      source.taskChecklistTree.includes('data-task-drag-surface="true"') &&
      source.taskChecklistTree.includes('data-task-drag-surface-kind="checklist-row"') &&
      source.taskChecklistTree.includes('depth={depth + 1}') &&
      source.taskChecklistTree.includes('selectAndOpenTaskDetails') &&
      !source.kanbanChecklist.includes('ignoreTaskDragHandle'),
  );

  assert(
    'Kanban list/header tasks expose a root header drag surface and mobile action rail path',
      source.kanbanColumn.includes('const columnHeaderDragBindings = taskGesture.mobileActionMode || isSelectingMode') &&
      source.kanbanColumn.includes('useTaskPlacementController') &&
      source.kanbanColumn.includes('taskGesture.isPlacementPending') &&
      (source.kanbanColumn.includes('{...columnHeaderDragBindings}') || source.kanbanColumn.includes('...columnHeaderDragBindings,')) &&
      (source.kanbanColumn.includes('{...taskGesture.handlers}') || source.kanbanColumn.includes('...taskGesture.handlers,')) &&
      (source.kanbanColumn.includes('data-task-drag-surface="true"') || source.kanbanColumn.includes("'data-task-drag-surface': 'true'")) &&
      (source.kanbanColumn.includes('data-task-drag-surface-kind="kanban-column-header"') || source.kanbanColumn.includes("'data-task-drag-surface-kind': 'kanban-column-header'")) &&
      (source.kanbanColumn.includes('data-mobile-drop-target={nodeId}') || source.kanbanColumn.includes("'data-mobile-drop-target': nodeId")),
  );

  assert(
    'Mobile task surfaces suppress full context menu while compact action rail owns long press',
    source.taskGestureSurface.includes('onContextMenuCapture: shouldBindLongPress ? (event: React.MouseEvent) => {') &&
      source.taskGestureSurface.includes("if ((event.nativeEvent as PointerEvent).pointerType === 'touch')") &&
      source.taskGestureSurface.includes('event.preventDefault();') &&
      source.taskGestureSurface.includes('event.stopPropagation();') &&
      source.taskDragSession.includes("document.addEventListener('contextmenu', handleContextMenu, true)") &&
      source.taskDragSession.includes("type: 'contextmenu:suppressed'") &&
      source.globalContextMenu.includes('data-global-context-menu="true"') &&
      source.browserVerifier.includes('assertMobileContextMenuSuppressed') &&
      source.browserVerifier.includes('should keep only mobile drag UI when contextmenu is synthesized'),
  );

  assert(
    'WBS list rows expose root task drag surface bindings for every hierarchy level',
    source.wbsNodeItem.includes('useTaskPlacementController') &&
      source.wbsNodeItem.includes('const dragSurfaceBindings = isSelectingMode || taskGesture.mobileActionMode || taskGesture.isPlacementPending') &&
      source.wbsNodeItem.includes('{...dragSurfaceBindings}') &&
      source.wbsNodeItem.includes('data-task-drag-surface="true"') &&
    source.wbsNodeItem.includes('data-task-drag-surface-kind="wbs-list-row"') &&
    source.wbsNodeItem.includes('data-mobile-drop-target={node.id}') &&
      source.wbsNodeItem.includes('<TaskPlacementTree rows={childRenderRows}') &&
      source.wbsNodeItem.includes('nodeId={row.task.id}') &&
      source.wbsNodeItem.includes('level={level + 1}') &&
      source.wbsNodeItem.includes('if (isDragging || isSelectingMode || isTaskPrimaryActionTarget(event.target)) return;'),
  );

  assert(
    'Shared task sidebars expose row-root drag surfaces instead of visible handles',
    source.sharedTaskSidebar.includes('const dragSurfaceBindings = { ...attributes, ...listeners }') &&
      source.sharedTaskSidebar.includes('{...dragSurfaceBindings}') &&
      source.sharedTaskSidebar.includes('data-task-drag-surface="true"') &&
      source.sharedTaskSidebar.includes('data-task-drag-surface-kind="shared-sidebar-row"') &&
      source.sharedTaskSidebar.includes('if (isDragging) return;') &&
      !source.sharedTaskSidebar.includes('TaskDragHandle'),
  );

  assert(
    'Drag sensors protect interactive descendants now that the whole task surface is draggable',
    source.dragSensors.includes('class SmartMouseSensor extends MouseSensor') &&
      source.dragSensors.includes('class SmartKeyboardSensor extends KeyboardSensor') &&
      source.dragSensors.includes('useSensor(SmartMouseSensor') &&
      !source.dragSensors.includes('TouchSensor') &&
      source.taskDragSession.includes("window.addEventListener('touchmove'") &&
      source.taskDragSession.includes("window.addEventListener('pointermove'") &&
      source.dragSensors.includes('[data-task-interaction-control="true"]') &&
      source.dragSensors.includes('[data-task-primary-action-control="true"]') &&
      source.dragSensors.includes('distance: 8'),
  );

  assert(
    'Desktop kanban mouse pan is scoped to the board canvas and excludes task/control surfaces',
    source.kanbanMousePan.includes("event.pointerType !== 'mouse'") &&
      source.kanbanMousePan.includes('[data-task-drag-surface="true"]') &&
      source.kanbanMousePan.includes('isTaskPrimaryActionTarget(target)') &&
      source.kanbanMousePan.includes('data-kanban-mouse-pan-state') &&
      source.kanbanMousePan.includes('__projedKanbanMousePanDebug') &&
      source.boardView.includes('useKanbanMousePan<HTMLDivElement>()') &&
      source.boardView.includes('setBoardCanvasRef') &&
      source.boardView.includes('data-kanban-mouse-pan-surface="true"'),
  );

  assert(
    'Primary action guards recognize task interaction controls without depending on handles',
    source.taskInteractions.includes('[data-task-interaction-control="true"]') &&
      source.taskInteractions.includes('[data-task-primary-action-control="true"]') &&
      source.taskInteractions.includes('[data-task-title-input="true"]'),
  );

  assert(
    'Long-press callers no longer pass drag-handle-only exclusions',
    taskSurfaceFiles.every(label => !source[label].includes('ignoreTaskDragHandle')) &&
      !source.taskWorkbench.includes('ignoreTaskDragHandle'),
  );

  assert(
    'DEV-046 documentation and scripts are registered',
    source.spec.includes('所有階層') &&
      source.qa.includes('極限操作') &&
      source.devTask.includes('DEV-046') &&
      source.packageJson.includes('"verify:dev-046-universal-task-surface-drag"') &&
      source.packageJson.includes('"verify:dev-046-universal-task-surface-drag-browser"') &&
      source.browserVerifier.includes('DEV-046 universal task surface drag') &&
      source.browserVerifier.includes('QA-046-D04') &&
      source.browserVerifier.includes('blank board drag should pan horizontally'),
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

async function check058DesktopDragOriginInsertionFeedback() {
  const files = {
    board: 'src/components/BoardView.tsx',
    marker: 'src/components/Wbs/KanbanInsertionMarker.tsx',
    preview: 'src/components/Wbs/taskDrag/desktopTaskDropPreview.ts',
    target: 'src/components/Wbs/taskDrag/taskDragTargetAdapter.ts',
    session: 'src/components/Wbs/taskDrag/useTaskDragSession.ts',
    presenter: 'src/components/Wbs/taskDrag/TaskDragPresenter.tsx',
    originField: 'src/components/Wbs/taskDrag/TaskOriginTitleField.tsx',
    browser: 'scripts/verify-dev-055-desktop-task-drag-target-clarity-browser.pw.js',
    mobileBrowser: 'scripts/verify-dev-054-mobile-task-drag-precision-browser.pw.js',
    spec: 'ai-doc/specs/SPEC-058-desktop-drag-origin-insertion-feedback.md',
    qa: 'ai-doc/qa/QA-DEV-058-desktop-drag-origin-insertion-feedback.md',
    devTask: 'ai-doc/dev_task.md',
    map: 'ai-doc/documentation_map.md',
    packageJson: 'package.json',
  };

  const source = Object.fromEntries(Object.entries(files).map(([key, file]) => [
    key,
    existsSync(resolve(file)) ? readFileSync(resolve(file), 'utf8') : '',
  ]));
  const results = [];
  const check = (id, name, ok, details) => results.push({ id, name, ok: Boolean(ok), details });
  const hasAll = (value, needles) => needles.every((needle) => value.includes(needle));

  Object.entries(files).forEach(([key, file]) => check('S00', `file exists:${key}`, existsSync(resolve(file)), file));

  check('S01', 'DEV-058 documentation is linked',
    source.spec.includes('QA-DEV-058')
    && source.qa.includes('SPEC-058')
    && source.devTask.includes('SPEC-058-desktop-drag-origin-insertion-feedback.md')
    && source.devTask.includes('QA-DEV-058-desktop-drag-origin-insertion-feedback.md')
    && source.map.includes('SPEC-058-desktop-drag-origin-insertion-feedback.md'));

  check('S02', 'origin field geometry reuses the desktop task title geometry path', hasAll(source.preview, [
    'export const resolveDesktopTaskOriginIndicator',
    'taskDragSourceKindToSurfaceKind(activeData?.type)',
    'const getTaskTitleElement = (',
    'export const resolveTaskOriginFieldRect = ({',
    'const fieldRect = resolveTaskOriginFieldRect({',
  ]));

  check('S03', 'mouse movement gates the origin indicator to the captured source rect', hasAll(source.board, [
    'desktopDragActivatorPointRef',
    'const handleDragMove = (event: any) =>',
    'pointer.x >= sourceRect.left',
    'pointer.y >= sourceRect.top',
    'onDragMove={handleDragMove}',
  ]));

  check('S04', 'origin feedback is explicit no-op metadata in the shared drag overlay', hasAll(source.board, [
    "position: 'origin' as const",
    'data-desktop-drop-origin="true"',
    'data-desktop-drop-noop="true"',
    'data-desktop-drop-indicator-layer="shared-overlay"',
  ]) && (source.board.match(/data-desktop-drop-indicator="true"/g) || []).length === 1);

  check('S05', 'origin feedback fills the exact title field blue while normal targets keep the existing marker', hasAll(source.board, [
    'data-desktop-origin-field="true"',
    '<TaskOriginTitleField',
    '<DesktopTaskInsertionIndicator',
  ]) && hasAll(source.originField, [
    'bg-blue-500',
    'text-white',
    '<span className="truncate">{title}</span>',
  ]) && !source.marker.includes('emphasized'));

  check('S06', 'source collision remains blocked and origin release cannot enter commit', hasAll(source.board, [
    "type: 'collision:source-block'",
    'return [];',
    'if (!canMoveTask) return;',
  ]) && (source.board.includes('if (!over) return;')
    || source.board.includes('if (!effectiveOver && !currentPreview) return;')));

  check('S07', 'cancel and end clear every origin session reference',
    (source.board.match(/desktopDragOriginIndicatorRef\.current = null/g) || []).length >= 2
    && (source.board.match(/desktopDragActivatorPointRef\.current = null/g) || []).length >= 2
    && (source.board.match(/setDesktopOriginIndicator\(null\)/g) || []).length >= 3);

  check('S08', 'workbench source remains excluded from the shared origin geometry',
    source.preview.includes("sourceSurfaceKind === 'workbench-unplaced-row'")
    && source.target.includes("sourceSurfaceKind === 'workbench-unplaced-row'"));

  check('S09', 'browser contract proves one blue title-field no-op state and zero writes', hasAll(source.browser, [
    "originIndicator.position === 'origin'",
    "originIndicator.feedbackKind === 'origin-field'",
    "originIndicator.fieldClassName.includes('bg-blue-500')",
    "originIndicator.fieldClassName.includes('text-white')",
    "originIndicator.fieldColor === 'rgb(255, 255, 255)'",
    'originIndicator.fieldText === beforeNodes[sourceId].title',
    'zero-write no-op',
  ]));

  check('S10', 'DEV-058 verifier command is registered',
    source.packageJson.includes('"verify:dev-058-desktop-drag-origin-insertion-feedback"'));

  check('S11', 'mobile origin remains a no-op observation and reuses the same title field', hasAll(source.target, [
    'resolveMobileTaskOriginFieldRect',
    'findMobileSourcePlaceholder',
    'originFieldRect,',
  ]) && hasAll(source.session, [
    'originFieldRect: state.originFieldRect',
    'originFieldRect: initialOriginFieldRect',
    'originFieldRect: null',
  ]) && hasAll(source.presenter, [
    'state.childIntentPhase !== \'armed\'',
    'state.originFieldRect',
    'sourceSurfaceKind',
    'data-mobile-drop-origin="true"',
    'data-mobile-drop-noop="true"',
    'data-mobile-origin-field="true"',
    '<TaskOriginTitleField',
  ]));

  check('S12', 'mobile browser contract covers all source surfaces, feedback switching, and zero writes', hasAll(source.mobileBrowser, [
    'a checklist source origin must show one blue no-op title field and no insertion marker',
    'mobile card and column origins reuse the blue title-field feedback',
    'leaving origin for a valid target must restore only the existing insertion marker',
    'returning to the source must replace the normal marker with the blue origin field',
    'dragging must dismiss the full menu without showing shortcuts',
    'card and column origin releases must be zero-write no-ops',
  ]));

  const failed = results.filter((result) => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));
  if (failed.length) process.exit(1);
}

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
      source.placement.includes('if (!migrationFailed && !signal?.aborted) clearTaskWorkbenchUnplacedLocalCaches(accountId)'),
  );

  assert(
    'placement layer provides account-scoped cache and one-time local merge',
    source.placement.includes('TASK_WORKBENCH_UNPLACED_ACCOUNT_STORAGE_KEY') &&
      source.placement.includes('await getHttpExpectedActor(accountId)') &&
      source.placement.includes('readTaskWorkbenchUnplacedTasks(accountId)') &&
      source.placement.includes('loadTaskWorkbenchUnplacedTasks') &&
      source.placement.includes('persistTaskWorkbenchUnplacedTask') &&
      source.placement.includes('persistRemoveTaskWorkbenchUnplacedTask') &&
      source.placement.includes('updatedAt'),
  );

  assert(
    'WBS store avoids global localStorage leakage for Supabase accounts',
    source.wbsStore.includes('isSupabaseBackend || isHttpBackend ? [] : readTaskWorkbenchUnplacedTasks()') &&
      source.wbsStore.includes('hydrateUnplacedTasks') &&
      source.wbsStore.includes('useAuthStore.getState().user?.uid') &&
      source.wbsStore.includes('persistTaskWorkbenchUnplacedTask') &&
      source.wbsStore.includes('persistRemoveTaskWorkbenchUnplacedTask'),
  );

  assert(
    'workbench hydrates account-owned remote tasks before legacy inbox promotion',
    source.panel.includes('loadTaskWorkbenchUnplacedTasks(accountId, controller.signal)') &&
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

async function check061KanbanTagCollapse() {
  const files = {
    sticker: 'src/components/Tags/KanbanTagSticker.tsx',
    tagChip: 'src/components/Tags/TagChip.tsx',
    kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
    kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
    boardStore: 'src/store/useBoardStore.ts',
    boardTypes: 'src/types/index.ts',
    filterTypes: 'src/features/taskFilters/types.ts',
    filterDefaults: 'src/features/taskFilters/defaults.ts',
    filterStorage: 'src/features/taskFilters/storage.ts',
    tagUtils: 'src/utils/tags.ts',
    packageJson: 'package.json',
    devTask: 'ai-doc/dev_task.md',
    spec: 'ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md',
    qa: 'ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const sticker = read(files.sticker);
  const tagChip = read(files.tagChip);
  const kanbanCard = read(files.kanbanCard);
  const kanbanChecklist = read(files.kanbanChecklist) + read('src/components/Wbs/TaskChecklistTree.tsx');
  const boardStore = read(files.boardStore);
  const boardTypes = read(files.boardTypes);
  const filterTypes = read(files.filterTypes);
  const filterDefaults = read(files.filterDefaults);
  const filterStorage = read(files.filterStorage);
  const tagUtils = read(files.tagUtils);
  const packageJson = read(files.packageJson);
  const devTask = read(files.devTask);
  const spec = read(files.spec);
  const qa = read(files.qa);

  assert(
    'kanban sticker exposes one-line physical stack and overflow count',
    sticker.includes('data-kanban-tag-sticker="true"') &&
      sticker.includes('data-tag-count={tags.length}') &&
      sticker.includes('const visibleLayers = tags.slice(1, 3)') &&
      sticker.includes("clipPath: 'polygon(") &&
      sticker.includes('+{tags.length - 1}') &&
      sticker.includes('h-[15px]') &&
      sticker.includes('max-w-[58px]') &&
      sticker.includes('max-w-[72px]'),
  );

  assert(
    'task-local portal discloses every tag without clipping',
    sticker.includes("import { createPortal } from 'react-dom'") &&
      sticker.includes('aria-haspopup="dialog"') &&
      sticker.includes('aria-expanded={isOpen}') &&
      sticker.includes('data-kanban-tag-popover="true"') &&
      sticker.includes('data-kanban-tag-popover-item="true"') &&
      sticker.includes('title={`標籤：${tagNames}`}') &&
      sticker.includes('window.innerWidth - VIEWPORT_GUTTER * 2') &&
      sticker.includes('document.body'),
  );

  assert(
    'sticker isolates click pointer keyboard and escape from task interactions',
    sticker.includes('data-task-interaction-control="true"') &&
      sticker.includes('event.stopPropagation()') &&
      sticker.includes("event.key === 'Enter' || event.key === ' '") &&
      sticker.includes("event.key !== 'Escape'") &&
      sticker.includes('triggerRef.current?.focus()') &&
      sticker.includes("document.addEventListener('mousedown', handlePointerDown)"),
  );

  assert(
    'L2 and L3 use one inline sticker and ignore the legacy global collapse preference',
    kanbanCard.includes("import { KanbanTagSticker } from '../Tags/KanbanTagSticker'") &&
      kanbanCard.includes('<KanbanTagSticker tags={nodeTags} />') &&
      kanbanChecklist.includes("import { KanbanTagSticker } from '../Tags/KanbanTagSticker'") &&
      kanbanChecklist.includes('<KanbanTagSticker tags={nodeTags} compact />') &&
      kanbanCard.includes("'data-task-title-slot': 'true'") &&
      kanbanChecklist.includes('task-title-text relative flex min-w-0 flex-1') &&
      !kanbanCard.includes('showTagNames') &&
      !kanbanChecklist.includes('showTagNames') &&
      !kanbanCard.includes('<TagChip') &&
      !kanbanChecklist.includes('<TagChip'),
  );

  assert(
    'legacy preference remains schema compatible while board-specific dot behavior is removed',
    filterTypes.includes('showTagNames: boolean') &&
      filterDefaults.includes('showTagNames: true') &&
      filterStorage.includes('value.showTagNames : defaults.showTagNames') &&
      filterStorage.includes('normalizeTaskDisplaySettings(source as Partial<TaskDisplaySettings>)') &&
      boardStore.includes('showTagNames: createDefaultTaskDisplaySettings().showTagNames') &&
      boardStore.includes('showTagNames: snapshot.showTagNames') &&
      boardStore.includes("showTagNames: !before.showTagNames") &&
      boardTypes.includes('showTagNames: boolean') &&
      boardTypes.includes('toggleTagNames: () => void') &&
      !tagChip.includes('collapsed?: boolean') &&
      !tagChip.includes('onToggleCollapsed?: () => void') &&
      !tagChip.includes('data-kanban-tag-dot="true"') &&
      tagUtils.includes('getNodeTags'),
  );

  assert(
    'DEV-061 sticker replacement verifier and product contract are registered',
    packageJson.includes('verify:dev-061-kanban-tag-collapse') &&
      packageJson.includes('verify:dev-061-kanban-tag-collapse-browser') &&
      devTask.includes('DEV-061') &&
      devTask.includes('看板標籤堆疊式尾標貼紙') &&
      spec.includes('DEV-061 看板標籤堆疊貼紙替代增補') &&
      spec.includes('Intentional replacement') &&
      qa.includes('QA-061-001') &&
      qa.includes('QA-061-008') &&
      qa.includes('堆疊貼紙 QA / QC 增補'),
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

async function check073TaskTitleEditDefaults() {
  const root = resolve('.');
  const read = (file) => readFileSync(resolve(root, file), 'utf8');
  const profiles = read('src/interactions/task/profiles.ts');
  const mindMapView = read('src/components/MindMap/MindMapView.tsx');
  const mindMapNode = read('src/components/MindMap/MindMapNode.tsx');
  const mindMapKeyboard = read('src/components/MindMap/mindMapKeyboard.ts');
  const mindMapGeometry = read('src/components/MindMap/mindMapGeometry.ts');

  assert.ok(profiles.includes("'task.post-create': 'task.open-details-for-naming'"), 'non-mindmap modes must retain the shared details naming action');
  assert.equal((mindMapView.match(/openDetailsForNaming/g) || []).length, 0, 'mindmap post-create paths must not expose a naming exception');
  assert.ok(mindMapView.includes('createTask(plan.parentId, plan.anchorId)') && mindMapView.includes('await createOrderedBoardTask(node, anchorId)'), 'mindmap naming must follow confirmed board task creation');
  assert.ok(mindMapView.includes('setInlineTitleEdit({ nodeId: node.id })'), 'mindmap post-create must request inline title edit');
  assert.ok(mindMapNode.includes('data-mindmap-inline-title-input="true"'), 'mindmap post-create must expose an inline title input');
  assert.ok(mindMapNode.includes('data-mindmap-quick-title-input="true"'), 'mindmap post-create must expose XMind-like quick naming');
  assert.ok(mindMapNode.includes('data-mindmap-quick-title-layout-anchor="true"') && mindMapNode.includes('titleDraft.replace(') && mindMapNode.includes('whitespace-pre') && mindMapNode.includes('absolute inset-0') && mindMapNode.includes('h-full w-full'), 'mindmap quick-title must size the title slot from the current draft and overlay it with the input');
  assert.ok(mindMapNode.includes('data-mindmap-toggle-parent-id={node.id}'), 'mindmap collapse control must identify the parent task outside the node bar');
  assert.ok(mindMapNode.includes('data-mindmap-toggle-hover-target={node.id}') && mindMapNode.includes('data-mindmap-toggle-hover-hitbox'), 'mindmap collapse control must expose a relationship-line hover target');
  assert.ok(mindMapNode.includes('isExpanded ? <Minus') && mindMapNode.includes(': <Plus'), 'mindmap collapse control must use XMind-style minus/plus states');
  assert.ok(mindMapNode.includes('left: \'calc(0px - var(--mindmap-node-gap))\'') && mindMapNode.includes('left: \'100%\''), 'mindmap collapse control must be positioned in the relationship gap');
  assert.ok(mindMapNode.includes('opacity-0') && mindMapNode.includes('group-hover:opacity-100') && mindMapNode.includes('group-focus-within:opacity-100'), 'mindmap collapse control must be hidden by default and revealed by relationship hover or keyboard focus');
  assert.ok(mindMapNode.includes('onTitleEditCommit'), 'mindmap inline title edit must use the host commit adapter');
  assert.ok(mindMapNode.includes('initialTitleText?: string;') && mindMapNode.includes('input.focus({ preventScroll: true });'), 'the active title editor must focus the native input');
  assert.ok(!mindMapNode.includes('onTitleEditDelete') && mindMapNode.includes('setTitleDraft(initialTitleText ?? nodeTitleRef.current)'), 'quick naming must retain first-character replacement without a task delete callback');
  assert.ok(mindMapNode.includes("event.key === 'Enter'") && mindMapNode.includes('commitTitleEdit();'), 'quick naming Enter must commit without creating a task');
  assert.ok(mindMapNode.includes("continueTitleEdit('child')"), 'quick naming Tab must continue with a child');
  assert.ok(mindMapNode.includes('event.nativeEvent.isComposing'), 'quick naming must not consume IME composition Enter');
  assert.ok(mindMapKeyboard.includes('if (state.isEditingText) return null;'), 'the quick naming input must retain native editing keys');
  assert.ok(mindMapView.includes('inlineTitleEdit && !isEditingText && isMindMapDeleteKey(event)'), 'active editing must protect the task even during focus transfer');
  assert.ok(mindMapView.includes('continueInlineTitleEdit'), 'mindmap host must commit the current title before continuing creation');
  assert.ok(mindMapView.includes("intent === 'child'"), 'mindmap host must route quick naming continuation intent');
  assert.ok(mindMapNode.includes("interactionBinding.dispatch('pointer.primary')"), 'mindmap single click must use the shared selection action');
  assert.ok(mindMapNode.includes("'task.select': () => isCoarsePointer ? onSelect(node.id) : onPointerPrimary(node.id)"), 'fine-pointer selection must delegate the mindmap quick-title difference to the host');
  assert.ok(mindMapView.includes('handleNodePointerPrimary'), 'mindmap host must own pointer-primary selection');
  assert.ok(!mindMapView.includes('MINDMAP_POINTER_QUICK_TITLE_DELAY_MS'), 'mindmap single click must not start a timer for title editing');
  assert.ok(mindMapView.includes('initialText: typing.text'), 'typing must start a title edit with the first character');
  assert.ok(mindMapView.includes('initialTitleText={inlineTitleEdit?.nodeId === node.id'), 'the title editor must use the selected task draft');
  assert.ok(mindMapNode.includes("interactionBinding.dispatch('pointer.double')"), 'mindmap double click must remain an explicit details entry');
  assert.ok(mindMapView.includes('onToggleExpanded={toggleNodeExpansion}'), 'mindmap host must retain the shared expansion command');
  assert.ok(mindMapGeometry.includes('const trunkX = (fromX + toX) / 2;'), 'mindmap bracket connector trunk must align with the relationship toggle midpoint');

  for (const file of [
    'src/components/BoardView.tsx',
    'src/components/Wbs/WbsListView.tsx',
    'src/components/GlobalContextMenu.tsx',
    'src/components/SharedTaskSidebar.tsx',
    'src/components/TaskWorkbenchPanel.tsx',
    'src/interactions/task/useTaskInteractionBinding.ts',
  ]) {
    assert.ok(read(file).includes('prepareNewTaskNaming'), `${file} must retain the shared post-create naming entry`);
  }

  const move = read('src/components/Wbs/taskDrag/taskDragCommit.ts');
  assert.ok(move.includes('commitTaskSubtreeToBoard(') && !move.includes('prepareNewTaskNaming'), 'moving existing tasks must not restart naming');

  console.log(JSON.stringify({
    status: 'PASS',
    postCreate: 'mindmap -> XMind-like quick naming; other modules -> details title edit',
    mindmapPointerPrimary: 'click selects; typing starts quick naming',
    mindmapDoubleClick: 'open task details',
    mindmapKeyboardCreate: 'direct typing; Enter commits without creating; Tab child without exit',
  }, null, 2));
}

async function check002Records() {
  const read = (path) => readFileSync(resolve(path), 'utf8');

  const checks = [
    {
      path: 'supabase/migrations/20260604100000_meeting_work_records.sql',
      label: 'record schema migration',
      snippets: [
        'create table public.knowledge_records',
        'create table public.record_task_links',
        "alter type public.document_source_type add value if not exists 'work_log'",
        'alter table public.knowledge_records enable row level security',
        'alter table public.record_task_links enable row level security',
        'private.current_user_can_read_project',
        "visibility <> 'private'",
        'or rag_enabled = false',
      ],
    },
    {
      path: 'supabase/migrations/20260604103000_record_rag_visibility_guard.sql',
      label: 'record RAG visibility guard migration',
      snippets: [
        'private.current_user_can_read_document',
        "d.source_table = 'knowledge_records'",
        "kr.status = 'published'",
        'kr.rag_enabled = true',
        'drop policy if exists "members read documents"',
        'authorized users read document chunks',
        'private.current_user_can_read_document(d.tenant_id, d.id)',
        'create or replace function public.match_project_knowledge',
      ],
    },
    {
      path: 'supabase/migrations/20260604104000_record_rag_sync_jobs.sql',
      label: 'record RAG sync job policy migration',
      snippets: [
        'private.current_user_can_index_record_document',
        "d.source_table = 'knowledge_records'",
        "kr.status = 'published'",
        "kr.visibility <> 'private'",
        'private.current_user_can_write_project',
        'record writers create pending rag sync jobs',
        "provider = 'google'",
        "status = 'pending'",
      ],
    },
    {
      path: 'src/store/useRecordStore.ts',
      label: 'record store workflow',
      snippets: [
        'end.subtract(7,',
        'isPanelCollapsed: collapsePanel ? true',
        'isTaskSelectionMode: true',
        'restoreCollapsedAfterSelection',
        'returnViewAfterSelection',
        "setView('board')",
        "visibility: 'tenant'",
        'insertTaskMentionAtCursor',
        'syncTaskLinksFromRecordContent',
        'status?: KnowledgeRecordStatus',
        'options.status',
      ],
    },
    {
      path: 'src/services/supabase/projedService.ts',
      label: 'record Supabase RAG mirror service',
      snippets: [
        'syncRecordRagDocument',
        "record.status === 'published' && record.visibility !== 'private'",
        "source_table: 'knowledge_records'",
        "record.record_type === 'meeting' ? 'meeting_note' : 'work_log'",
        ".from('rag_sync_jobs')",
        "status: 'pending'",
        'RAG_EMBEDDING_PROVIDER',
        'resolveRecordTaskLinkItemId',
        'RecordTaskLinkResolutionError',
        'throw new RecordTaskLinkResolutionError(unresolvedNodeIds)',
        'resolvedLinkedTaskIds',
        'disableRecordRagMirrorAfterFailure',
        'Record saved, but RAG mirror sync failed',
        'ragEnabled = false',
      ],
    },
    {
      path: 'src/components/Records/RecordSidebar.tsx',
      label: 'record right sidebar',
      snippets: [
        'ChevronLeft',
        'RecordContentEditor',
        'openNewRecord',
        'enterTaskSelectionMode',
        'data-record-compact-controls',
        'data-record-visibility-control',
        '紀錄分享範圍',
        '<option value="tenant">目前工作區</option>',
        'selectedLinks.length',
        'isLinkedTasksOpen',
        'data-record-linked-tasks-toggle',
        'aria-expanded={isLinkedTasksOpen}',
        'data-record-linked-tasks-list',
        'saveDraft',
        'saveDraft({ nodes, status })',
      ],
      forbiddenSnippets: ['data-record-status-summary', '目前狀態'],
    },
    {
      path: 'src/components/BoardView.tsx',
      label: 'record task picker board mode',
      snippets: [
        'isRecordTaskSelectionMode',
        '選取紀錄關聯任務',
        '直接點選看板上的任務',
        'exitRecordTaskSelectionMode(true)',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanCard.tsx',
      label: 'record task picker kanban cards',
      snippets: [
        'useRecordStore(s => s.isTaskSelectionMode)',
        'insertRecordTaskMention(nodeId',
        'isRecordSelected',
        'border-primary bg-primary text-white',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanChecklist.tsx',
      label: 'record task picker checklist adapter',
      snippets: [
        'isRecordCaptureMode',
        'insertRecordTaskMention',
        'onRecordCapture:',
        '<TaskChecklistTree',
      ],
    },
    {
      path: 'src/components/Wbs/TaskChecklistTree.tsx',
      label: 'record task picker checklist rows',
      snippets: [
        'isRecordCaptureMode',
        'hostAdapter.onRecordCapture?.(child.id',
        'isRecordSelected',
        'border-primary bg-primary text-white',
      ],
    },
    {
      path: 'src/components/Records/RecordContentEditor.tsx',
      label: 'record inline task tag Lexical editor',
      snippets: [
        'LexicalComposer',
        'TaskMentionNode',
        'HistoryPlugin',
        'onCursorOffsetChange',
      ],
    },
    {
      path: 'src/components/Records/TaskMentionNode.ts',
      label: 'record inline task tag node',
      snippets: [
        'data-record-task-mention',
        'serializeTaskMention',
        'isKeyboardSelectable',
        'exportDOM',
        'importDOM',
      ],
    },
    {
      path: 'src/utils/recordLexicalContent.ts',
      label: 'record inline task tag Lexical serialization',
      snippets: [
        '$serializeEditorContentToRecordString',
        '$setEditorContentFromRecordString',
        '$replaceTextNodeTaskMentionTokens',
        'serializeTaskMention',
      ],
    },
    {
      path: 'src/utils/recordContentMentions.ts',
      label: 'record content mention helpers',
      snippets: [
        'TASK_MENTION_PATTERN',
        'parseRecordContentMentions',
        'insertTaskMention',
        'syncTaskLinksFromRecordContent',
      ],
    },
    {
      path: 'src/components/Rag/CitationCard.tsx',
      label: 'record citation handling',
      snippets: [
        'knowledge_records',
        'open-knowledge-record',
      ],
    },
    {
      path: 'supabase/functions/match_project_knowledge/index.ts',
      label: 'edge function local test CORS and citation passthrough',
      snippets: [
        'http://127.0.0.1:4174',
        'sourceTable: row.source_table',
        'sourceId: row.source_id',
        'sourceType: row.source_type',
      ],
    },
  ];

  const failures = [];

  for (const check of checks) {
    const content = read(check.path);
    for (const snippet of check.snippets) {
      if (!content.includes(snippet)) {
        failures.push(`${check.label} missing: ${snippet}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error('DEV-002 records verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(`DEV-002 records verification passed: ${checks.length} file groups checked.`);
}

async function check007MeetingActivity() {
  const read = (path) => readFileSync(path, 'utf8');

  const checks = [
    {
      path: 'src/store/useRecordStore.ts',
      label: 'record store meeting activity source buffer',
      snippets: [
        'meetingActivities: MeetingTaskActivity[]',
        'recordMeetingTaskActivity',
        'createMeetingActivity(activity)',
        'createMeetingSynthesisInput(synthesisSourceDraft, meetingActivities, nodes)',
        'meetingSynthesisStatus',
      ],
      forbiddenSnippets: [
        'const appended = isMeetingMode',
        'appendMeetingActivitiesToDraft(currentDraft',
      ],
    },
    {
      path: 'src/store/useWbsStore.ts',
      label: 'wbs persistence-confirmed meeting capture bridge',
      snippets: [
        "import useRecordStore from './useRecordStore'",
        'const commitMeetingTaskMutation = (',
        'useRecordStore.getState().commitMeetingTaskMutation({',
        'await commitMeetingTaskMutation(oldNode, newNode',
        'await commitMeetingTaskMutation(null, node',
      ],
      forbiddenSnippets: [
        'recordMeetingTaskActivity(newNode, event.eventType, event.payload)',
        "recordMeetingTaskActivity(normalizedNode, 'task_created'",
        "recordMeetingTaskActivity(afterNode, 'task_status_changed'",
      ],
    },
    {
      path: 'src/components/Wbs/KanbanCard.tsx',
      label: 'kanban card native meeting behavior',
      snippets: [
        'const isRecordCaptureMode = useRecordStore(s => s.isTaskSelectionMode);',
        'insertRecordTaskMention(nodeId, node.title || nodeId)',
      ],
      forbiddenSnippets: [
        'isMeetingMode && meetingTaskCaptureEnabled',
        'const meetingTaskCaptureEnabled = useRecordStore',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanChecklist.tsx',
      label: 'kanban checklist native meeting behavior',
      snippets: [
        'const isRecordCaptureMode = useRecordStore(state => state.isTaskSelectionMode);',
        'onRecordCapture: (taskId: string, title: string) => insertRecordTaskMention(taskId, title),',
        '<TaskChecklistTree {...props} filterProjection={props.filterProjection} hostAdapter={hostAdapter} />',
      ],
      forbiddenSnippets: [
        'isMeetingMode && meetingTaskCaptureEnabled',
        'const meetingTaskCaptureEnabled = useRecordStore',
      ],
    },
    {
      path: 'src/components/Records/RecordSidebar.tsx',
      label: 'meeting activity sidebar evidence',
      snippets: [
        'meetingActivityCount: meetingActivities.length',
        'meetingWorkflowStepsForDisplay',
        'data-meeting-workflow-card="compact"',
        'data-meeting-synthesis-status={meetingSynthesisStatus}',
        'data-meeting-synthesis-contract={meetingSynthesisTrace?.contractVersion}',
        'AI_MEETING_SYNTHESIS_TOOLTIP',
        'getMeetingWorkflowStepTitle(step)',
        "step.stage === 'ai_suggestion'",
        "meetingSynthesisStatus !== 'idle'",
        'AI整理是建議動作，可跳過',
        '直接發布會保存目前編輯器內容',
      ],
      forbiddenSnippets: [
        'AI整理來源：任務變更',
        'isMeetingActivitySourceOpen',
        'data-meeting-activity-source-toggle',
        'data-meeting-activity-source-list',
      ],
    },
  ];

  const failures = [];

  for (const check of checks) {
    const content = read(check.path);
    for (const snippet of check.snippets) {
      if (!content.includes(snippet)) {
        failures.push(`${check.label} missing: ${snippet}`);
      }
    }
    for (const snippet of check.forbiddenSnippets || []) {
      if (content.includes(snippet)) {
        failures.push(`${check.label} forbidden snippet present: ${snippet}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error('DEV-007 meeting activity verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(`DEV-007 meeting activity verification passed: ${checks.length} file groups checked.`);
}

async function check016RecordsListView() {
  const source = readFileSync('src/components/Records/RecordsView.tsx', 'utf8');

  const failures = [];
  const assert = (label, condition) => {
    if (!condition) failures.push(label);
  };

  assert('records view uses row marker for list layout', source.includes('record-list-row'));
  assert('records view uses a divided list container', source.includes('divide-y divide-slate-100'));
  assert(
    'records view uses desktop row columns',
    source.includes('md:grid-cols-[minmax(220px,1.05fr)_minmax(280px,2fr)_140px]'),
  );
  assert('records view keeps summary preview text', source.includes('renderRecordContentAsPlainText(record.content)'));
  assert(
    'records view keeps guarded existing record open action',
    source.includes('guardRecordDraft(() => openExistingRecord(record)')
      && source.includes('onClick={() => onOpen(record)')
      && source.includes('onOpen={handleOpenRecord}'),
  );
  assert('records view removes the task count column', !source.includes('84px') && !source.includes('{record.taskLinks.length} 任務'));
  assert('records view removes the redundant library header actions', !source.includes('補一筆會後紀錄') && !source.includes('<BookOpenText'));
  assert('records view removes the redundant record type status label', !source.includes('formatRecordType') && !source.includes('{formatRecordType(record.type)}'));
  assert('records view no longer uses multi-card grid', !source.includes('lg:grid-cols-2 xl:grid-cols-3'));
  assert('records view no longer uses card row shadow buttons', !source.includes('hover:border-blue-300 hover:bg-blue-50/30'));

  if (failures.length > 0) {
    console.error('DEV-016 records list view verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log('DEV-016 records list view verification passed: records library uses a scan-friendly list layout.');
}
