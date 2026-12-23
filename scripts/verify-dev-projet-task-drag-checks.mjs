import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["046-universal-task-surface-drag", check046UniversalTaskSurfaceDrag],
  ["058-desktop-drag-origin-insertion-feedback", check058DesktopDragOriginInsertionFeedback],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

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
      source.taskGestureSurface.includes('if (isMobileTaskActionMode())') &&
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

  check('S04', 'origin feedback is explicit no-op metadata in the single fixed overlay', hasAll(source.board, [
    "position: 'origin' as const",
    "data-desktop-drop-origin={desktopIndicator.kind === 'origin' ? 'true' : undefined}",
    "data-desktop-drop-noop={desktopIndicator.kind === 'origin' ? 'true' : undefined}",
    'data-desktop-drop-indicator-layer="fixed-overlay"',
  ]) && (source.board.match(/data-desktop-drop-indicator="true"/g) || []).length === 1);

  check('S05', 'origin feedback fills the exact title field blue while normal targets keep the existing marker', hasAll(source.board, [
    'data-desktop-origin-field="true"',
    '<TaskOriginTitleField',
    '<KanbanInsertionMarker compact className="py-0" />',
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
    'mobile action rail must take priority and clear origin feedback while hovered',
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
