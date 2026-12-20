import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = {
  placement: 'src/features/taskWorkbench/placement.ts',
  legacyInbox: 'src/features/taskWorkbench/legacyInboxMigration.ts',
  taskDateBadge: 'src/components/Wbs/TaskDateBadge.tsx',
  taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
  indexCss: 'src/index.css',
  dragSensors: 'src/hooks/useDragSensors.ts',
  mainLayout: 'src/components/MainLayout.tsx',
  kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
  kanbanCardPresentation: 'src/components/Wbs/KanbanCardPresentation.tsx',
  kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
  taskChecklistTree: 'src/components/Wbs/TaskChecklistTree.tsx',
  boardView: 'src/components/BoardView.tsx',
  taskDragCommit: 'src/components/Wbs/taskDrag/taskDragCommit.ts',
  wbsStore: 'src/store/useWbsStore.ts',
  quickCaptureStore: 'src/store/useQuickCaptureStore.ts',
  packageJson: 'package.json',
  spec: 'ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md',
  qa: 'ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md',
  devTask: 'ai-doc/dev_task.md',
  qc: 'ai-doc/qc/QC-DEV-039-task-filter-core-and-workbench-profiles.md',
  browserVerifier: 'scripts/verify-dev-039-task-workbench-placement-lanes-browser.pw.js',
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
  'placement helper defines local unplaced task identity and persistence',
  source.placement.includes('TASK_WORKBENCH_UNPLACED_BOARD_ID') &&
    source.placement.includes('TASK_WORKBENCH_UNPLACED_STORAGE_KEY') &&
    source.placement.includes('createTaskWorkbenchUnplacedTaskId') &&
    source.placement.includes('isTaskWorkbenchUnplacedTask') &&
    source.placement.includes('readTaskWorkbenchUnplacedTasks') &&
    source.placement.includes('writeTaskWorkbenchUnplacedTasks') &&
    source.placement.includes('createUnplacedTaskNodeFromInboxItem') &&
    source.placement.includes('createNewUnplacedTaskNode'),
);

assert(
  'quick capture legacy inbox can be marked as promoted to an unplaced task node',
  source.quickCaptureStore.includes('markPromoted') &&
    source.quickCaptureStore.includes('promotedTaskNodeId: taskNodeId'),
);

assert(
  'WBS store persists unplaced tasks locally and transitions between unplaced and real boards',
  source.wbsStore.includes("from '../features/taskWorkbench/placement'") &&
    source.wbsStore.includes('isTaskWorkbenchUnplacedTask') &&
    source.wbsStore.includes('readTaskWorkbenchUnplacedTasks') &&
    source.wbsStore.includes('mergeLocalUnplacedTasksForSetNodes') &&
    source.wbsStore.includes('persistTaskWorkbenchUnplacedTask') &&
    source.wbsStore.includes('persistRemoveTaskWorkbenchUnplacedTask') &&
    source.wbsStore.includes('oldWasUnplaced') &&
    source.wbsStore.includes('newIsUnplaced') &&
    source.wbsStore.includes('nodeService.create(newNode.workspaceId, newNode.boardId, newNode)') &&
    source.wbsStore.includes('nodeService.delete(oldNode.workspaceId, oldNode.boardId, id)'),
);

assert(
  'Task Workbench renders explicit unplaced and placed-board droppable lanes',
  source.taskWorkbench.includes('useDroppable') &&
    source.taskWorkbench.includes('data-task-workbench-unplaced-lane="true"') &&
    source.taskWorkbench.includes('data-task-workbench-placed-board-lane="true"') &&
    source.taskWorkbench.includes('data-task-workbench-lane-drop-target="unplaced"') &&
    source.taskWorkbench.includes('data-task-workbench-lane-drop-target="placed-board"') &&
    source.taskWorkbench.includes('data-task-workbench-unplaced-task-card') &&
    source.taskWorkbench.includes('data-task-workbench-placed-task-card') &&
    source.taskWorkbench.includes('data-task-workbench-all-tasks-list="true"') &&
    source.taskWorkbench.includes('data-task-workbench-all-task-card') &&
    source.taskWorkbench.includes('已歸位') &&
    !source.taskWorkbench.includes('所有任務排序') &&
    source.taskWorkbench.includes('sortTasksByDueDate') &&
    source.taskWorkbench.includes("data-task-workbench-unplaced-compact-row={unplacedLane ? 'true' : undefined}") &&
    source.taskWorkbench.includes('kanban-checklist-item') &&
    source.taskWorkbench.includes("placement: 'placed'") &&
    source.taskWorkbench.includes("placement: 'unplaced'"),
);

