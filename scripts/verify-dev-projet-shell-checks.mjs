import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["034-pwa-install-guidance", check034PwaInstallGuidance],
  ["043-system-page-exit", check043SystemPageExit],
  ["072-global-dialog-keyboard-navigation", check072GlobalDialogKeyboardNavigation],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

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
