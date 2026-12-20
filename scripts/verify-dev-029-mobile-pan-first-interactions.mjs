import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = {
  useCoarsePointer: 'src/hooks/useCoarsePointer.ts',
  useMobilePanBroker: 'src/hooks/useMobilePanBroker.ts',
  useLongPress: 'src/hooks/useLongPress.ts',
  useTouchTapGuard: 'src/hooks/useTouchTapGuard.ts',
  css: 'src/index.css',
  boardView: 'src/components/BoardView.tsx',
  mobileTaskActionContext: 'src/components/Wbs/mobileTaskActionContext.ts',
  taskGesturePolicy: 'src/components/Wbs/taskDrag/taskGesturePolicy.ts',
  taskGestureSurface: 'src/components/Wbs/taskDrag/useTaskGestureSurface.ts',
  taskDragSession: 'src/components/Wbs/taskDrag/useTaskDragSession.ts',
  taskDragCommit: 'src/components/Wbs/taskDrag/taskDragCommit.ts',
  taskDragPresenter: 'src/components/Wbs/taskDrag/TaskDragPresenter.tsx',
  globalContextMenu: 'src/components/GlobalContextMenu.tsx',
  kanbanColumn: 'src/components/Wbs/KanbanColumn.tsx',
  kanbanColumnPresentation: 'src/components/Wbs/KanbanColumnPresentation.tsx',
  kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
  kanbanCardPresentation: 'src/components/Wbs/KanbanCardPresentation.tsx',
  kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
  taskChecklistTree: 'src/components/Wbs/TaskChecklistTree.tsx',
  taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
  wbsListView: 'src/components/Wbs/WbsListView.tsx',
  wbsNodeItem: 'src/components/Wbs/WbsNodeItem.tsx',
  mindMapCanvasShell: 'src/components/MindMap/MindMapCanvasShell.tsx',
  mindMapNode: 'src/components/MindMap/MindMapNode.tsx',
  ganttView: 'src/components/GanttView.tsx',
  ganttTaskBar: 'src/components/Gantt/GanttTaskBar.tsx',
  browserVerifier: 'scripts/verify-dev-029-mobile-pan-first-interactions-browser.pw.js',
  packageJson: 'package.json',
};

const read = file => readFileSync(resolve(file), 'utf8');
const results = [];
const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

for (const [label, file] of Object.entries(files)) {
  assert(`file exists:${label}`, existsSync(resolve(file)), file);
}

