import fs from 'node:fs';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["031-mobile-density", check031MobileDensity],
  ["047-layout-visual-hierarchy", check047LayoutVisualHierarchy],
  ["064-brand-blue-unification", check064BrandBlueUnification],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check031MobileDensity() {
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
}

async function check047LayoutVisualHierarchy() {
  const read = (path) => readFileSync(path, 'utf8');
  const source = {
    mainLayout: read('src/components/MainLayout.tsx'),
    sidebar: read('src/components/Sidebar.tsx'),
    statusFilterBar: read('src/components/ui/StatusFilterBar.tsx'),
    taskWorkbench: read('src/components/TaskWorkbenchPanel.tsx'),
    boardView: read('src/components/BoardView.tsx'),
    modeSwitcher: read('src/components/ui/ModeSwitcher.tsx'),
  };

  const assert = (name, condition) => {
    if (!condition) {
      console.error(`FAIL: ${name}`);
      process.exitCode = 1;
      return;
    }
    console.log(`PASS: ${name}`);
  };

  const taskCommandCenterTitleBlock =
    source.taskWorkbench.match(/data-task-command-center-title="true"[\s\S]*?全域任務平台[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? '';
  const topbarFilterTriggerBlock =
    source.statusFilterBar.match(/id="filter-menu-trigger"[\s\S]*?<\/button>/)?.[0] ?? '';
  const taskWorkbenchFilterTriggerBlock =
    source.taskWorkbench.match(/data-task-workbench-filter-toggle="true"[\s\S]*?<\/button>/)?.[0] ?? '';

  assert(
    'topbar is tagged and styled as a global command layer',
    source.mainLayout.includes('data-layout-region="topbar"') &&
      source.mainLayout.includes('data-app-topbar="true"') &&
      source.mainLayout.includes('bg-white/95') &&
      source.mainLayout.includes('border-slate-300/80') &&
      source.mainLayout.includes('shadow-[0_1px_8px_rgba(15,23,42,0.08)]'),
  );

  assert(
    'topbar controls are grouped for scanability',
    source.mainLayout.includes('data-topbar-context-group="true"') &&
      source.mainLayout.includes('data-topbar-board-controls="true"') &&
      source.mainLayout.includes('data-topbar-action-group="true"') &&
      source.mainLayout.includes('hidden shrink-0 items-center gap-1 rounded-lg') &&
      source.mainLayout.includes('sm:flex'),
  );

  assert(
    'workspace sidebar is visually quieter than the task command center',
    source.sidebar.includes('data-layout-region="workspace-sidebar"') &&
      source.sidebar.includes('border-r border-slate-300/80 bg-slate-50') &&
      source.sidebar.includes('data-sidebar-workspace-list="true"') &&
      source.sidebar.includes('bg-slate-50/90') &&
      source.sidebar.includes('hover:bg-white hover:shadow-sm'),
  );

  assert(
    'task workbench is promoted as the task command center',
    source.taskWorkbench.includes('data-layout-region="task-command-center"') &&
      source.taskWorkbench.includes('border-r-2 border-slate-300 bg-gradient-to-b from-slate-50 via-slate-100 to-slate-200') &&
      source.taskWorkbench.includes('shadow-[4px_0_20px_rgba(15,23,42,0.12)]') &&
      source.taskWorkbench.includes('data-task-command-center-title="true"') &&
      source.taskWorkbench.includes('border border-slate-300 bg-white'),
  );

  assert(
    'task command center title does not use a filter-like icon',
    taskCommandCenterTitleBlock.includes('全域任務平台') &&
      !taskCommandCenterTitleBlock.includes('<SlidersHorizontal') &&
      source.taskWorkbench.includes('<SlidersHorizontal size={13} />'),
  );

  assert(
    'task command center controls use neutral slate surfaces and the shared brand-blue active state',
    source.taskWorkbench.includes('data-task-workbench-filter-control-area="true"') &&
      source.taskWorkbench.includes('border-b border-slate-300 bg-gradient-to-r from-white via-slate-50 to-slate-100') &&
      source.taskWorkbench.includes('border-slate-300 bg-white text-slate-600') &&
      source.taskWorkbench.includes('hover:bg-slate-200 hover:text-slate-700') &&
      source.statusFilterBar.includes('border-primary/30 bg-primary/10 text-primary'),
  );

  assert(
    'unplaced and placed task bodies share one neutral slate tone while headers use a separate title tone',
    source.taskWorkbench.includes("isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : 'bg-slate-100'") &&
      source.taskWorkbench.includes("isPlacedBoardLaneOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : 'bg-slate-100'") &&
      source.taskWorkbench.includes('bg-slate-200/95') &&
      !source.taskWorkbench.includes('bg-[#fbfcfc]/85') &&
      !source.taskWorkbench.includes('bg-[#e8eef2]/95'),
  );

  assert(
    'topbar task filter trigger is icon-only without visible count or dropdown label',
    topbarFilterTriggerBlock.includes('<SlidersHorizontal size={13} />') &&
      !topbarFilterTriggerBlock.includes('<span') &&
      !topbarFilterTriggerBlock.includes('<ChevronDown') &&
      !topbarFilterTriggerBlock.includes('rounded-full bg-amber-400'),
  );

  assert(
    'task command center filter trigger is icon-only without visible count or dropdown label',
    taskWorkbenchFilterTriggerBlock.includes('<SlidersHorizontal size={13} />') &&
      !taskWorkbenchFilterTriggerBlock.includes('<span') &&
      !taskWorkbenchFilterTriggerBlock.includes('<ChevronDown') &&
      !taskWorkbenchFilterTriggerBlock.includes('rounded-full bg-amber-400'),
  );

  assert(
    'mode switch trigger uses the visible 視角 label without directional arrows',
    source.modeSwitcher.includes('data-mode-switcher-label="view"') &&
      source.modeSwitcher.includes('視角') &&
      !source.modeSwitcher.includes('ChevronDown') &&
      !source.modeSwitcher.includes('ChevronUp'),
  );

  assert(
    'board canvas is tagged and kept neutral behind the task hub',
    source.boardView.includes('data-layout-region="board-shell"') &&
      source.boardView.includes('data-layout-region="board-workspace"') &&
      source.boardView.includes('data-layout-region="board-canvas"') &&
      source.boardView.includes('overflow-hidden bg-slate-100') &&
      source.boardView.includes('bg-slate-100/90'),
  );

  if (process.exitCode) process.exit(process.exitCode);
}

async function check064BrandBlueUnification() {
  const root = process.cwd();
  const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok: Boolean(ok), ...(details ? { details } : {}) });

  const files = {
    css: 'src/index.css',
    brandColors: 'src/components/ui/brandColors.ts',
    relationshipGeometry: 'src/components/MindMap/mindMapGeometry.ts',
    relationshipOverlay: 'src/components/MindMap/MindMapRelationshipOverlay.tsx',
    dragPreview: 'src/components/MindMap/MindMapDragPreviewLayer.tsx',
    workbench: 'src/components/TaskWorkbenchPanel.tsx',
    compactTokens: 'src/components/ui/compactTokens.ts',
    statusFilterBar: 'src/components/ui/StatusFilterBar.tsx',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-064-brand-blue-unification.md',
    qa: 'ai-doc/qa/QA-DEV-064-brand-blue-unification.md',
  };

  for (const [key, relativePath] of Object.entries(files)) {
    assert(`file exists:${key}`, fs.existsSync(path.join(root, relativePath)), relativePath);
  }

  const css = read(files.css);
  const brandColors = read(files.brandColors);
  const geometry = read(files.relationshipGeometry);
  const overlay = read(files.relationshipOverlay);
  const dragPreview = read(files.dragPreview);
  const workbench = read(files.workbench);
  const compactTokens = read(files.compactTokens);
  const statusFilterBar = read(files.statusFilterBar);
  const pkg = read(files.packageJson);
  const spec = read(files.spec);
  const qa = read(files.qa);

  const palette = {
    50: '#eef2ff',
    100: '#e0e7ff',
    200: '#c7d2fe',
    300: '#a5b4fc',
    400: '#818cf8',
    500: '#6366f1',
    600: '#4f46e5',
    700: '#4338ca',
    800: '#3730a3',
    900: '#312e81',
    950: '#1e1b4b',
  };

  assert(
    'CSS and non-CSS brand palette share one authoritative color scale',
    css.includes('@theme static {') &&
    Object.entries(palette).every(([shade, value]) =>
      css.includes(`--color-primary-${shade}: ${value};`) &&
      brandColors.includes(`${shade}: '${value}'`),
    ),
  );

  assert(
    'legacy blue-like Tailwind families resolve to the same brand scale',
    ['blue', 'sky', 'indigo', 'cyan'].every(family =>
      Object.keys(palette).every(shade =>
        css.includes(`--color-${family}-${shade}: var(--color-primary-${shade});`),
      ),
    ),
  );

  assert(
    'primary aliases and in-progress status use the brand scale',
    css.includes('--color-primary: var(--color-primary-500);') &&
      css.includes('--color-primary-hover: var(--color-primary-600);') &&
      css.includes('--color-primary-light: var(--color-primary-50);') &&
      css.includes('--color-status-in-progress: var(--color-primary-600);'),
  );

  const sourceFiles = [];
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolutePath);
      else if (/\.(?:ts|tsx|css)$/.test(entry.name)) sourceFiles.push(absolutePath);
    }
  };
  walk(path.join(root, 'src'));

  const legacyBlueLiteral = /#(?:0284c7|0ea5e9|38bdf8|bae6fd|2563eb|3b82f6|60a5fa|93c5fd|bfdbfe|dbeafe|eff6ff)|rgba\((?:125,211,252|37,99,235|59,130,246)/i;
  const blueGrayLiteral = /#(?:304a5c|324756|536b7b|607789|7893a4|a9bbc8|b7c5cf|c2d0d8|c3ccd2|c7d1d8|cbd5dc|e1e9ee|e4ebef|e4ecf1|e6edf2|e7eef2|e8eef2|edf3f6|eef3f6|f1f5f7|f2f5f7|f7f9fa|fbfcfc)/i;
  const legacyLiteralOffenders = sourceFiles
    .filter(filePath => !filePath.endsWith(path.normalize(files.brandColors)))
    .filter(filePath => legacyBlueLiteral.test(fs.readFileSync(filePath, 'utf8')))
    .map(filePath => path.relative(root, filePath));
  const blueGrayOffenders = sourceFiles
    .filter(filePath => blueGrayLiteral.test(fs.readFileSync(filePath, 'utf8')))
    .map(filePath => path.relative(root, filePath));

  assert('legacy hard-coded blue literals are isolated to the compatibility normalizer', legacyLiteralOffenders.length === 0, legacyLiteralOffenders);
  assert('blue-gray pseudo-brand literals are removed from product source', blueGrayOffenders.length === 0, blueGrayOffenders);

  assert(
    'mind-map SVG and persisted legacy relationship blue use BRAND_BLUE',
    geometry.includes("import { BRAND_BLUE, normalizeLegacyBrandBlue }") &&
      geometry.includes('strokeColor: BRAND_BLUE[500]') &&
      geometry.includes('strokeColor: normalizeLegacyBrandBlue(style?.strokeColor)') &&
      overlay.includes("import { BRAND_BLUE }") &&
      overlay.includes('stroke={active ? BRAND_BLUE[500] : path.style.strokeColor}') &&
      dragPreview.includes('stroke={BRAND_BLUE[600]}'),
  );

  assert(
    'task workbench and shared topbar use neutral slate surfaces with brand-blue active states',
    workbench.includes("isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
      workbench.includes("isPlacedBoardLaneOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
      workbench.includes('rounded-md border border-slate-600 bg-slate-700') &&
      workbench.includes('text-white') &&
      !workbench.includes('bg-slate-200/95') &&
      workbench.includes('bg-primary') &&
       compactTokens.includes('border-slate-300 bg-white text-slate-600') &&
       statusFilterBar.includes('border-primary/30') &&
       statusFilterBar.includes('bg-primary/') &&
       statusFilterBar.includes('text-primary'),
  );

  assert(
    'DEV-064 static and browser verifiers are registered',
    pkg.includes('"verify:dev-064-brand-blue-unification"') &&
      pkg.includes('"verify:dev-064-brand-blue-unification-browser"'),
  );

  assert(
    'PM contract preserves semantic colors and defines brand-blue acceptance',
    spec.includes('品牌藍 500：`#6366F1`') &&
      spec.includes('成功綠、警告橘、危險紅與中性灰不納入品牌藍替換') &&
      qa.includes('QA-064-001') &&
      qa.includes('QA-064-006'),
  );

  const summary = {
    pass: results.filter(result => result.ok).length,
    fail: results.filter(result => !result.ok).length,
  };

  console.log(JSON.stringify({ ok: summary.fail === 0, summary, results }, null, 2));
  if (summary.fail > 0) process.exitCode = 1;
}