assert(
  'Task Workbench task lists use dense shared rows without separate drag-handle chrome',
    !source.taskWorkbench.includes('TaskDragHandle') &&
    !source.taskWorkbench.includes('data-task-drag-handle') &&
    source.taskWorkbench.includes('data-task-workbench-all-tasks-list="true"') &&
    source.taskWorkbench.includes('className="space-y-px" data-task-workbench-all-tasks-list="true"') &&
    source.taskWorkbench.includes('className="space-y-px" data-task-workbench-unclassified-list="true"') &&
    source.taskWorkbench.includes('getTaskHierarchyDepth') &&
    source.taskWorkbench.includes('hierarchyDepth={getTaskHierarchyDepth(task, nodes)}') &&
    source.taskWorkbench.includes('data-task-workbench-hierarchy-depth') &&
    !source.taskWorkbench.includes('style: { paddingLeft:') &&
    source.browserVerifier.includes('dense task rows should not render a separate drag handle'),
);

assert(
  'Task Workbench keeps unplaced rows draggable while placed rows are read-only list entries',
    source.taskWorkbench.includes('const renderWorkbenchTaskRow = ({') &&
    source.taskWorkbench.includes('const WorkbenchUnplacedDragCard') &&
    source.taskWorkbench.includes('const WorkbenchPlacedReadOnlyCard') &&
    source.taskWorkbench.includes('const { attributes, listeners, setNodeRef, isDragging } = useDraggable({') &&
    (
      (
        source.taskWorkbench.includes('disabled: !canMoveTask || taskGesture.mobileActionMode') &&
        source.taskWorkbench.includes('const canUseDragSurface = canMoveTask && !taskGesture.mobileActionMode')
      ) ||
      (
        source.taskWorkbench.includes('const canDragTask = task.isTrackingReference ? canManageTaskReference : canMoveTask;') &&
        source.taskWorkbench.includes('disabled: !canDragTask || taskGesture.mobileActionMode || taskGesture.isPlacementPending') &&
        source.taskWorkbench.includes('const canUseDragSurface = canDragTask && !taskGesture.mobileActionMode && !taskGesture.isPlacementPending')
      )
    ) &&
    (
      source.taskWorkbench.includes('ref={canUseDragSurface ? setNodeRef : undefined}') ||
      source.taskWorkbench.includes('if (canUseDragSurface) setNodeRef?.(element);')
    ) &&
    source.taskWorkbench.includes("data-task-workbench-drag-surface={canUseDragSurface ? 'task-row-root' : undefined}") &&
    source.taskWorkbench.includes('{...gestureHandlers}') &&
    source.taskWorkbench.includes('mobileActionEnabled: false') &&
    source.taskWorkbench.includes('sourceKind: null') &&
    source.taskWorkbench.includes('onClick={(event) => {') &&
    source.taskWorkbench.includes('onContextMenu={handleContextMenu}') &&
    source.taskWorkbench.includes("data-task-workbench-unplaced-task-card={unplacedLane ? 'true' : undefined}") &&
    source.taskWorkbench.includes("data-task-workbench-all-task-card={isAllTasksCard ? 'true' : undefined}") &&
    source.taskWorkbench.includes("data-task-workbench-readonly-task-card={placement === 'placed' ? 'true' : undefined}") &&
    (source.taskWorkbench.match(/<WorkbenchTaskRow/g) || []).length >= 2 &&
    !source.taskWorkbench.includes('data-task-drag-handle') &&
    source.dragSensors.includes('distance: 8') &&
    !source.dragSensors.includes('TouchSensor') &&
    source.browserVerifier.includes('assertUnplacedWorkbenchRowDragSurface') &&
    source.browserVerifier.includes('assertPlacedWorkbenchRowReadOnly'),
);

assert(
  'Task Workbench task rows open the shared GlobalContextMenu on right click',
  source.taskWorkbench.includes("import { useTaskInteractionBinding } from '../interactions/task/useTaskInteractionBinding'") &&
    source.taskWorkbench.includes('const interactionBinding = useTaskInteractionBinding({') &&
    source.taskWorkbench.includes('const handleContextMenu = (event: React.MouseEvent) => {') &&
    source.taskWorkbench.includes('void interactionBinding.openMenu({ x: event.clientX, y: event.clientY });') &&
    source.taskWorkbench.includes('onContextMenu={handleContextMenu}') &&
    source.taskWorkbench.includes("data-task-workbench-drag-surface={canUseDragSurface ? 'task-row-root' : undefined}") &&
    !source.taskWorkbench.includes('TaskWorkbenchContextMenu') &&
    !source.taskWorkbench.includes('data-task-workbench-context-menu') &&
    source.browserVerifier.includes('unplaced workbench task should open the shared task context menu') &&
    source.browserVerifier.includes('placed workbench task should open the shared task context menu'),
);

