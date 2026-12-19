import { readFileSync } from 'node:fs';

const read = file => readFileSync(file, 'utf8');
const includes = (file, text) => read(file).includes(text);
const matches = (file, pattern) => pattern.test(read(file));
const hasInlineSubmitCancelShortcut = file =>
  /onKeyDown=|handle[A-Za-z]*KeyDown/.test(read(file)) &&
  /key\s*===\s*['"](?:Enter|Escape)['"]/.test(read(file));
const hasImeCompositionGuard = file =>
  includes(file, 'nativeEvent.isComposing') || includes(file, 'event.isComposing') || includes(file, 'e.isComposing');

const checks = [
  {
    name: 'mobile task drag uses dedicated 500ms long press and desktop sensors exclude TouchSensor',
    ok: !includes('src/hooks/useDragSensors.ts', 'TouchSensor') &&
      includes('src/hooks/useDragSensors.ts', '手機 task drag 由 useTaskDragSession') &&
      matches('src/components/Wbs/taskDrag/taskGesturePolicy.ts', /TASK_GESTURE_LONG_PRESS_MS\s*=\s*500/) &&
      matches('src/components/Wbs/taskDrag/taskGesturePolicy.ts', /TASK_GESTURE_PAN_TOLERANCE_PX\s*=\s*8/),
  },
  {
    name: 'keyboard dnd is blocked for form and contenteditable targets',
    ok: includes('src/hooks/useDragSensors.ts', 'isInteractiveEditingTarget') &&
      includes('src/hooks/useDragSensors.ts', 'target.isContentEditable') &&
      includes('src/hooks/useDragSensors.ts', 'nativeEvent.isComposing'),
  },
  {
    name: 'mobile/coarse pointer gantt schedule dragging is disabled',
    ok: includes('src/components/Gantt/GanttTaskBar.tsx', 'useCoarsePointer') &&
      includes('src/hooks/useCoarsePointer.ts', "window.matchMedia('(pointer: coarse)'") &&
      includes('src/components/Gantt/GanttTaskBar.tsx', 'canEditTask && canMoveTask && !isCoarsePointer'),
  },
  {
    name: 'gantt drag only persists on mouseup, not during preview',
    ok: matches(
      'src/components/Gantt/GanttTaskBar.tsx',
      /const handleMouseMove[\s\S]*setSimulatedDates[\s\S]*const handleMouseUp[\s\S]*updateNode\(itm\.id/
    ),
  },
  {
    name: 'inline editing handlers ignore IME composition before submit/cancel shortcuts',
    ok: [
      'src/components/TaskDetailsModal.tsx',
      'src/components/Tags/TagPicker.tsx',
      'src/components/Rag/RagSidebar.tsx',
      'src/components/GlobalDialog.tsx',
    ].every(file => hasImeCompositionGuard(file)) &&
      [
        'src/components/Wbs/KanbanCard.tsx',
        'src/components/Wbs/KanbanChecklist.tsx',
        'src/components/Wbs/KanbanColumn.tsx',
        'src/components/GoalView.tsx',
      ].every(file => !hasInlineSubmitCancelShortcut(file) || hasImeCompositionGuard(file)),
  },
  {
    name: 'context menu clamps to viewport and listens to visual viewport resize',
    ok: includes('src/components/GlobalContextMenu.tsx', 'window.visualViewport') &&
      includes('src/components/GlobalContextMenu.tsx', 'Math.max(VIEWPORT_PADDING') &&
      includes('src/components/GlobalContextMenu.tsx', 'Math.min('),
  },
  {
    name: 'toast is non-blocking above dialogs/menus',
    ok: includes('src/components/ui/ToastContainer.tsx', 'pointer-events-none') &&
      includes('src/components/ui/ToastContainer.tsx', 'z-[10001]') &&
      includes('src/components/ui/ToastContainer.tsx', 'pointer-events-auto'),
  },
  {
    name: 'task details supports deliberate two-finger pinch-in close without changing single-finger scroll behavior',
    ok: includes('src/components/TaskDetailsModal.tsx', 'data-task-details-pinch-close="true"') &&
      includes('src/components/TaskDetailsModal.tsx', 'event.touches.length !== 2') &&
      includes('src/components/TaskDetailsModal.tsx', 'PINCH_CLOSE_MIN_DISTANCE_DELTA') &&
      includes('src/components/TaskDetailsModal.tsx', 'handleClose();'),
  },
  {
    name: 'task model keeps parent/order/kanban stage mutations auditable',
    ok: includes('src/store/useWbsStore.ts', "'parentId' in updates || 'order' in updates || 'kanbanStageId' in updates") &&
      includes('src/store/useWbsStore.ts', 'parentId: newNode.parentId') &&
      includes('src/store/useWbsStore.ts', 'kanbanStageId: newNode.kanbanStageId ?? null'),
  },
  {
    name: 'date boundary guards reject invalid parent/child ranges',
    ok: matches('src/components/GoalView.tsx', /const issue = dateIssue\(dates, patch, useWbsStore\.getState\(\), lockStatus\);\s*if \(issue\) \{ alert\(issue\); return; \}[\s\S]*?updateNode\(node\.id, patch\)/) &&
      includes('src/utils/taskDateEdit.ts', 'startDate > endDate') &&
      includes('src/utils/taskDateEdit.ts', 'value < parent.startDate') &&
      includes('src/utils/taskDateEdit.ts', 'value > parent.endDate') &&
      includes('src/utils/taskDateEdit.ts', 'start ? value > bound : value < bound'),
  },
  {
    name: 'shared task sidebar guards node level and consumes the shared hierarchy token',
    ok: includes('src/components/SharedTaskSidebar.tsx', '<TaskListNameRow') &&
      includes('src/components/Wbs/TaskListNameRow.tsx', 'Number.isFinite(task.level) ? task.level : 0') &&
      includes('src/components/Wbs/TaskListNameRow.tsx', 'depth={depth}') &&
      includes('src/components/Wbs/TaskHierarchyIndentedRow.tsx', "'--task-hierarchy-depth': depth") &&
      includes('src/components/Wbs/TaskHierarchyIndentedRow.tsx', "'--task-hierarchy-base': baseInset") &&
      includes('src/components/Wbs/TaskHierarchyIndentedRow.tsx', 'task-hierarchy-indented-row'),
  },
];

const failed = checks.filter(check => !check.ok);

if (failed.length > 0) {
  console.error('Core regression static verification failed:');
  for (const check of failed) console.error(`- ${check.name}`);
  process.exit(1);
}

console.log(`Core regression static verification passed: ${checks.length} checks.`);
