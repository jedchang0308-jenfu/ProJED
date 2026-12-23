import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["017-record-sidebar-resize", check017RecordSidebarResize],
  ["030-sidebar-rename-contract", check030SidebarRenameContract],
  ["042-mobile-left-sidebar-offcanvas", check042MobileLeftSidebarOffcanvas],
  ["092-record-sidebar-quietness", check092RecordSidebarQuietness],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check017RecordSidebarResize() {
  const source = readFileSync('src/components/Records/RecordSidebar.tsx', 'utf8');

  const failures = [];
  const assert = (label, condition) => {
    if (!condition) failures.push(label);
  };

  assert('record sidebar defines persistent width key', source.includes('projed-record-sidebar-width'));
  assert('record sidebar clamps minimum width', source.includes('MIN_RECORD_SIDEBAR_WIDTH = 320'));
  assert('record sidebar clamps maximum width', source.includes('MAX_RECORD_SIDEBAR_WIDTH = 760'));
  assert('record sidebar reserves main view width', source.includes('RECORD_SIDEBAR_MAIN_VIEW_MIN_WIDTH = 560'));
  assert('record sidebar reads localStorage width', source.includes('readRecordSidebarWidth'));
  assert('record sidebar persists localStorage width', source.includes('persistRecordSidebarWidth'));
  assert('record sidebar uses css variable width on desktop', source.includes('sm:w-[var(--record-sidebar-width)]'));
  assert('record sidebar no longer hard-codes desktop width', !source.includes('sm:w-[390px]'));
  assert('record sidebar exposes resize handle', source.includes('record-sidebar-resize-handle'));
  assert('record sidebar listens for pointer movement', source.includes("window.addEventListener('pointermove'"));
  assert('record sidebar listens for pointer end', source.includes("window.addEventListener('pointerup'"));
  assert('record sidebar supports keyboard resize', source.includes('handleResizeKeyDown'));
  assert('record sidebar marks resize handle as separator', source.includes('role="separator"'));

  if (failures.length > 0) {
    console.error('DEV-017 record sidebar resize verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log('DEV-017 record sidebar resize verification passed: sidebar width is resizable and persisted.');
}

async function check030SidebarRenameContract() {
  const files = {
    sidebar: 'src/components/Sidebar.tsx',
    globalContextMenu: 'src/components/GlobalContextMenu.tsx',
    mainLayout: 'src/components/MainLayout.tsx',
    browserVerifier: 'scripts/verify-dev-030-sidebar-rename-contract-browser.pw.js',
    packageJson: 'package.json',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const sidebar = read(files.sidebar);
  const globalContextMenu = read(files.globalContextMenu);
  const browserVerifier = read(files.browserVerifier);
  const pkg = read(files.packageJson);

  assert(
    'workspace title is focusable but not click-to-edit',
    sidebar.includes('data-sidebar-workspace-title="true"') &&
      sidebar.includes("event.key !== 'F2'") &&
      sidebar.includes('startWorkspaceTitleEdit(workspace)') &&
      !sidebar.includes('onClick={() => startWorkspaceTitleEdit(ws)}') &&
      !sidebar.includes('title="點擊改名，右鍵開啟選單"'),
  );

  assert(
    'board title click bubbles to board row instead of starting rename',
    sidebar.includes('data-sidebar-board-row="true"') &&
      sidebar.includes('data-sidebar-board-title="true"') &&
      sidebar.includes("event.key === 'F2'") &&
      sidebar.includes('startBoardTitleEdit(ws, board)') &&
      sidebar.includes('點擊開啟看板，右鍵開啟選單，F2 重新命名') &&
      !sidebar.includes('event.stopPropagation();\n                              if (!canEditBoardSettings) return;\n                              startBoardTitleEdit(ws, board);'),
  );

  assert(
    'explicit context menu rename entry points remain available',
    globalContextMenu.includes('handleRenameWorkspace') &&
      globalContextMenu.includes('setPendingWorkspaceTitleEditId(contextMenuState.workspaceId)') &&
      globalContextMenu.includes('重新命名工作區') &&
      globalContextMenu.includes('handleRenameBoard') &&
      globalContextMenu.includes('setPendingBoardTitleEdit({') &&
      globalContextMenu.includes('重新命名看板'),
  );

  assert(
    'active board topbar title is a non-editing Sidebar switcher',
    !read(files.mainLayout).includes('contentEditable') &&
      !read(files.mainLayout).includes('updateBoardTitle') &&
      read(files.mainLayout).includes('data-board-switcher="true"') &&
      read(files.mainLayout).includes('data-topbar-board-title="true"') &&
      read(files.mainLayout).includes('onClick={handleToggleWorkspaceSidebar}') &&
      read(files.mainLayout).includes('aria-expanded={isSidebarOpen}'),
  );

  assert(
    'browser verifier covers click, right-click, F2, Enter, and Escape',
    browserVerifier.includes('workspace-click-no-rename') &&
      browserVerifier.includes('workspace-context-menu-rename') &&
      browserVerifier.includes('workspace-f2-rename') &&
      browserVerifier.includes('board-click-no-rename') &&
      browserVerifier.includes('board-context-menu-rename') &&
      browserVerifier.includes('board-f2-rename') &&
      browserVerifier.includes("await page.keyboard.press('Escape')") &&
      browserVerifier.includes("await page.keyboard.press('Enter')"),
  );

  assert(
    'package exposes DEV-030 verifiers',
    pkg.includes('"verify:dev-030-sidebar-rename-contract"') &&
      pkg.includes('"verify:dev-030-sidebar-rename-contract-browser"'),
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

async function check042MobileLeftSidebarOffcanvas() {
  const files = {
    sidebar: 'src/components/Sidebar.tsx',
    taskWorkbench: 'src/components/TaskWorkbenchPanel.tsx',
    mainLayout: 'src/components/MainLayout.tsx',
    layoutPreferences: 'src/features/layout/preferences.ts',
    browserVerifier: 'scripts/verify-dev-042-mobile-left-sidebar-offcanvas-browser.pw.js',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-042-mobile-left-sidebar-offcanvas-collapse.md',
    qa: 'ai-doc/qa/QA-DEV-042-mobile-left-sidebar-offcanvas-collapse.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const source = Object.fromEntries(Object.entries(files).map(([label, file]) => [label, read(file)]));

  assert(
    'Sidebar keeps one responsive component for mobile-only close behavior',
    source.sidebar.includes("(max-width: 767px), (hover: none) and (pointer: coarse)") &&
      source.sidebar.includes('isNarrowViewport') &&
      source.sidebar.includes('if (isNarrowViewport) setSidebarOpen(false);'),
  );

  assert(
    'mobile collapsed Sidebar is removed from layout flow',
    source.sidebar.includes('if (!isSidebarOpen)') &&
      source.sidebar.includes('return null;') &&
      !source.sidebar.includes("'w-10'") &&
      !source.sidebar.includes('data-sidebar-panel={isSidebarOpen ?'),
  );

  assert(
    'Sidebar is inline on every viewport and never renders an overlay or backdrop',
    source.sidebar.includes('data-sidebar-inline="true"') &&
      source.sidebar.includes('relative z-10 h-full flex-shrink-0') &&
      !source.sidebar.includes('data-sidebar-overlay') &&
      !source.sidebar.includes('data-mobile-sidebar-overlay') &&
      !source.sidebar.includes('data-sidebar-backdrop') &&
      !source.sidebar.includes('data-mobile-sidebar-backdrop') &&
      !source.sidebar.includes('fixed bottom-0 left-0 top-10'),
  );

  assert(
    'desktop Sidebar closed state also removes in-flow rail',
    source.sidebar.includes('data-sidebar-panel="expanded"') &&
      source.sidebar.includes('data-sidebar-inline') &&
      !source.sidebar.includes('data-sidebar-panel="collapsed"') &&
      !source.sidebar.includes('ChevronRight') &&
      !source.sidebar.includes('data-sidebar-task-workbench-button="true"'),
  );

  assert(
    'TaskWorkbenchPanel uses the same inline panel state on mobile and desktop',
      source.taskWorkbench.includes('const isExpanded = panelPrefs.open;') &&
      source.taskWorkbench.includes('if (!isExpanded)') &&
      source.taskWorkbench.includes('return null;') &&
      source.taskWorkbench.includes('data-task-workbench-inline="true"') &&
      source.taskWorkbench.includes('relative z-20 flex h-full') &&
      !source.taskWorkbench.includes('mobileOverlayOpen') &&
      !source.taskWorkbench.includes('data-task-workbench-overlay') &&
      !source.taskWorkbench.includes('data-mobile-task-workbench-overlay') &&
      !source.taskWorkbench.includes('data-task-workbench-backdrop') &&
      !source.taskWorkbench.includes('data-mobile-task-workbench-backdrop') &&
      !source.taskWorkbench.includes('data-task-workbench-panel="collapsed"') &&
      !source.taskWorkbench.includes('data-task-workbench-collapsed-toggle') &&
      !source.taskWorkbench.includes('data-task-workbench-collapsed-count'),
  );

  assert(
    'TaskWorkbench shares the persisted open and width preferences across viewports',
    source.taskWorkbench.includes('const [panelPrefs, setPanelPrefs]') &&
      source.taskWorkbench.includes('readTaskWorkbenchPanelPrefs(accountId)') &&
      source.taskWorkbench.includes('const panelWidthStyle = getSharedInlinePanelWidthStyle(panelWidth);') &&
      !source.taskWorkbench.includes('MOBILE_TASK_WORKBENCH_WIDTH') &&
      !source.taskWorkbench.includes('MOBILE_TASK_WORKBENCH_VIEWPORT_GUTTER'),
  );

  assert(
    'mobile Sidebar and TaskWorkbench share the same inline width helper',
    source.layoutPreferences.includes('SHARED_INLINE_PANEL_VIEWPORT_GUTTER = 48;') &&
      source.layoutPreferences.includes('getSharedInlinePanelWidthStyle') &&
      source.sidebar.includes('readTaskWorkbenchPanelPrefs(accountId)') &&
      source.sidebar.includes('getSharedInlinePanelWidthStyle(mobileSharedPanelWidth)') &&
      source.taskWorkbench.includes('getSharedInlinePanelWidthStyle(panelWidth)'),
  );

  assert(
    'mobile and desktop reuse the same Sidebar and TaskWorkbench component instances',
    (source.mainLayout.match(/<Sidebar\s*\/>/g) || []).length === 1 &&
      !source.mainLayout.includes('MobileSidebar') &&
      !source.taskWorkbench.includes('MobileTaskWorkbench'),
  );

  assert(
    'desktop TaskWorkbench opens from top navigation without a collapsed rail',
    source.mainLayout.includes('data-mobile-task-workbench-nav-entry="true"') &&
      source.mainLayout.includes('data-task-workbench-nav-label="all"') &&
      source.mainLayout.includes('toggleTaskWorkbenchPanel') &&
      source.mainLayout.includes('if (isMobileLayout) setSidebarOpen(false);') &&
      !source.mainLayout.includes('sm:hidden"\n            title="開啟全域任務平台"') &&
      !source.taskWorkbench.includes('className="flex w-6 shrink-0'),
  );

  assert(
    'Sidebar and TaskWorkbench use inline flex positioning',
    source.sidebar.includes('relative z-10 h-full flex-shrink-0') &&
      source.taskWorkbench.includes('relative z-20 flex h-full') &&
      source.taskWorkbench.includes('style={{ width: panelWidthStyle }}') &&
      !source.taskWorkbench.includes('const panelBackdropLeft = shouldOffsetForDesktopSidebar') &&
      !source.taskWorkbench.includes('panelOverlayLeft') &&
      source.sidebar.includes('if (isNarrowViewport) setSidebarOpen(false);'),
  );

  assert(
    'MainLayout exposes accessible toggle and measurable main surface',
    source.mainLayout.includes('data-main-sidebar-toggle="true"') &&
      source.mainLayout.includes('data-board-switcher="true"') &&
      source.mainLayout.indexOf('data-board-switcher="true"') < source.mainLayout.indexOf('data-mobile-task-workbench-nav-entry="true"') &&
      source.mainLayout.includes('data-topbar-board-title="true"') &&
      source.mainLayout.includes('aria-expanded={isSidebarOpen}') &&
      source.mainLayout.includes('aria-controls="workspace-board-sidebar"') &&
      source.sidebar.includes('id="workspace-board-sidebar"') &&
      source.mainLayout.includes('data-mobile-task-workbench-nav-entry="true"') &&
      source.mainLayout.includes('data-task-workbench-nav-label="all"') &&
      source.mainLayout.includes('toggleTaskWorkbenchPanel') &&
      source.taskWorkbench.includes('TOGGLE_PANEL_EVENT') &&
      source.mainLayout.includes('aria-label={activeBoard') &&
      source.mainLayout.includes('data-app-main="true"'),
  );

  assert(
    'DEV-042 package scripts are registered',
    source.packageJson.includes('"verify:dev-042-mobile-left-sidebar-offcanvas"') &&
      source.packageJson.includes('"verify:dev-042-mobile-left-sidebar-offcanvas-browser"'),
  );

  assert(
    'DEV-042 docs capture deferred scope and all-phase coverage',
    source.spec.includes('Deferred Scope Audit') &&
      source.spec.includes('All-Phase Coverage Matrix') &&
      source.qa.includes('Zero-Tolerance Failures') &&
      source.qa.includes('All-Phase QA Coverage Matrix'),
  );

  assert(
    'DEV-042 docs capture the shared inline layout replacement',
    source.spec.includes('手機與桌機共用 Inline 元件增補') &&
      source.spec.includes('Intentional replacement') &&
      source.qa.includes('手機與桌機共用 inline 元件') &&
      source.qa.includes('不得存在 overlay 或 backdrop'),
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

async function check092RecordSidebarQuietness() {
  const source = readFileSync('src/components/Records/RecordSidebar.tsx', 'utf8');
  const meetingImportControl = readFileSync('src/components/Records/MeetingProjectChangeImportControl.tsx', 'utf8');
  const editorSource = readFileSync('src/components/Records/RecordContentEditor.tsx', 'utf8');
  const recordStore = readFileSync('src/store/useRecordStore.ts', 'utf8');
  const spec = readFileSync('ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md', 'utf8');

  const required = [
    'data-record-sidebar-title',
    'data-record-sidebar-collapse-toggle',
    'data-record-sidebar-collapse-direction="right"',
    'data-record-sidebar-expand-direction="left"',
    'aria-label={isLiveMeeting ? \'收合會議速記面板\' : \'收合紀錄面板\'}',
    '<ChevronRight size={16} />',
    '<ChevronLeft size={17} />',
    'shouldShowMeetingRecoveryStatus',
    'meetingDraftRecovery.cloudStatus === \'saving\'',
    'data-record-datetime-input={dataAttribute}',
    'YYYY/MM/DD HH:mm',
    'data-record-meeting-meta-grid',
    'data-record-content-header',
    'const meetingWorkflowStepsForDisplay: MeetingWorkflowArrowStepItem[] = meetingWorkflowSteps',
    'data-record-compact-controls className="rounded-md border border-slate-200 bg-white"',
    'selectedLinks.length ? (',
    'selectedLinks.length && isLinkedTasksOpen',
    'flex h-9 min-w-0 flex-1',
    'cursor-pointer',
    'hover:bg-emerald-800',
    'className="truncate text-[10px] font-semibold leading-3"',
    'className="flex min-h-0 flex-1 flex-col overflow-auto"',
    'data-record-composer-scroll-owner',
    'data-record-recent-records',
    '<div className="flex min-h-0 flex-1 flex-col space-y-3">',
    'data-record-composer-meta className="flex flex-1 flex-col space-y-3"',
    "const contentMinHeightClass = draft?.type === 'meeting' ? 'min-h-[220px]' : 'min-h-[150px]'",
    'editorContainerClassName={`flex ${contentMinHeightClass}',
    'data-record-composer-variant={composerVariant}',
  ];

  const forbidden = [
    'BookOpenText',
    'CircleHelp',
    'PanelRightClose',
    'PanelRightOpen',
    'RecordHelpDialog',
    'data-record-help-dialog',
    '紀錄功能說明',
    'AI選用',
    '本機已保存，雲端已完成 checkpoint',
    '本機已保存，等待雲端 checkpoint',
    '雲端已保存',
    'UsersRound',
    '已關聯',
    'AI整理來源：任務變更',
    '速記、AI整理、校稿與發布在同一條流程上操作。',
    '會議流程',
    'getMeetingWorkflowStepIcon',
    'getMeetingWorkflowStepHint',
    'data-record-status-summary',
    '目前狀態',
    'data-record-meeting-actions',
    'data-record-meeting-save-draft',
    'text-slate-400">分享範圍</span>',
  ];

  const failures = [];
  for (const snippet of required) {
    if (!source.includes(snippet)) failures.push(`source missing: ${snippet}`);
  }
  for (const snippet of forbidden) {
    if (source.includes(snippet)) failures.push(`source forbidden snippet present: ${snippet}`);
  }
  if (!meetingImportControl.includes("message && (status === 'loading' || status === 'error')")) {
    failures.push('only actionable meeting import feedback should be rendered');
  }
  for (const snippet of ['editorContainerClassName?: string', 'editorContainerClassName ||']) {
    if (!editorSource.includes(snippet)) failures.push(`editor source missing: ${snippet}`);
  }
  if (!recordStore.includes("? '會議紀錄'")) {
    failures.push('new meeting default title should not include a date suffix');
  }
  if (!spec.includes('2026-08-27 UI 精簡 addendum') || !spec.includes('不顯示 `0 / 未選取` 摘要')) {
    failures.push('SPEC-020 should document the current sidebar quietness addendum');
  }

  if (failures.length) {
    console.error('DEV-092 record sidebar quietness verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(`DEV-092 record sidebar quietness verification passed: ${required.length + forbidden.length + 1 + 2} checks.`);
}
