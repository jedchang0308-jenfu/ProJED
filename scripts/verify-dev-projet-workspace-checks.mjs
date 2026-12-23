import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scenarios = new Map([
  ["017-record-sidebar-resize", check017RecordSidebarResize],
  ["030-sidebar-rename-contract", check030SidebarRenameContract],
  ["042-mobile-left-sidebar-offcanvas", check042MobileLeftSidebarOffcanvas],
  ["092-record-sidebar-quietness", check092RecordSidebarQuietness],
  ["034-pwa-install-guidance", check034PwaInstallGuidance],
  ["043-system-page-exit", check043SystemPageExit],
  ["072-global-dialog-keyboard-navigation", check072GlobalDialogKeyboardNavigation],
  ["026-trello-like-board-share-ui", check026TrelloLikeBoardShareUi],
  ["035-workspace-delete-persistence-fix", check035WorkspaceDeletePersistenceFix],
  ["036-trello-like-workspace-governance", check036TrelloLikeWorkspaceGovernance],
  ["038-settings-scope-consistency", check038SettingsScopeConsistency],
  ["031-mobile-density", check031MobileDensity],
  ["047-layout-visual-hierarchy", check047LayoutVisualHierarchy],
  ["064-brand-blue-unification", check064BrandBlueUnification],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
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
      sidebar.includes("event.key === 'F2'") &&
      sidebar.includes('tabIndex={0}') &&
      sidebar.includes("ws.sessionCapabilities?.includes('manage_workspace_settings')) startWorkspaceTitleEdit(ws)") &&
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
    'Sidebar keeps one responsive component for board selection and backdrop close behavior',
    source.sidebar.includes("event.target === event.currentTarget && isPrimaryPointerActivation(event)") &&
      source.sidebar.includes('switchBoard(ws.id, board.id)') &&
      source.sidebar.includes('setSidebarOpen(false);'),
  );

  assert(
    'mobile collapsed Sidebar is removed from layout flow',
    source.sidebar.includes('if (!isSidebarOpen)') &&
      source.sidebar.includes('return null;') &&
      !source.sidebar.includes("'w-10'") &&
      !source.sidebar.includes('data-sidebar-panel={isSidebarOpen ?'),
  );

  assert(
    'workspace picker uses one accessible modal with a backdrop',
    source.sidebar.includes('data-sidebar-inline="true"') &&
      source.sidebar.includes('data-sidebar-modal-dialog="true"') &&
      !source.sidebar.includes('data-sidebar-overlay') &&
      !source.sidebar.includes('data-mobile-sidebar-overlay') &&
      source.sidebar.includes('aria-modal="true"') &&
      source.sidebar.includes('role="dialog"') &&
      source.sidebar.includes('data-sidebar-backdrop="true"') &&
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
    'picker is viewport bounded and task panel retains inline width',
    source.layoutPreferences.includes('SHARED_INLINE_PANEL_VIEWPORT_GUTTER = 48;') &&
      source.layoutPreferences.includes('getSharedInlinePanelWidthStyle') &&
      read('src/components/WorkspacePicker.css').includes('width: min(960px, 100%);') &&
      read('src/components/WorkspacePicker.css').includes('max-height: 88dvh;') &&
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
    'picker overlays the inline task panel',
    source.sidebar.includes('data-sidebar-modal-dialog="true"') &&
      source.taskWorkbench.includes('relative z-20 flex h-full') &&
      source.taskWorkbench.includes('style={{ width: panelWidthStyle }}') &&
      !source.taskWorkbench.includes('const panelBackdropLeft = shouldOffsetForDesktopSidebar') &&
      !source.taskWorkbench.includes('panelOverlayLeft') &&
      source.sidebar.includes('setSidebarOpen(false);'),
  );

  assert(
    'MainLayout exposes accessible toggle and measurable main surface',
    source.mainLayout.includes('data-main-sidebar-toggle="true"') &&
      source.mainLayout.includes('data-board-switcher="true"') &&
      source.mainLayout.indexOf('data-board-switcher="true"') > source.mainLayout.indexOf('data-mobile-task-workbench-nav-entry="true"') &&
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

async function check034PwaInstallGuidance() {
  const files = {
    appInstallAssistant: 'src/components/AppInstallAssistant.tsx',
    pwaInstallService: 'src/services/pwaInstallService.ts',
    settingsView: 'src/components/SettingsView.tsx',
    quickCaptureStore: 'src/store/useQuickCaptureStore.ts',
    types: 'src/types/index.ts',
    app: 'src/App.tsx',
    main: 'src/main.tsx',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-034-fast-start-pwa-install-guidance.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const source = Object.fromEntries(Object.entries(files).map(([label, file]) => [label, read(file)]));
  const userFacingInstallText = source.appInstallAssistant.replace(/import[\s\S]*?type PwaInstallContext,\n} from '..\/services\/pwaInstallService';/, '');
  const forbiddenTechnicalTerms = ['Service Worker', 'service worker', 'manifest', 'cache', 'PWA'];
  const forbiddenMatches = forbiddenTechnicalTerms.filter(term => userFacingInstallText.includes(term));

  assert(
    'install service captures browser install event and persists preference',
    source.pwaInstallService.includes("window.addEventListener('beforeinstallprompt'") &&
      source.pwaInstallService.includes('event.preventDefault()') &&
      source.pwaInstallService.includes('deferredPrompt = event as BeforeInstallPromptEvent') &&
      source.pwaInstallService.includes("window.addEventListener('appinstalled'") &&
      source.pwaInstallService.includes("const INSTALL_STATUS_KEY = 'projed.pwaInstall.status'") &&
      source.pwaInstallService.includes('snoozedUntil') &&
      source.pwaInstallService.includes('dismissed: true') &&
      source.pwaInstallService.includes('resetPwaInstallPreference'),
  );

  assert(
    'install service separates platform states for simple guidance',
    source.pwaInstallService.includes("'embedded'") &&
      source.pwaInstallService.includes("'ios-safari'") &&
      source.pwaInstallService.includes("'android-installable'") &&
      source.pwaInstallService.includes("'desktop-installable'") &&
      source.pwaInstallService.includes('isStandaloneDisplay') &&
      source.pwaInstallService.includes('isEmbeddedBrowser'),
  );

  assert(
    'app boot wires install listener before app lifecycle',
    source.main.includes("import { setupPwaInstallPromptListener } from './services/pwaInstallService'") &&
      source.main.includes('setupPwaInstallPromptListener();') &&
      source.main.includes('setupPwaLifecycle();') &&
      source.main.indexOf('setupPwaInstallPromptListener();') < source.main.indexOf('setupPwaLifecycle();'),
  );

  assert(
    'auto install assistant is not mounted globally; retired quick capture shell stays absent',
    !source.app.includes("import { AppInstallAssistant } from './components/AppInstallAssistant'") &&
      !source.app.includes('<AppInstallAssistant') &&
      !source.app.includes('QuickCaptureShell') &&
      !existsSync(resolve('src/components/QuickCaptureShell.tsx')),
  );

  assert(
    'settings page exposes the two App installation choices',
    source.settingsView.includes("id: 'app'") &&
      source.settingsView.includes("label: '安裝APP'") &&
      source.settingsView.includes('<AppInstallAssistant mode="settings" />') &&
      source.appInstallAssistant.includes('data-pwa-install-settings') &&
      source.appInstallAssistant.includes('data-app-install-choice={app.id}') &&
      source.appInstallAssistant.includes("name: 'ProJet 主程式'") &&
      source.appInstallAssistant.includes("name: 'ProJet-快記'"),
  );

  assert(
    'quick App choice leads to its independent installation page with same-account guidance',
    source.appInstallAssistant.includes("data-quick-task-install-cta={app.id === 'quick' ? 'true' : undefined}") &&
      source.appInstallAssistant.includes('data-quick-task-install-link="true"') &&
      source.appInstallAssistant.includes('href={getQuickInstallUrl(window.location.origin)}') &&
      source.appInstallAssistant.includes('開啟 ProJet-快記安裝頁') &&
      source.appInstallAssistant.includes('與主程式相同的 Google 帳號登入') &&
      !/自動.{0,8}兩.{0,8}圖示|立即.{0,8}捷徑|iOS.{0,8}長按/u.test(source.appInstallAssistant),
  );

  assert(
    'settings install choices remain available without an automatic prompt mount',
    !source.app.includes('<AppInstallAssistant') &&
      source.settingsView.includes('<AppInstallAssistant mode="settings" />') &&
      source.appInstallAssistant.includes('data-pwa-install-settings') &&
      source.appInstallAssistant.includes('mode === \'settings\''),
  );

  assert(
    'guidance text is short and platform-specific',
    source.appInstallAssistant.includes('點分享') &&
      source.appInstallAssistant.includes('選加入主畫面') &&
      source.appInstallAssistant.includes('點新增') &&
      source.appInstallAssistant.includes('用 Safari 或 Chrome 開啟') &&
      source.appInstallAssistant.includes('加入主畫面') &&
      source.appInstallAssistant.includes('稍後') &&
      source.appInstallAssistant.includes('不再提示') &&
      source.appInstallAssistant.includes('data-main-install-action="true"') &&
      source.appInstallAssistant.includes('安裝 ProJet 主程式') &&
      source.appInstallAssistant.includes('開啟 ProJet-快記安裝頁'),
  );

  assert(
    'user-facing install assistant avoids technical implementation terms',
    forbiddenMatches.length === 0,
    forbiddenMatches,
  );

  assert(
    'quick capture store persists private pending inbox items locally',
    source.quickCaptureStore.includes("const QUICK_CAPTURE_STORAGE_KEY = 'projed.quickCapture.inboxItems'") &&
      source.quickCaptureStore.includes('syncStatus: \'pending\'') &&
      source.quickCaptureStore.includes('captureStatus: \'untriaged\'') &&
      source.quickCaptureStore.includes('itemType = \'note\'') &&
      source.quickCaptureStore.includes('writeItems(nextItems)') &&
      source.quickCaptureStore.includes('markCompleted') &&
      source.quickCaptureStore.includes('clearCompleted'),
  );

  assert(
    'InboxItem type aligns with SPEC-002 local-first fields',
    source.types.includes("export type InboxItemType = 'todo' | 'someday' | 'note'") &&
      source.types.includes("export type InboxItemCaptureStatus = 'untriaged' | 'today' | 'completed' | 'archived'") &&
      source.types.includes("export type InboxItemSyncStatus = 'pending' | 'synced' | 'failed'") &&
      source.types.includes('export interface InboxItem') &&
      source.types.includes('promotedTaskNodeId?: string | null'),
  );

  assert(
    'retired quick capture floating shell remains absent while local inbox storage is kept for migration',
    !existsSync(resolve('src/components/QuickCaptureShell.tsx')) &&
      !source.app.includes('data-quick-capture-shell') &&
      source.quickCaptureStore.includes('markPromoted') &&
      source.types.includes('promotedTaskNodeId?: string | null'),
  );

  assert(
    'package exposes DEV-034 verifier',
    source.packageJson.includes('"verify:dev-034-pwa-install-guidance"'),
  );

  assert(
    'SPEC-034 is promoted into DEV-034 delivery governance',
    source.spec.includes('DEV-034') &&
      source.spec.includes('PWA 安裝助理') &&
      source.spec.includes('QuickCaptureShell 已退役') &&
      source.spec.includes('資料同步分層'),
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

async function check043SystemPageExit() {
  const files = {
    account: 'src/components/account-menu.tsx',
    mainLayout: 'src/components/MainLayout.tsx',
    sidebar: 'src/components/Sidebar.tsx',
    appMoreMenu: 'src/components/AppMoreMenu.tsx',
    settingsView: 'src/components/SettingsView.tsx',
    recordsView: 'src/components/Records/RecordsView.tsx',
    browserVerifier: 'scripts/verify-dev-043-system-page-exit-browser.pw.js',
    packageJson: 'package.json',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const source = Object.fromEntries(Object.entries(files).map(([label, file]) => [label, read(file)]));

  assert(
    'Settings and Records expose the same content return affordance',
    source.settingsView.includes('data-system-page-return-button="true"') &&
      source.settingsView.includes('data-settings-return-button="true"') &&
      source.recordsView.includes('data-system-page-return-button="true"') &&
      source.recordsView.includes('data-records-return-button="true"') &&
      source.settingsView.includes('回到看板') &&
      source.recordsView.includes('回到看板'),
  );

  assert(
    'MainLayout applies Escape consistently to settings and records pages',
    source.mainLayout.includes("const isSystemPageView = isSettingsScopeView || currentView === 'records';") &&
      source.mainLayout.includes("event.key === 'Escape' && isSystemPageView") &&
      source.mainLayout.includes('returnToBoard();') &&
      !source.mainLayout.includes('離開設定'),
  );

  assert(
    'Account and overflow menus expose Settings and Records routes with active return behavior',
    source.account.includes('data-app-more-settings="true"') &&
      source.appMoreMenu.includes('data-app-more-records="true"') &&
      source.appMoreMenu.includes("title={isRecordsView ? '回到看板' : '紀錄庫'}") &&
      source.appMoreMenu.includes("settingsTitle={isSettingsScopeView ? '回到看板' : '設定'}") &&
      source.mainLayout.includes("const nextView = isRecordsView ? (activeBoard ? 'board' : 'home') : 'records';") &&
      source.mainLayout.includes("const nextView = isSettingsScopeView ? (activeBoard ? 'board' : 'home') : 'settings';") &&
      source.mainLayout.includes('void guardRecordDraft('),
  );

  assert(
    'Account identity and sign-out action live in the account menu, not the workspace sidebar',
    source.account.includes('data-app-more-account="true"') &&
      source.account.includes('data-app-more-sign-out="true"') &&
      source.appMoreMenu.includes('currentUser.email') &&
      source.appMoreMenu.includes('signOut()') &&
      !source.sidebar.includes('data-sidebar-settings-button="true"') &&
      !source.sidebar.includes('data-sidebar-records-button="true"') &&
      !source.sidebar.includes('currentUser?.displayName'),
  );

  assert(
    'Settings board rows remain clickable instead of locked or greyed out',
    !source.sidebar.includes('isBoardSwitchLocked') &&
      !source.sidebar.includes('cursor-not-allowed text-slate-300 opacity-70') &&
      !source.sidebar.includes('請先離開設定頁面再切換專案') &&
      !source.sidebar.includes('設定中') &&
      source.sidebar.includes("title={canEditBoardSettings ? '點擊開啟看板，右鍵開啟選單，F2 重新命名' : '點擊開啟看板'}"),
  );

  assert(
    'DEV-043 package scripts are registered',
    source.packageJson.includes('"verify:dev-043-system-page-exit"') &&
      source.packageJson.includes('"verify:dev-043-system-page-exit-browser"'),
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

async function check072GlobalDialogKeyboardNavigation() {
  const root = resolve('.');
  const source = readFileSync(resolve(root, 'src/components/GlobalDialog.tsx'), 'utf8');
  const appSource = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');

  assert.ok(source.includes('data-global-dialog="true"'), 'GlobalDialog must expose a stable dialog marker');
  assert.ok(source.includes('role="dialog"'), 'GlobalDialog must expose dialog semantics');
  assert.ok(source.includes('aria-modal="true"'), 'GlobalDialog must be modal to assistive technology');
  assert.ok(source.includes("e.key === 'ArrowLeft'"), 'ArrowLeft must participate in shared decision navigation');
  assert.ok(source.includes("e.key === 'ArrowRight'"), 'ArrowRight must participate in shared decision navigation');
  assert.ok(source.includes('decisionButtonRefs'), 'decision controls must be addressable as a focus group');
  assert.ok(source.includes('data-global-dialog-decision="true"'), 'decision buttons must expose a stable marker');
  assert.ok(source.includes('data-global-dialog-decision-index'), 'decision buttons must expose their navigation index');
  assert.ok(source.includes("const defaultDecisionIndex = type === 'action' ? 0 : 1"), 'confirm/prompt default must be Confirm and action default must be first action');
  assert.ok(source.includes('e.preventDefault()'), 'handled keys must not leak into the underlying mode');
  assert.ok(source.includes('Preserve native caret movement while typing in prompt inputs'), 'prompt input arrow keys must keep native caret behavior');
  assert.ok(source.includes('closeButtonRef'), 'close button must remain outside decision navigation');
  assert.equal((appSource.match(/<GlobalDialog\s*\/>/g) || []).length, 1, 'GlobalDialog must be mounted once at app scope for all modes');

  console.log(JSON.stringify({
    status: 'PASS',
    contract: {
      sharedScope: 'GlobalDialog / all modes',
      confirmPromptDefault: '確認',
      actionDefault: 'first action',
      horizontalNavigation: 'ArrowLeft/ArrowRight circular',
      activation: 'Enter',
      promptCaretPreserved: true,
    },
  }, null, 2));
}

async function check026TrelloLikeBoardShareUi() {
  const files = {
    boardMembersPanel: 'src/components/BoardMembersPanel.tsx',
    mainLayout: 'src/components/MainLayout.tsx',
    appMoreMenu: 'src/components/AppMoreMenu.tsx',
    settingsView: 'src/components/SettingsView.tsx',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-026-trello-like-board-share-ui.md',
    qa: 'ai-doc/qa/QA-DEV-026-trello-like-board-share-ui.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];

  const assert = (name, ok, details = undefined) => {
    results.push({ name, ok, details });
  };

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const panel = read(files.boardMembersPanel);
  const mainLayout = read(files.mainLayout);
  const appMoreMenu = read(files.appMoreMenu);
  const settings = read(files.settingsView);
  const pkg = read(files.packageJson);
  const spec = read(files.spec);
  const qa = read(files.qa);

  assert(
    'overflow menu exposes share button',
    appMoreMenu.includes('data-board-share-open') &&
      appMoreMenu.includes('data-app-more-share="true"') &&
      appMoreMenu.includes('onOpenShareDialog') &&
      mainLayout.includes('BoardShareDialog') &&
      mainLayout.includes('onOpenShareDialog={() => setShareDialogOpen(true)}') &&
      !mainLayout.includes('data-board-share-open'),
  );

  assert(
    'share dialog has Trello-like task surface',
    panel.includes('export const BoardShareDialog') &&
      panel.includes('data-board-share-dialog') &&
      panel.includes('分享看板') &&
      panel.includes('電子郵件地址或名稱') &&
      panel.includes('看板成員') &&
      panel.includes('邀請外部協作者（需 OrgMaster 管理員核准）') &&
      panel.includes('aria-label="邀請內容"'),
  );

  assert(
    'invite flow keeps existing invite token contract',
    panel.includes('generateBoardInviteToken') &&
      panel.includes('hashBoardInviteToken') &&
      panel.includes('buildBoardInviteUrl') &&
      panel.includes('boardInviteService.create') &&
      panel.includes('boardInviteService.revoke'),
  );

  assert(
    'settings keeps advanced permission matrix',
    settings.includes('BoardMembersPanel') &&
      panel.includes('data-board-permission-settings') &&
      panel.includes('角色權限矩陣') &&
      panel.includes('normalizeBoardRolePermissionMatrix'),
  );

  assert(
    'permission disabled reason is visible',
    panel.includes('你沒有管理看板成員的權限') &&
      panel.includes('disabled={!canManageBoardMembers') &&
      panel.includes('disabled={!canManage'),
  );

  assert(
    'member and pending invite regions have stable selectors',
    panel.includes('data-board-share-members') &&
      panel.includes('data-board-share-requests') &&
      panel.includes('data-board-share-submit'),
  );

  assert(
    'role labels use Maxima-friendly business terms without changing role keys',
    panel.includes("admin: '系統管理員'") &&
      panel.includes("project_manager: '專案負責人'") &&
      panel.includes("owner: '擁有者'") &&
      panel.includes("member: '成員'") &&
      panel.includes("viewer: '檢視者'"),
  );

  assert(
    'package exposes DEV-026 verifier',
    pkg.includes('"verify:dev-026-trello-like-board-share-ui"'),
  );

  assert(
    'PM docs define DEV-026 scope and QA',
    spec.includes('SPEC-026') &&
      spec.includes('Trello-like') &&
      spec.includes('不新增資料表') &&
      qa.includes('QA-DEV-026') &&
      qa.includes('Visible Error Sweep'),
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

async function check035WorkspaceDeletePersistenceFix() {
  const files = {
    migration: 'supabase/migrations/20260629113000_workspace_delete_rpc.sql',
    supabaseService: 'src/services/supabase/projedService.ts',
    databaseTypes: 'src/services/supabase/database.types.ts',
    boardStore: 'src/store/useBoardStore.ts',
    types: 'src/types/index.ts',
    contextMenu: 'src/components/GlobalContextMenu.tsx',
    packageJson: 'package.json',
    browserVerifier: 'scripts/verify-dev-035-workspace-delete-browser.pw.js',
    spec: 'ai-doc/specs/SPEC-035-workspace-delete-persistence-fix.md',
    qa: 'ai-doc/qa/QA-DEV-035-workspace-delete-persistence-fix.md',
    qc: 'ai-doc/qc/QC-DEV-035-workspace-delete-persistence-fix.md',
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
    'migration defines owner-only security definer RPC',
    source.migration.includes('create or replace function public.delete_workspace(target_tenant_id uuid)') &&
      source.migration.includes('security definer') &&
      source.migration.includes('set search_path = public') &&
      source.migration.includes("tm.role = 'owner'") &&
      source.migration.includes("tm.status = 'active'") &&
      source.migration.includes('tm.user_id = (select auth.uid())') &&
      source.migration.includes('delete from public.tenants') &&
      !/create\s+policy[\s\S]*tenants[\s\S]*for\s+delete/i.test(source.migration),
  );

  assert(
    'migration revokes public and anon execute and grants authenticated/service_role',
    source.migration.includes('revoke all on function public.delete_workspace(uuid) from public') &&
      source.migration.includes('revoke all on function public.delete_workspace(uuid) from anon') &&
      source.migration.includes('grant execute on function public.delete_workspace(uuid) to authenticated, service_role'),
  );

  assert(
    'supabase service deletes through RPC instead of direct tenants delete',
    source.supabaseService.includes("supabase.rpc('delete_workspace'") &&
      source.supabaseService.includes('target_tenant_id: tenantId') &&
      !/from\('tenants'\)\s*\.\s*delete\(\)/.test(source.supabaseService),
  );

  assert(
    'supabase database types expose delete_workspace',
    source.databaseTypes.includes('delete_workspace:') &&
      source.databaseTypes.includes('Args: { target_tenant_id: string }') &&
      source.databaseTypes.includes('Returns: void'),
  );

  assert(
    'board store removeWorkspace waits for backend before mutating state',
    source.types.includes('removeWorkspace: (wsId: string) => Promise<void>') &&
      source.boardStore.includes('removeWorkspace: async (wsId) =>') &&
      source.boardStore.includes('await workspaceService.delete(wsId);') &&
      source.boardStore.indexOf('await workspaceService.delete(wsId);') < source.boardStore.indexOf('workspaces: state.workspaces.filter') &&
      source.boardStore.includes('safeSetItem(WS_STORAGE_KEY, null)') &&
      source.boardStore.includes('safeSetItem(BOARD_STORAGE_KEY, null)') &&
      source.boardStore.includes("safeSetItem(VIEW_STORAGE_KEY, 'home')") &&
      source.boardStore.includes('safeSetItem(MODAL_STORAGE_KEY, null)') &&
      source.boardStore.includes("currentView: isActiveWorkspaceDeleted || isActiveBoardDeleted ? 'home'"),
  );

  assert(
    'context menu awaits delete and gives visible success/error feedback',
    source.contextMenu.includes('const [isDeletingWorkspace, setIsDeletingWorkspace] = useState(false)') &&
      source.contextMenu.includes('await removeWorkspace(workspaceId)') &&
      source.contextMenu.includes('toast.success(`已刪除工作區') &&
      source.contextMenu.includes('toast.error(error instanceof Error ? error.message') &&
      source.contextMenu.includes('disabled={isDeletingWorkspace || !canDeleteWorkspaceInWorkspace(contextMenuState.workspaceId)}') &&
      !source.contextMenu.includes('removeWorkspace(workspaceId);\n      showHome();'),
  );

  assert(
    'browser verifier covers cancel, reload persistence, active cleanup, and mobile smoke',
    source.browserVerifier.includes('workspace-delete-cancel-keeps-persistence') &&
    source.browserVerifier.includes('workspace-delete-reload-persistence') &&
      source.browserVerifier.includes('active-workspace-delete-cleanup') &&
      source.browserVerifier.includes('projed-local-test.workspaces') &&
      source.browserVerifier.includes('await page.reload({ waitUntil:') &&
      source.browserVerifier.includes('projed-last-board') &&
      source.browserVerifier.includes('dev-035-mobile-after-active-delete.png'),
  );

  assert(
    'package exposes DEV-035 gates',
    source.packageJson.includes('"verify:dev-035-workspace-delete-persistence-fix"') &&
      source.packageJson.includes('"verify:dev-035-workspace-delete-browser"'),
  );

  assert(
    'PM docs register SPEC and QA for DEV-035',
    source.spec.includes('SPEC-035') &&
      source.qa.includes('QA-DEV-035') &&
      source.qc.includes('QC-DEV-035') &&
      source.devTask.includes('✓ DEV-035 [交付點] [完成]') &&
      source.devTask.includes('SPEC-035') &&
      source.devTask.includes('QA/QC-DEV-035') &&
      source.documentationMap.includes('SPEC-035-workspace-delete-persistence-fix.md') &&
      source.documentationMap.includes('QA-DEV-035-workspace-delete-persistence-fix.md') &&
      source.documentationMap.includes('QC-DEV-035-workspace-delete-persistence-fix.md'),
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

async function check036TrelloLikeWorkspaceGovernance() {
  const files = {
    sidebar: 'src/components/Sidebar.tsx',
    globalContextMenu: 'src/components/GlobalContextMenu.tsx',
    homeView: 'src/components/HomeView.tsx',
    app: 'src/App.tsx',
    boardStore: 'src/store/useBoardStore.ts',
    localTestEnvironment: 'src/utils/localTestEnvironment.ts',
    types: 'src/types/index.ts',
    dataBackend: 'src/services/dataBackend.ts',
    supabaseService: 'src/services/supabase/projedService.ts',
    packageJson: 'package.json',
    browserVerifier: 'scripts/verify-dev-036-trello-like-workspace-governance-browser.pw.js',
    spec: 'ai-doc/specs/SPEC-036-trello-like-workspace-governance.md',
    adr: 'ai-doc/decisions/ADR-036-trello-like-workspace-governance.md',
    qa: 'ai-doc/qa/QA-DEV-036-trello-like-workspace-governance.md',
    qc: 'ai-doc/qc/QC-DEV-036-trello-like-workspace-governance.md',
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
    'addWorkspace has awaitable backend-success-first contract',
    source.types.includes('addWorkspace: (title?: string) => Promise<Workspace>') &&
      source.boardStore.includes('addWorkspace: async (title) =>') &&
      source.boardStore.includes('const createdWorkspace = await workspaceService.create(userId, workspaceTitle);') &&
      source.boardStore.includes("throw new Error('建立工作區失敗：後端未回傳工作區識別碼。')") &&
      source.boardStore.indexOf('const createdWorkspace = await workspaceService.create') < source.boardStore.indexOf('safeSetItem(WS_STORAGE_KEY, createdWorkspace.id)') &&
      source.boardStore.indexOf('const createdWorkspace = await workspaceService.create') < source.boardStore.indexOf('set((state) =>') &&
      !source.boardStore.includes("const tempId = 'ws_' + Date.now()"),
  );

  assert(
    'workspace create clears active board and keeps user on home after success',
    source.boardStore.includes('safeSetItem(BOARD_STORAGE_KEY, null)') &&
      source.boardStore.includes("safeSetItem(VIEW_STORAGE_KEY, 'home')") &&
      source.boardStore.includes('activeBoardId: null') &&
      source.boardStore.includes("currentView: 'home'") &&
      source.boardStore.includes('return createdWorkspace;'),
  );

  assert(
    'local-test seed preserves workspace overview with no active board',
    source.localTestEnvironment.includes("'home',") &&
      source.localTestEnvironment.includes('const shouldKeepWorkspaceOverview = nextView === \'home\' && Boolean(storedWorkspace) && !storedActiveBoardId;') &&
      source.localTestEnvironment.includes('const nextActiveBoardId = shouldKeepWorkspaceOverview') &&
      source.localTestEnvironment.includes("writeNavigation('projet-last-board', null)"),
  );

  assert(
    'sidebar removes persistent create workspace button and exposes context-menu create flow',
    !source.sidebar.includes('data-sidebar-create-workspace-button="true"') &&
      source.sidebar.includes('data-sidebar-workspace-list="true"') &&
      source.sidebar.includes("kind: 'sidebar'") &&
      source.globalContextMenu.includes('data-context-menu-create-workspace="true"') &&
      source.globalContextMenu.includes('<span>新增工作區</span>') &&
      source.globalContextMenu.includes('requestCreateWorkspace()') &&
      source.boardStore.includes('pendingWorkspaceCreateRequestId') &&
      source.sidebar.includes('data-workspace-create-dialog="true"') &&
      source.sidebar.includes('工作區名稱') &&
      source.sidebar.includes('disabled={isCreatingWorkspace || !newWorkspaceTitle.trim()}') &&
      source.sidebar.includes('await addWorkspace(title)') &&
      source.sidebar.includes('toast.success(`已建立工作區') &&
      source.sidebar.includes('toast.error(message)'),
  );

  assert(
    'home view uses workspace board choices and keeps the empty-state CTA',
    source.homeView.includes('目前沒有可用的看板') &&
      source.homeView.includes('const choices = boardChoices(workspaces)') &&
      source.homeView.includes('<AddBoardButton primary />') &&
      source.homeView.includes('choices.map') &&
      source.homeView.includes('switchBoard(workspace.id, board.id)') &&
      !source.homeView.includes('workspaces.flatMap') &&
      !source.homeView.includes('<h2 className="text-2xl font-bold text-slate-800">我的工作區</h2>'),
  );

  assert(
    'pending board ids cannot become active before backend create succeeds',
    source.boardStore.includes("board && !board.id.startsWith('b_')") &&
      source.boardStore.includes("safeSetItem(BOARD_STORAGE_KEY, createdBoard.id)") &&
      !source.boardStore.includes("safeSetItem(BOARD_STORAGE_KEY, tempId)"),
  );

  assert(
    'first-run default workspace create is awaited with visible error path',
    source.app.includes("addWorkspace('我的工作區').catch") &&
      source.app.includes("toast.error(error instanceof Error ? error.message : '建立預設工作區失敗，請稍後再試。')"),
  );

  assert(
    'existing Supabase and data backend create path remains schema-neutral',
    source.dataBackend.includes('supabaseWorkspaceService.create(title)') &&
      source.supabaseService.includes("supabase.rpc('create_tenant_with_owner'") &&
      source.spec.includes('不新增 Workspace billing、seat、quota 或付費邏輯') &&
      source.qa.includes('若 Phase 1 僅改 UI / local-test，不必新增 migration'),
  );

  assert(
    'DEV-036 PM docs capture fixed decisions, scope, QA, and stop conditions',
      source.spec.includes('Workspace create 採 backend-success-first，不採 optimistic UI') &&
      source.spec.includes('First-run 預設 Workspace 名稱固定為 `我的工作區`') &&
      source.adr.includes('Workspace create 採 backend-success-first') &&
      source.qa.includes('Workspace Create Failure Modes') &&
      source.qa.includes('QA-036-F01') &&
      source.qa.includes('Workspace 清單不新增任何 local-only 項目') &&
      source.qc.includes('Local Automated QC Passed / DB unchanged') &&
      source.qc.includes('DEV-036 static') &&
      source.spec.includes('## RD 驗收標準') &&
      source.devTask.includes('✓ DEV-036 [交付點] [完成]') &&
      source.devTask.includes('ADR-036') &&
      source.devTask.includes('QA/QC-DEV-036') &&
      source.documentationMap.includes('Local Automated QC Passed / DB unchanged'),
  );

  assert(
    'browser verifier and package scripts are registered',
    source.browserVerifier.includes('workspace-create-reload-persistence') &&
      source.browserVerifier.includes('second-workspace-create') &&
      source.browserVerifier.includes('mobile-viewport-smoke') &&
      source.packageJson.includes('"verify:dev-036-trello-like-workspace-governance"') &&
      source.packageJson.includes('"verify:dev-036-trello-like-workspace-governance-browser"'),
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

async function check038SettingsScopeConsistency() {
  const files = {
    settingsView: 'src/components/SettingsView.tsx',
    backupSettings: 'src/components/BackupSettings.tsx',
    recycleBinView: 'src/components/RecycleBinView.tsx',
    boardMembersPanel: 'src/components/BoardMembersPanel.tsx',
    appInstallAssistant: 'src/components/AppInstallAssistant.tsx',
    packageJson: 'package.json',
    browserVerifier: 'scripts/verify-dev-038-settings-scope-consistency-browser.pw.js',
    spec: 'ai-doc/specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md',
    qa: 'ai-doc/qa/QA-DEV-038-settings-scope-consistency-and-risk-guardrails.md',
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
    'Settings header uses neutral settings-center framing',
    source.settingsView.includes('<h2 className="text-2xl font-bold text-slate-900">設定中心</h2>') &&
      source.settingsView.includes('看板、資料、外部連結與裝置設定') &&
      source.settingsView.includes('flex min-w-0 items-center gap-3') &&
      !source.settingsView.includes('系統設定與管理') &&
      !source.settingsView.includes('目前看板：{activeMeta}'),
  );

  assert(
    'Settings tabs keep distinct labels in a compact description-free toolbar',
    source.settingsView.includes("label: '備份、還原與資料移轉'") &&
      source.settingsView.includes("label: '看板權限'") &&
      source.settingsView.includes("label: '行事曆訂閱'") &&
      source.settingsView.includes("label: '安裝APP'") &&
      source.settingsView.includes("label: '個人資料'") &&
      source.settingsView.includes('grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6') &&
      source.settingsView.includes('flex min-h-14 min-w-0 flex-col items-center') &&
      !source.settingsView.includes('section.description') &&
      !source.settingsView.includes('建立可供外部行事曆讀取的任務訂閱連結。'),
  );

  assert(
    'Backup settings uses one board-scoped round-trip package for export and import',
    source.settingsView.includes("import BackupSettings from './BackupSettings'") &&
      source.backupSettings.includes('data-backup-export-panel="true"') &&
      source.backupSettings.includes('建立看板備份') &&
      source.backupSettings.includes('data-backup-import-panel="true"') &&
      source.backupSettings.includes('匯入或還原') &&
      source.backupSettings.includes('每份檔案只對應一張看板') &&
      source.backupSettings.includes('data-backup-source-board-select="true"') &&
      !source.backupSettings.includes('匯出全域快照'),
  );

  assert(
    'Import is inspect-first and plans impact before transactional execution',
    source.backupSettings.includes('backupApplicationService.inspectFile(file)') &&
      source.backupSettings.includes('backupApplicationService.planImport') &&
      source.backupSettings.includes('data-backup-inspection-ready="true"') &&
      source.backupSettings.includes('data-backup-plan-ready="true"') &&
      source.backupSettings.includes('preparePreReplacementPackage') &&
      source.backupSettings.includes('data-backup-replace-confirmation="true"') &&
      !source.backupSettings.includes('.importData('),
  );

  assert(
    'Recycle bin is explicitly scoped to current board and confirm includes count',
    source.recycleBinView.includes('data-recycle-bin-view="current-board"') &&
      source.recycleBinView.includes('目前看板回收桶') &&
      source.recycleBinView.includes('目標：{targetLabel}') &&
      source.recycleBinView.includes('目前看板沒有封存任務。') &&
      source.recycleBinView.includes('collectPermanentDeleteScope') &&
      source.recycleBinView.includes('將永久刪除 ${deleteCount} 筆封存任務'),
  );

  assert(
    'Board permissions panel uses current-board scope summary',
    source.boardMembersPanel.includes('看板權限') &&
      source.boardMembersPanel.includes('設定範圍：目前看板') &&
      source.boardMembersPanel.includes("目標：{activeWorkspace?.title || '未選擇工作區'} / {activeBoard?.title || '未選擇看板'}") &&
      !source.boardMembersPanel.includes('看板權限設定'),
  );

  assert(
    'Calendar and App installation keep their external-link and device/account scopes',
    source.settingsView.includes('data-calendar-settings-scope="external-link"') &&
      source.settingsView.includes('設定範圍') &&
      source.settingsView.includes('外部連結') &&
      source.appInstallAssistant.includes('data-pwa-install-scope="device-account"') &&
      source.appInstallAssistant.includes('data-app-install-choice={app.id}') &&
      !source.appInstallAssistant.includes('設定範圍：目前看板'),
  );

  assert(
    'Package scripts expose DEV-038 static and browser gates',
    source.packageJson.includes('"verify:dev-038-settings-scope-consistency"') &&
      source.packageJson.includes('"verify:dev-038-settings-scope-consistency-browser"'),
  );

  assert(
    'DEV-038 governance docs are present',
    source.spec.includes('設定中心作用範圍一致性與高風險防呆') &&
      source.qa.includes('QA-DEV-038') &&
      source.devTask.includes('DEV-038') &&
      source.devTask.includes('設定中心範圍一致性與防呆') &&
      source.documentationMap.includes('DEV-038: 設定中心作用範圍一致性與高風險防呆'),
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
    source.taskWorkbench.match(/data-task-command-center-title="true"[\s\S]*?所有任務[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? '';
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
      source.mainLayout.includes('flex shrink-0 items-center gap-1 rounded-lg') &&
      source.mainLayout.includes('sm:flex'),
  );

  assert(
    'workspace sidebar is visually quieter than the task command center',
    source.sidebar.includes('data-layout-region="workspace-sidebar"') &&
      source.sidebar.includes('rounded-xl border border-slate-200 bg-white') &&
      source.sidebar.includes('data-sidebar-workspace-list="true"') &&
      source.sidebar.includes('workspace-picker flex') &&
      source.sidebar.includes('hover:text-primary'),
  );

  assert(
    'task workbench is promoted as the task command center',
    source.taskWorkbench.includes('data-layout-region="task-command-center"') &&
      source.taskWorkbench.includes('data-task-workbench-panel="true"') &&
      source.taskWorkbench.includes('shadow-[0_1px_0_rgba(15,23,42,0.08)]') &&
      source.taskWorkbench.includes('data-task-command-center-title="true"') &&
      source.taskWorkbench.includes('font-black text-slate-700'),
  );

  assert(
    'task command center title does not use a filter-like icon',
    taskCommandCenterTitleBlock.includes('所有任務') &&
      !taskCommandCenterTitleBlock.includes('<SlidersHorizontal') &&
      source.taskWorkbench.includes('<SlidersHorizontal size={13} />'),
  );

  assert(
    'task command center controls use neutral slate surfaces and the shared brand-blue active state',
    source.taskWorkbench.includes('data-task-workbench-filter-control-area="true"') &&
      source.taskWorkbench.includes('border border-slate-300 bg-gradient-to-r from-white via-slate-50 to-slate-100') &&
      source.taskWorkbench.includes('border-slate-300 bg-primary-50/70') &&
      source.taskWorkbench.includes('hover:bg-slate-200 hover:text-slate-700') &&
      source.statusFilterBar.includes('border-primary-300 bg-primary-50'),
  );

  assert(
    'unplaced and placed task bodies share one neutral slate tone while headers use a separate title tone',
    source.taskWorkbench.includes("isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
      source.taskWorkbench.includes("isPlacedBoardLaneOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/30' : ''") &&
      source.taskWorkbench.includes('border-slate-600 bg-slate-700') &&
      !source.taskWorkbench.includes('bg-[#fbfcfc]/85') &&
      !source.taskWorkbench.includes('bg-[#e8eef2]/95'),
  );

  assert(
    'topbar task filter trigger is an accessible icon with a bounded active count',
    topbarFilterTriggerBlock.includes('<SlidersHorizontal size={15} />') &&
      topbarFilterTriggerBlock.includes("activeFilterCount > 99 ? '99+' : activeFilterCount") &&
      topbarFilterTriggerBlock.includes('aria-label={') &&
      !topbarFilterTriggerBlock.includes('<ChevronDown') &&
      !topbarFilterTriggerBlock.includes('rounded-full bg-amber-400'),
  );

  assert(
    'task command center filter trigger is an accessible icon with a bounded active count',
    taskWorkbenchFilterTriggerBlock.includes('<SlidersHorizontal size={13} />') &&
      taskWorkbenchFilterTriggerBlock.includes("selectedBoardActiveFilterCount > 99 ? '99+' : selectedBoardActiveFilterCount") &&
      taskWorkbenchFilterTriggerBlock.includes('aria-label={') &&
      !taskWorkbenchFilterTriggerBlock.includes('<ChevronDown') &&
      !taskWorkbenchFilterTriggerBlock.includes('rounded-full bg-amber-400'),
  );

  assert(
    'mode switch trigger uses the visible 視角 label with a dropdown chevron',
    source.modeSwitcher.includes('data-mode-switcher-label="view"') &&
      source.modeSwitcher.includes('視角') &&
      source.modeSwitcher.includes('<ChevronDown size={14} />') &&
      !source.modeSwitcher.includes('ChevronUp'),
  );

  assert(
    'board canvas is tagged and kept neutral behind the task hub',
    source.boardView.includes('data-layout-region="board-shell"') &&
      source.boardView.includes('data-layout-region="board-workspace"') &&
      source.boardView.includes('data-layout-region="board-canvas"') &&
      source.boardView.includes('overflow-hidden bg-slate-100') &&
      source.boardView.includes('taskViewFrameClassName'),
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
       statusFilterBar.includes('border-primary-300') &&
       statusFilterBar.includes('bg-primary-50') &&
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
