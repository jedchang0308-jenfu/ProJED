import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const files = {
  css: 'src/index.css',
  compactTokens: 'src/components/ui/compactTokens.ts',
  mainLayout: 'src/components/MainLayout.tsx',
  meetingRecordAvailability: 'src/utils/meetingRecordAvailability.ts',
  appMoreMenu: 'src/components/AppMoreMenu.tsx',
  kanbanColumn: 'src/components/Wbs/KanbanColumn.tsx',
  kanbanColumnPresentation: 'src/components/Wbs/KanbanColumnPresentation.tsx',
  taskDetailsModal: 'src/components/TaskDetailsModal.tsx',
  purposeGuidance: 'src/components/TaskNotes/TaskPurposeGuidance.tsx',
  taskDetailNoteEditor: 'src/components/TaskNotes/TaskDetailNoteEditor.tsx',
  tagPicker: 'src/components/Tags/TagPicker.tsx',
  browserVerifier: 'scripts/verify-dev-031-mobile-density-browser.pw.js',
  packageJson: 'package.json',
};

const read = file => readFileSync(resolve(file), 'utf8');
const results = [];
const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

for (const [label, file] of Object.entries(files)) {
  assert(`file exists:${label}`, existsSync(resolve(file)), file);
}

const source = Object.fromEntries(Object.entries(files).map(([label, file]) => [label, read(file)]));
const normalizedCss = source.css.replace(/\r\n/g, '\n');

assert(
  'compact tokens expose stable mobile density classes',
  source.compactTokens.includes('app-compact-toolbar') &&
    source.compactTokens.includes('app-compact-canvas') &&
    source.compactTokens.includes('app-compact-segmented-button') &&
    source.compactTokens.includes('app-compact-icon-button') &&
    source.compactTokens.includes('app-compact-text-button'),
);

assert(
  'main layout exposes density hooks and mobile three-mode routing',
    source.mainLayout.includes('data-mobile-density="compact"') &&
    source.mainLayout.includes('app-main-nav') &&
    source.mainLayout.includes('app-board-title') &&
    source.meetingRecordAvailability.includes("window.matchMedia('(pointer: coarse)'") &&
    source.meetingRecordAvailability.includes('MOBILE_MEETING_MAX_WIDTH = 640') &&
    source.mainLayout.includes('isMobileLayout') &&
    source.mainLayout.includes("new Set<ViewMode>(['gantt', 'calendar'])") &&
    source.mainLayout.includes("isMobileLayout && mobileBlockedViews.has(nextView)") &&
    source.mainLayout.includes('!isMobileLayout || !mobileBlockedViews.has(option.value)') &&
    source.mainLayout.includes('visibleModeSwitcherOptions') &&
    source.mainLayout.includes('options={visibleModeSwitcherOptions}'),
);

assert(
  'mobile nav removes redundant brand/share info and exposes task workbench entry',
  !source.mainLayout.includes('data-mobile-hidden-brand="true"') &&
    !source.mainLayout.includes('>ProJED<') &&
    !source.mainLayout.includes('Layout className=') &&
    source.mainLayout.includes('data-mobile-task-workbench-nav-entry="true"') &&
    source.mainLayout.includes('handleToggleMobileTaskWorkbench') &&
    source.mainLayout.includes('toggleTaskWorkbenchPanel') &&
    source.mainLayout.includes('data-task-workbench-nav-label="all"') &&
    source.mainLayout.includes('所有任務') &&
    !source.mainLayout.includes('ClipboardList') &&
    source.mainLayout.includes('data-board-switcher="true"') &&
    source.mainLayout.includes('max-w-[48vw]') &&
    source.mainLayout.includes('app-board-title min-w-0 truncate') &&
    source.mainLayout.includes('sm:overflow-visible sm:text-clip') &&
    !source.mainLayout.includes('cursor-text truncate') &&
    !source.mainLayout.includes('data-board-share-open') &&
    source.appMoreMenu.includes('data-board-share-open') &&
    source.appMoreMenu.includes('data-app-more-share="true"'),
);

assert(
  'mobile CSS reduces major whitespace by about 30 percent',
  normalizedCss.includes('目標將主要留白壓到約 70%') &&
    normalizedCss.includes('.app-main-nav') &&
    normalizedCss.includes('height: 34px !important') &&
    normalizedCss.includes('.app-compact-toolbar') &&
    normalizedCss.includes('padding: 7px 8px !important') &&
    normalizedCss.includes('.app-compact-segmented-button') &&
    normalizedCss.includes('height: 26px !important') &&
    normalizedCss.includes('button {\n    min-height: 34px') &&
    normalizedCss.includes('.task-drag-hitbox') &&
    normalizedCss.includes('min-width: 44px'),
);

