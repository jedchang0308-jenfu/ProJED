import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["026-trello-like-board-share-ui", check026TrelloLikeBoardShareUi],
  ["035-workspace-delete-persistence-fix", check035WorkspaceDeletePersistenceFix],
  ["036-trello-like-workspace-governance", check036TrelloLikeWorkspaceGovernance],
  ["038-settings-scope-consistency", check038SettingsScopeConsistency],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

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
      panel.includes('加入要求'),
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
      source.localTestEnvironment.includes("localStorage.removeItem('projed-last-board')"),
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
    'home view groups boards by workspace and keeps empty workspace board CTA',
    source.homeView.includes('工作區總覽') &&
      source.homeView.includes('data-home-workspace-section="true"') &&
      source.homeView.includes('data-empty-workspace-create-board="true"') &&
      source.homeView.includes('workspace.boards.map') &&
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