assert(
  'Task Workbench task rows reuse the board task date badge module',
  source.taskDateBadge.includes('export const TaskDateBadge') &&
    source.taskDateBadge.includes("surface === 'kanban-card'") &&
    source.taskDateBadge.includes("surface === 'checklist'") &&
    source.taskDateBadge.includes("data-task-date-surface=\"workbench\"") &&
    (
      (
        source.kanbanCard.includes("import { TaskDateBadge } from './TaskDateBadge'") &&
        source.kanbanChecklist.includes("import { TaskDateBadge } from './TaskDateBadge'")
      ) ||
      (
        source.kanbanCard.includes('KanbanCardPresentation') &&
        source.kanbanCardPresentation.includes("import { TaskDateBadge } from './TaskDateBadge'") &&
        source.kanbanChecklist.includes('TaskChecklistTree') &&
        source.taskChecklistTree.includes("import { TaskDateBadge } from './TaskDateBadge'")
      )
    ) &&
    source.taskWorkbench.includes("import { TaskDateBadge } from './Wbs/TaskDateBadge'") &&
    source.taskWorkbench.includes('const renderWorkbenchTaskContent = ({') &&
    source.taskWorkbench.includes('renderWorkbenchTaskContent({') &&
    source.taskWorkbench.includes('surface="workbench"') &&
    source.taskWorkbench.includes('showStartDate={false}') &&
    source.browserVerifier.includes('unplaced lane should render the same workbench due date badge module') &&
    source.browserVerifier.includes('placed lane should render due date badges from the shared task date module'),
);