assert(
  'board surface receives mobile density treatment',
  source.css.includes('[data-mobile-pan-surface="board"]') &&
    source.kanbanColumn.includes('data-kanban-column="true"') &&
    source.kanbanColumn.includes("'data-kanban-column-header': 'true'") &&
    source.css.includes('.kanban-task-card-body') &&
    source.kanbanColumnPresentation.includes('data-mobile-pan-rail="kanban-column"'),
);

assert(
  'task details metadata editor receives compact mobile treatment',
  source.taskDetailsModal.includes('data-task-details-meta-section="true"') &&
    source.taskDetailsModal.includes('data-task-details-meta-grid="true"') &&
    source.taskDetailsModal.includes('data-task-details-date-grid="true"') &&
    source.taskDetailsModal.includes('data-task-details-meta-label-text="true"') &&
    source.taskDetailsModal.includes('data-task-details-meta-control-row="true"') &&
    source.taskDetailsModal.includes('data-task-details-tag-picker-wrap="true"') &&
    source.taskDetailsModal.includes('compact') &&
    source.tagPicker.includes('compact?: boolean') &&
    source.tagPicker.includes('data-tag-picker-trigger="true"') &&
    source.tagPicker.includes('data-tag-picker-compact={compact ?') &&
    source.css.includes('[data-task-details-meta-grid="true"]') &&
    source.css.includes('[data-task-details-meta-label-text="true"]') &&
    source.css.includes('grid-template-columns: minmax(0, 1fr) !important') &&
    source.css.includes('[data-task-details-date-grid="true"]') &&
    source.css.includes('height: 26px !important') &&
    source.css.includes('[data-task-details-tag-picker-wrap="true"] [data-tag-picker-trigger="true"]'),
);

assert(
  'task details add-note action shares the note header row',
  source.taskDetailsModal.includes('data-task-detail-notes-section="true"') &&
    source.taskDetailsModal.includes('data-task-detail-notes-grid="true"') &&
    source.taskDetailNoteEditor.includes('data-task-detail-note-header="true"') &&
    source.taskDetailNoteEditor.includes('data-task-detail-note-add="true"') &&
    source.taskDetailNoteEditor.includes('aria-label="新增備註欄"') &&
    source.taskDetailNoteEditor.includes('onClick={onAdd}') &&
    source.taskDetailNoteEditor.includes('props.isDescription ? <TaskPurposeGuidance /> : undefined') &&
    source.purposeGuidance.includes('要解決什麼問題') &&
    source.purposeGuidance.includes('希望達到什麼結果') &&
    source.taskDetailNoteEditor.includes('aria-placeholder={notePlaceholder}') &&
    source.taskDetailNoteEditor.includes("const notePlaceholder = '';") &&
    !source.taskDetailNoteEditor.includes('noteIndex === 0') &&
    !source.taskDetailsModal.includes('className="mb-3 flex justify-end"'),
);

assert(
  'browser verifier checks mobile three-mode contract and board density',
    source.browserVerifier.includes('setCoarsePointer') &&
    source.browserVerifier.includes('assertMobileNavRedundantInfoHidden') &&
    source.browserVerifier.includes('brandNodeCount === 0') &&
    source.browserVerifier.includes('desktopBrandNodeCount === 0') &&
    source.browserVerifier.includes('data-mobile-task-workbench-nav-entry="true"') &&
    source.browserVerifier.includes('data-board-share-open') &&
    source.browserVerifier.includes('mobile exposes three task modes') &&
    source.browserVerifier.includes('data-mode-switcher-value="board"') &&
    source.browserVerifier.includes('data-mode-switcher-value="goal"') &&
    source.browserVerifier.includes('data-mode-switcher-value="mindmap"') &&
    source.browserVerifier.includes('data-mode-switcher-value="list"') &&
    source.browserVerifier.includes('board density') &&
    source.browserVerifier.includes('desktop nav removes brand and shows full board title') &&
    source.browserVerifier.includes('textOverflow !==') &&
    source.browserVerifier.includes('assertNoVisibleErrors') &&
    source.browserVerifier.includes('visible task density') &&
    source.browserVerifier.includes('task details meta density') &&
    source.browserVerifier.includes('metaHeight <= 320') &&
    source.browserVerifier.includes('maxControlHeight <= 34') &&
    source.browserVerifier.includes('task details note add action density') &&
    source.browserVerifier.includes('addButton.width <= 34') &&
    source.browserVerifier.includes('compact add-note action should still add one note card'),
);

assert(
  'package exposes DEV-031 verifiers',
  source.packageJson.includes('"verify:dev-031-mobile-density"') &&
    source.packageJson.includes('"verify:dev-031-mobile-density-browser"'),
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