const source = Object.fromEntries(Object.entries(files).map(([label, file]) => [label, read(file)]));
const sliceBetween = (text, startMarker, endMarker) => {
  const start = text.indexOf(startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  if (start === -1 || end === -1) return '';
  return text.slice(start, end);
};
assert(
  'coarse pointer hook reuses centralized task interaction detection',
  source.useCoarsePointer.includes("import { isCoarsePointer as getIsCoarsePointer }") &&
    source.useCoarsePointer.includes("window.matchMedia('(pointer: coarse)')") &&
    source.ganttTaskBar.includes('useCoarsePointer()') &&
    source.mindMapNode.includes('useCoarsePointer()'),
);

assert(
  'touch tap guard suppresses compatibility click after pan threshold',
  source.useTouchTapGuard.includes('threshold = 10') &&
    source.useTouchTapGuard.includes('onTouchStart') &&
    source.useTouchTapGuard.includes('onTouchMove') &&
    source.useTouchTapGuard.includes('suppressNextTapRef.current = true') &&
    source.useTouchTapGuard.includes('onClickCapture') &&
    source.useTouchTapGuard.includes('shouldSuppressTap'),
);

assert(
  'mobile task surface keeps tap-to-details while pan suppresses click-through',
    !source.kanbanCard.includes('shouldUseMobilePanFirstTaskSurface') &&
    !source.kanbanChecklist.includes('shouldUseMobilePanFirstTaskSurface') &&
    source.kanbanCard.includes("void interactionBinding.dispatch('pointer.primary')") &&
    source.taskChecklistTree.includes("void interactionBinding.dispatch('pointer.primary')") &&
    source.browserVerifier.includes('mobile quick tap opens TaskDetailsModal when no pan movement occurs'),
);

assert(
  'nested checklist task gestures bubble to scroll surfaces without activating parent card handlers',
  source.kanbanCard.includes('isFromChecklistItem') &&
    source.kanbanCard.includes('if (isFromChecklistItem(e.target)) return;') &&
    !source.kanbanChecklist.includes('touchTapGuard.handlers.onTouchMove(e);\n      e.stopPropagation();\n      longPressHandlers.onTouchMove(e);') &&
    source.boardView.includes('useMobilePanBroker') &&
    source.useMobilePanBroker.includes('isTaskPrimaryActionTarget') &&
    source.useMobilePanBroker.includes("state.horizontalSurface.scrollLeft = state.startScrollLeft - deltaX") &&
    source.useMobilePanBroker.includes('handleClickCapture') &&
    source.browserVerifier.includes('L2+ checklist row vertical pan scrolls the column') &&
    source.browserVerifier.includes('L2+ checklist row horizontal pan scrolls the board') &&
    source.browserVerifier.includes('removed outer rename control does not intercept mobile hit testing'),
);

assert(
  'mobile pan css utilities are available for whole task surfaces',
  source.css.includes('.mobile-pan-surface') &&
    source.css.includes('.mobile-pan-item') &&
    source.css.includes('.mobile-pan-rail') &&
    source.css.includes('touch-action: pan-x pan-y') &&
    source.css.includes('[data-mobile-pan-pass-through="true"]'),
);

assert(
  'board mode exposes pan surfaces, tap guard, and bottom rail',
  source.boardView.includes('data-mobile-pan-surface="board"') &&
    (source.kanbanColumn.includes("'data-mobile-pan-surface': 'kanban-column'") || source.kanbanColumnPresentation.includes('data-mobile-pan-surface="kanban-column"')) &&
    source.kanbanColumnPresentation.includes('data-mobile-pan-rail="kanban-column"') &&
    source.kanbanCard.includes('useTaskPlacementController') &&
    source.taskGestureSurface.includes('useTouchTapGuard') &&
    source.kanbanCard.includes("'data-touch-tap-guard': 'true'") &&
    source.kanbanCardPresentation.includes('mobile-pan-item') &&
    source.kanbanCard.includes("void interactionBinding.dispatch('pointer.primary')") &&
    source.taskChecklistTree.includes('data-task-drag-surface="true"'),
);

assert(
  'the restored board add-list canvas CTA passes short-pan gestures through while removed inline task creation stays absent',
  source.useMobilePanBroker.includes('isMobilePanPassThroughTarget') &&
    source.useMobilePanBroker.includes('const passThrough = isMobilePanPassThroughTarget(event.target)') &&
    source.boardView.includes('data-kanban-add-column-button="true"') &&
    source.boardView.includes('data-mobile-pan-pass-through="true"') &&
    source.boardView.includes('<span>新增列表</span>') &&
    !source.kanbanColumn.includes('data-kanban-add-task-button="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-modal-add="true"') &&
    source.taskWorkbench.includes('data-mobile-pan-pass-through="true"'),
);

assert(
  'task workbench rows suppress compatibility click after mobile pan',
  source.taskWorkbench.includes('useTaskGestureSurface') &&
    source.taskGestureSurface.includes('useTouchTapGuard') &&
    source.taskWorkbench.includes('data-task-workbench-task-card="true"') &&
    source.taskWorkbench.includes('data-touch-tap-guard="true"') &&
    source.taskWorkbench.includes('selectAndOpenTaskDetails(task.id)'),
);

assert(
  'mobile exposes task modes and keeps gantt closed',
  source.wbsListView.includes('data-mobile-pan-surface="wbs-list"') &&
    source.mindMapCanvasShell.includes('data-mobile-pan-surface="mindmap"') &&
    source.ganttView.includes('data-mobile-pan-surface="gantt"') &&
    source.ganttTaskBar.includes('const canEditSchedule = canEditTask && canMoveTask && !isCoarsePointer') &&
    source.browserVerifier.includes('mobile exposes three task modes') &&
    source.browserVerifier.includes('data-mode-switcher-value="goal"') &&
    source.browserVerifier.includes('data-mode-switcher-value="mindmap"') &&
    source.browserVerifier.includes('data-mode-switcher-value="list"') &&
    source.browserVerifier.includes('data-mode-switcher-value="gantt"'),
);

assert(
  'package exposes DEV-029 verifiers',
  source.packageJson.includes('"verify:dev-029-mobile-pan-first-interactions"') &&
    source.packageJson.includes('"verify:dev-029-mobile-pan-first-interactions-browser"'),
);

assert(
  'browser verifier covers mobile three-mode pan-first contract',
  source.browserVerifier.includes('setCoarsePointer') &&
    source.browserVerifier.includes('mobile exposes three task modes') &&
    source.browserVerifier.includes('dispatchTouchGesture') &&
    source.browserVerifier.includes('card body pan suppresses task actions') &&
    source.browserVerifier.includes('mobile quick tap opens TaskDetailsModal when no pan movement occurs') &&
    source.browserVerifier.includes('desktop mouse click still opens TaskDetailsModal'),
);

assert(
  'long press opens the full menu and moving dismisses it',
  source.mobileTaskActionContext.includes('MobileTaskActionContext') &&
    source.taskGesturePolicy.includes('window.innerWidth <= 768') &&
    source.boardView.includes('<TaskDragPresenter') &&
    !source.taskDragPresenter.includes('data-mobile-task-action-rail') &&
    source.taskDragPresenter.includes('data-touch-menu-held') &&
    source.taskDragPresenter.includes('data-mobile-drag-preview') &&
    source.taskDragPresenter.includes('data-mobile-drop-indicator') &&
    source.taskDragSession.includes('TASK_DRAG_FAILSAFE_MS') &&
    source.taskDragSession.includes('autoScrollTaskDragSurfaces') &&
    source.taskDragSession.includes("type: 'edge-scroll'") &&
    source.taskDragSession.includes("window.addEventListener('pointercancel'") &&
    source.taskDragSession.includes("document.addEventListener('visibilitychange'") &&
    source.taskDragSession.includes("event.key === 'Escape'") &&
    source.taskDragSession.includes("type: 'cancel:reset'") &&
    source.globalContextMenu.includes('showConfirm(') &&
    source.globalContextMenu.includes('確定要封存任務') &&
    !source.useLongPress.includes('ignoreTaskDragHandle') &&
    !source.useLongPress.includes('data-task-drag-handle') &&
    source.kanbanCard.includes("'data-task-drag-surface': 'true'") &&
    source.kanbanCard.includes("'data-task-drag-surface-kind': 'kanban-card'") &&
    source.kanbanCard.includes("'data-mobile-drop-target': nodeId") &&
    source.kanbanCard.includes('useTaskPlacementController') &&
    source.taskChecklistTree.includes('data-task-drag-surface="true"') &&
    source.taskChecklistTree.includes('data-task-drag-surface-kind="checklist-row"') &&
    source.taskChecklistTree.includes('data-mobile-drop-target={child.id}') &&
    source.taskChecklistTree.includes('useTaskPlacementController') &&
    source.kanbanColumn.includes("'data-task-drag-surface-kind': 'kanban-column-header'") &&
    source.kanbanColumn.includes('useTaskPlacementController') &&
    source.taskGestureSurface.includes('mobileTaskAction?.begin(task, event, sourceKind)') &&
    source.taskGestureSurface.includes('onOpenMenu?.({ x, y })') &&
    source.taskDragSession.includes('if (!activeState.hasMoved)') &&
    source.taskDragSession.includes('if (!activeState.hasMoved) useBoardStore.getState().setContextMenuState(null)') &&
    source.taskGestureSurface.includes('onContextMenuCapture: shouldBindLongPress ? (event: React.MouseEvent) => {') &&
    source.taskGestureSurface.includes("pointerType === 'touch'") &&
    source.taskGestureSurface.includes('event.stopPropagation();') &&
    source.taskDragSession.includes("document.addEventListener('contextmenu', handleContextMenu, true)") &&
    source.taskDragSession.includes("type: 'contextmenu:suppressed'") &&
    source.globalContextMenu.includes('data-global-context-menu="true"') &&
    source.taskWorkbench.includes("sourceKind: 'workbench-unplaced-row'") &&
    source.taskWorkbench.includes('const WorkbenchPlacedReadOnlyCard') &&
    source.taskWorkbench.includes('mobileActionEnabled: false') &&
    source.taskWorkbench.includes('data-mobile-drop-target={canonicalTaskId}'),
);

assert(
  'full menu handles completion, creation and archive without a separate action drop target',
  ['task.toggle-complete', 'task.create-sibling', 'task.create-child', 'task.archive']
    .every(id => source.globalContextMenu.includes("case '" + id + "'")) &&
  !source.taskDragCommit.includes('commitTaskDragAction') &&
  !source.taskDragSession.includes('activateAction'),
);
const touchVerifier = readFileSync(resolve('scripts/verify-dev-149-touch.cjs'), 'utf8');
assert(
  'touch checks cover held menu, cancellation, completion, archive and sorting',
  ['menu must appear before release','rail.count()', "touch('Cancel')", '標示完成', '封存任務',
    'qc-card-4', 'landscape', 'tablet', 'workbench', 'child', 'detail']
    .every(term => touchVerifier.includes(term)) &&
  source.browserVerifier.includes('former handle zone short pan scrolls the board') &&
  source.browserVerifier.includes('drag-action near right viewport edge auto-scrolls board') &&
  source.browserVerifier.includes('drag-action near bottom column edge auto-scrolls column'),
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