assert(
  'Task Workbench lane titles render as sticky section headers above scrollable task rows',
  source.taskWorkbench.includes('data-task-workbench-lane-stack="true"') &&
    source.taskWorkbench.includes('data-task-workbench-lane-resize-handle="true"') &&
    source.taskWorkbench.includes('min-h-0 shrink-0 overflow-y-auto overscroll-contain') &&
    source.taskWorkbench.includes('min-h-0 flex-1 overflow-y-auto overscroll-contain') &&
    !source.taskWorkbench.includes('scrollbar-subtle') &&
    source.indexCss.includes('--scrollbar-system-size: 3px') &&
    source.taskWorkbench.includes('className="space-y-px" data-task-workbench-all-tasks-list="true"') &&
    source.taskWorkbench.includes('className="space-y-px" data-task-workbench-unclassified-list="true"') &&
    source.taskWorkbench.includes("isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
    source.taskWorkbench.includes("isPlacedBoardLaneOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
    source.taskWorkbench.includes('rounded-md border border-slate-600 bg-slate-700') &&
    source.taskWorkbench.includes('w-[104px]') &&
    source.taskWorkbench.includes('w-full min-w-0 shrink-0 items-center gap-2') &&
    source.taskWorkbench.includes('min-w-0 w-[104px] shrink') &&
    source.taskWorkbench.includes('min-w-[80px] shrink-0') &&
    !source.taskWorkbench.includes('absolute left-[112px]') &&
    source.taskWorkbench.includes('text-white') &&
    !source.taskWorkbench.includes('border-b border-slate-300') &&
    !source.taskWorkbench.includes('bg-slate-200/95') &&
    !source.taskWorkbench.includes('bg-[#fbfcfc]/85') &&
    !source.taskWorkbench.includes('bg-[#e8eef2]/95') &&
    !source.taskWorkbench.includes('data-task-workbench-header-accent=') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-modal-add="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-unclassified-input="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-unclassified-add="true"') &&
    source.taskWorkbench.includes('title="新增未歸位任務並開啟任務彈窗"') &&
    source.taskWorkbench.includes('data-task-workbench-section-header="unplaced"') &&
    source.taskWorkbench.includes('data-task-workbench-section-header="all-tasks"') &&
    source.taskWorkbench.includes('data-task-workbench-section-label="unplaced"') &&
    source.taskWorkbench.includes('data-task-workbench-section-label="all-tasks"') &&
    source.taskWorkbench.includes('sticky top-0 z-20') &&
    source.taskWorkbench.includes('className="sr-only" data-task-workbench-all-tasks-count="true"') &&
    source.taskWorkbench.includes('className="sr-only" data-task-workbench-unclassified-count="true"') &&
    source.taskWorkbench.includes('data-task-workbench-all-tasks-count="true"') &&
    source.taskWorkbench.includes('data-task-workbench-unclassified-count="true"'),
);

assert(
  'Task Workbench closed state uses top navigation entry instead of an in-flow collapsed rail',
  source.taskWorkbench.includes('ChevronLeft') &&
    !source.taskWorkbench.includes('ChevronRight') &&
    !source.taskWorkbench.includes('PanelLeftClose') &&
    !source.taskWorkbench.includes('NotebookText') &&
    source.taskWorkbench.includes('data-task-workbench-collapse-toggle="true"') &&
    source.taskWorkbench.includes('<ChevronLeft size={16} />') &&
    source.taskWorkbench.includes('data-task-workbench-inline="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-overlay=') &&
    !source.taskWorkbench.includes('data-task-workbench-backdrop=') &&
    source.taskWorkbench.includes('if (!isExpanded) {') &&
    source.taskWorkbench.includes('return null;') &&
    !source.taskWorkbench.includes('data-task-workbench-panel="collapsed"') &&
    !source.taskWorkbench.includes('data-task-workbench-collapsed-toggle="true"') &&
    !source.taskWorkbench.includes('data-task-workbench-collapsed-count="true"') &&
    source.mainLayout.includes('data-mobile-task-workbench-nav-entry="true"'),
);

assert(
  'Task Workbench migrates legacy unclassified inbox items into task-equivalent unplaced cards',
  (source.taskWorkbench.includes('loadTaskWorkbenchUnplacedTasks') || source.taskWorkbench.includes('readTaskWorkbenchUnplacedTasks')) &&
    source.taskWorkbench.includes('selectOwnedLegacyInboxItems(inboxItems, accountId)') &&
    source.legacyInbox.includes('item.createdBy === accountId') &&
    source.legacyInbox.includes("item.captureStatus === 'untriaged'") &&
    source.legacyInbox.includes('!item.promotedTaskNodeId') &&
    source.taskWorkbench.includes('createUnplacedTaskNodeFromInboxItem') &&
    source.taskWorkbench.includes('markInboxPromoted') &&
    source.taskWorkbench.includes('createNewUnplacedTaskNode') &&
    source.taskWorkbench.includes('selectAndOpenTaskDetails(task.id)'),
);

assert(
  'Task drag committer handles subtree placement while rejecting placed workbench sources',
  source.boardView.includes('commitDesktopTaskDrag') &&
    source.taskDragCommit.includes("activeData?.source === 'task-workbench' && activeData?.placement !== 'unplaced'") &&
    source.taskDragCommit.includes("overData?.type === 'task-workbench-unplaced-lane'") &&
    source.taskDragCommit.includes("overData?.type === 'task-workbench-placed-board-lane'") &&
    source.taskDragCommit.includes('buildMoveTaskSubtreeCommand') &&
    source.taskDragCommit.includes("ownership: { kind: 'account_unplaced' }") &&
    source.taskDragCommit.includes('boardId: overData.boardId') &&
    source.taskDragCommit.includes('commitTaskPlacementCommand'),
);

assert(
  'profile/save/copy and placement-filter schema remain absent',
  !source.taskWorkbench.includes('TaskWorkbenchFilterProfile') &&
    !source.taskWorkbench.includes('readTaskWorkbenchProfiles') &&
    !source.taskWorkbench.includes('writeTaskWorkbenchProfiles') &&
    !source.taskWorkbench.includes('data-task-workbench-profile') &&
    !source.taskWorkbench.includes('placementFilter') &&
    !source.taskWorkbench.includes('customWorkspaceIds') &&
    !source.taskWorkbench.includes('customBoardIds'),
);

assert(
  'DEV-039 docs and scripts register Phase 1B placement gates before production release',
  source.spec.includes('Phase 1B RD Contract') &&
    source.spec.includes('DEV-053 覆寫註記') &&
    source.qa.includes('Phase 1B Placement Lane Verification') &&
    source.qa.includes('DEV-053 覆寫註記') &&
    source.devTask.includes('DEV-053') &&
    source.qc.includes('Phase 1B QC Gate') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-placement-lanes"') &&
    source.packageJson.includes('"verify:dev-039-task-workbench-placement-lanes-browser"') &&
    source.browserVerifier.includes('task-workbench-placement-lanes'),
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
