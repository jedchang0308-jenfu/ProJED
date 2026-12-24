import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["037-calendar-subscription-source-scope", check037CalendarSubscriptionSourceScope],
  ["045-calendar-subscription-builder-preview", check045CalendarSubscriptionBuilderPreview],
  ["045-calendar-subscription-v2-feed", check045CalendarSubscriptionV2Feed],
  ["045-calendar-subscription-v3-feed", check045CalendarSubscriptionV3Feed],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check037CalendarSubscriptionSourceScope() {
  const files = {
    databaseTypes: 'src/services/supabase/database.types.ts',
    service: 'src/services/supabase/calendarSubscriptionService.ts',
    view: 'src/components/CalendarSubscriptionsView.tsx',
    edgeFunction: 'supabase/functions/calendar-feed/index.ts',
    migration: 'supabase/migrations/20260706091804_calendar_subscription_source_scope.sql',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-037-calendar-subscription-source-scope-clarity.md',
    qa: 'ai-doc/qa/QA-DEV-037-calendar-subscription-source-scope-clarity.md',
    devTask: 'ai-doc/dev_task.md',
    documentationMap: 'ai-doc/documentation_map.md',
    backlog: 'ai-doc/backlog.md',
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
    'CalendarSubscriptionFilters supports scope_type and project_ids',
    source.databaseTypes.includes("export type CalendarSubscriptionScopeType = 'board' | 'workspace' | 'custom';") &&
      source.databaseTypes.includes('project_ids?: string[];') &&
      source.databaseTypes.includes('scope_type?: CalendarSubscriptionScopeType;'),
  );

  assert(
    'Service normalizer resolves workspaces and boards without dropping source scope',
    source.service.includes('normalizeScopeType') &&
      source.service.includes('resolveBoardRef') &&
      source.service.includes('listBoardRefs') &&
      source.service.includes("scope_type: 'board'") &&
      source.service.includes("scope_type: 'workspace'") &&
      source.service.includes("scope_type: 'custom'") &&
      source.service.includes('project_ids: [project.id]') &&
      source.service.includes('project_ids: resolvedProjectIds'),
  );

  assert(
    'Calendar UI exposes v3 per-board source controls and summaries',
    source.view.includes('<CalendarSubscriptionBuilderPreview') &&
      source.view.includes('boardOptions') &&
      source.view.includes('builderPayload?.project_ids') &&
      !source.view.includes('data-calendar-subscription-scope-form="true"') &&
      source.view.includes('來源：') &&
      source.view.includes('條件：') &&
      source.view.includes('describeSourceFilter') &&
      source.view.includes('describeConditionFilters') &&
      source.view.includes('逐看板設定'),
  );

  assert(
    'Calendar UI keeps v1 active-board defaults and materializes the v3 Builder payload',
    source.view.includes('emptyFilters(activeWorkspace?.id, activeBoard?.id)') &&
      source.view.includes("scope_type: 'board'") &&
      source.view.includes('project_ids: [boardId]') &&
      source.view.includes('initialFilters={filters}') &&
      source.view.includes('onPayloadChange={setBuilderPayload}'),
  );

  assert(
    'Edge Function recomputes project scope and filters wbs_items by project_id',
    source.edgeFunction.includes('getAllowedTenantAndProjectScope') &&
      source.edgeFunction.includes('project_members') &&
      source.edgeFunction.includes('scopeType === "board"') &&
      source.edgeFunction.includes('scopeType === "custom"') &&
      source.edgeFunction.includes('.in("tenant_id", allowedScope.tenantIds)') &&
      source.edgeFunction.includes('.in("project_id", allowedScope.projectIds)') &&
      !source.edgeFunction.includes('const allowedTenantIds = await getAllowedTenantIds'),
  );

  assert(
    'Database validation checks scope_type, project_ids, project workspace, and project permission',
    source.migration.includes('calendar_subscription_filter_allowed(filters jsonb)') &&
      source.migration.includes("scope_type not in ('board', 'workspace', 'custom')") &&
      source.migration.includes("filters ? 'project_ids'") &&
      source.migration.includes('cardinality(project_ids) <> 1') &&
      source.migration.includes('p.tenant_id <> all(workspace_ids)') &&
      source.migration.includes('private.current_user_can_read_project') &&
      source.migration.includes('private.current_user_can_manage_project') &&
      source.migration.includes('grant execute on function public.calendar_subscription_filter_allowed(jsonb) to authenticated;'),
  );

  assert(
    'Token regeneration remains source-scope neutral',
    source.service.includes('regenerateToken: async (subscriptionId: string): Promise<string>') &&
      source.service.includes("supabase.rpc('rotate_calendar_subscription_token'") &&
      source.service.includes('target_token_hash: tokenHash') &&
      !source.service.includes('regenerateToken: async (subscriptionId: string, input'),
  );

  assert(
    'Package scripts expose DEV-037 static and browser gates',
    source.packageJson.includes('"verify:dev-037-calendar-subscription-source-scope"') &&
      source.packageJson.includes('"verify:dev-037-calendar-subscription-source-scope-browser"'),
  );

  assert(
    'DEV-037 governance docs remain discoverable',
    source.spec.includes('Board scope 的 `.ics` feed 不包含其他看板任務') &&
      source.qa.includes('QA-037-F01') &&
      /DEV-037[^\r\n]*行事曆訂閱來源範圍/u.test(source.devTask) &&
      /DEV-037[^\r\n]*行事曆訂閱來源範圍/u.test(source.documentationMap) &&
      /DEV-037[^\r\n]*行事曆訂閱來源範圍/u.test(source.backlog),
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

async function check045CalendarSubscriptionBuilderPreview() {
  const files = {
    databaseTypes: 'src/services/supabase/database.types.ts',
    calendarView: 'src/components/CalendarSubscriptionsView.tsx',
    builder: 'src/components/CalendarSubscriptionBuilderPreview.tsx',
    sharedControls: 'src/components/ui/TaskConditionFilterControls.tsx',
    workbench: 'src/components/TaskWorkbenchPanel.tsx',
    conversion: 'src/features/calendarSubscriptions/filters.ts',
    packageJson: 'package.json',
    spec: 'ai-doc/specs/SPEC-045-calendar-subscription-filter-builder-preview.md',
    qa: 'ai-doc/qa/QA-DEV-045-calendar-subscription-filter-builder-preview.md',
    qc: 'ai-doc/qc/QC-DEV-045-calendar-subscription-builder-preview.md',
    adr: 'ai-doc/decisions/ADR-038-calendar-subscription-per-board-filter-snapshot.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const source = Object.fromEntries(
    Object.entries(files)
      .filter(([, file]) => existsSync(resolve(file)))
      .map(([label, file]) => [label, read(file)]),
  );

  assert(
    'versioned contract is explicit and keeps v1/v2 read compatibility',
    source.databaseTypes.includes("CalendarSubscriptionV3ScopeType = 'per_board_filter_snapshot'") &&
      source.databaseTypes.includes('CalendarSubscriptionBoardFilterSnapshot') &&
      (source.databaseTypes.includes('version?: 1 | 2 | 3;') || source.databaseTypes.includes('version?: 1 | 2 | 3 | 4;')) &&
      source.databaseTypes.includes('board_filters?: Record<string, CalendarSubscriptionBoardFilterSnapshot'),
  );

  assert(
    'Workbench and calendar builder use one shared condition-control component',
    source.workbench.includes('<TaskConditionFilterControls') &&
      source.builder.includes('<TaskConditionFilterControls') &&
      source.sharedControls.includes('data-task-condition-filter-controls="true"'),
  );

  assert(
    'Calendar view has one versioned builder truth and no legacy global scope form',
    source.calendarView.includes('onValidationChange={setBuilderValidation}') &&
      source.calendarView.includes('manageableWorkspaceIds={manageableWorkspaceIds}') &&
    source.calendarView.includes('data-calendar-subscription-submit="true"') &&
      source.calendarView.includes('grid-cols-[minmax(0,1fr)_auto]') &&
      source.calendarView.includes('建立訂閱並複製連結') &&
      source.calendarView.includes('請到已連接 Supabase 的環境建立訂閱') &&
      !source.calendarView.includes('data-calendar-subscription-scope-form="true"') &&
      !source.calendarView.includes('selectedAssigneeIds={selectedAssigneeIdsForPreview}'),
  );

  assert(
    'Calendar management and builder tasks use separate focused views',
    source.calendarView.includes("useState<'list' | 'builder'>('list')") &&
      source.calendarView.includes('data-calendar-subscription-view-mode="list"') &&
      source.calendarView.includes('data-calendar-subscription-view-mode="builder"') &&
      source.calendarView.includes('data-calendar-subscription-create-new="true"') &&
      source.calendarView.includes("switchView('list')") &&
      source.calendarView.includes('回到我的訂閱'),
  );

  assert(
    'Builder emits complete per-board snapshots and blocks incomplete preview saves',
    (source.builder.includes('version: 3') || source.builder.includes('version: 4')) &&
      (source.builder.includes("v3_scope_type: 'per_board_filter_snapshot'") || source.builder.includes("v4_scope_type: 'per_board_filter_snapshot'")) &&
      source.builder.includes('board_filters: Object.fromEntries') &&
      source.builder.includes('failedBoardIds') &&
      source.builder.includes('missingDateTypeBoardIds') &&
      source.builder.includes('data-calendar-subscription-board-date-types="true"') &&
      source.builder.includes('date_types: copiedSnapshot.date_types') &&
      source.builder.includes('data-calendar-subscription-event-summary="true"') &&
      source.builder.includes('data-calendar-subscription-preview-event="true"') &&
      source.builder.includes('data-calendar-subscription-preview-group={mode}') &&
      source.builder.includes('missingPreviewEvents') &&
      source.builder.includes('previewEvents: events') &&
      !source.builder.includes('max-h-72 space-y-3 overflow-y-auto') &&
      source.builder.includes('includedBoardCount') &&
      source.builder.includes('data-calendar-subscription-save-block-reason') === false &&
      source.calendarView.includes('data-calendar-subscription-save-block-reason="true"'),
  );

  assert(
    'Per-board edit, reset, exclude, and explicit one-time copy controls exist',
    source.builder.includes('data-calendar-subscription-board-select') &&
      source.builder.includes('data-calendar-subscription-board-included') &&
      source.builder.includes('data-calendar-subscription-copy-panel') &&
      source.builder.includes('data-calendar-subscription-copy-apply') &&
      source.builder.includes('cloneCalendarBoardFilterSnapshot') &&
      source.builder.includes('setCopyTargetIds'),
  );

  assert(
    'New, v1, v2, v3 and v4 records materialize to independent board snapshots',
    source.conversion.includes('materializeCalendarBoardFilters') &&
      source.conversion.includes('filters.version === 3') &&
      source.conversion.includes("const isV2 = filters.version === 2") &&
      source.conversion.includes("const scopeType = filters.scope_type ?? 'workspace'") &&
      source.conversion.includes('included: snapshot.included') &&
      source.conversion.includes('date_types: normalizeDateTypes(snapshot.date_types ?? filters.date_types)') &&
      source.conversion.includes('createCalendarSafeDefaultTaskFilters'),
  );

  assert(
    'Architecture and QA documents name the immutable per-board model',
    source.adr.includes('逐看板') &&
    (source.spec.includes('version: 3') || source.spec.includes('version: 4')) &&
      source.qa.includes('QA-045') &&
      source.qc.includes('DEV-045') &&
      source.packageJson.includes('verify:dev-045-calendar-subscription-builder-preview'),
  );

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}

async function check045CalendarSubscriptionV2Feed() {
  const files = {
    packageJson: 'package.json',
    calendarView: 'src/components/CalendarSubscriptionsView.tsx',
    conversion: 'src/features/calendarSubscriptions/filters.ts',
    service: 'src/services/supabase/calendarSubscriptionService.ts',
    databaseTypes: 'src/services/supabase/database.types.ts',
    edgeFunction: 'supabase/functions/calendar-feed/index.ts',
    migration: 'supabase/migrations/20260706162052_calendar_subscription_v2_filters.sql',
    spec: 'ai-doc/specs/SPEC-045-calendar-subscription-filter-builder-preview.md',
    qa: 'ai-doc/qa/QA-DEV-045-calendar-subscription-filter-builder-preview.md',
    qc: 'ai-doc/qc/QC-DEV-045-calendar-subscription-builder-preview.md',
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
    'Frontend submit persists the canonical v3 Builder payload without restoring the legacy scope form',
    source.calendarView.includes('buildSubmissionFilters') &&
      source.calendarView.includes('builderPayload ?? filters') &&
      source.calendarView.includes('filters: submissionFilters') &&
      source.calendarView.includes('<CalendarSubscriptionBuilderPreview') &&
      source.calendarView.includes('initialFilters={filters}') &&
      !source.calendarView.includes('data-calendar-subscription-scope-form="true"'),
  );

  assert(
    'Client service retains defensive v2 normalization for existing rows',
    source.service.includes('normalizeV2Filters') &&
      source.service.includes("v2_scope_type: 'all_accessible_boards_snapshot'") &&
      source.service.includes("version: 2") &&
      source.service.includes("scope_type: 'custom'") &&
      source.service.includes('normalizePersistedTaskFiltersV5(filters.global_filter)') &&
      source.service.includes('normalizeBoardOverrides') &&
      source.service.includes('看板條件不屬於此訂閱範圍'),
  );

  assert(
    'Existing v2 rows materialize global and override filters into independent board snapshots',
    source.conversion.includes("filters.version === 2 || filters.v2_scope_type === 'all_accessible_boards_snapshot'") &&
      source.conversion.includes('findRecordByAlias(filters.board_overrides, aliases)') &&
      source.conversion.includes('override?.enabled !== false') &&
      source.conversion.includes('normalizePersistedTaskFiltersV5(filters.global_filter)') &&
      source.conversion.includes('date_types: [...legacyDateTypes]'),
  );

  assert(
    'Database type contract exposes v2 filter fields',
    source.databaseTypes.includes('CalendarSubscriptionV2ScopeType') &&
      source.databaseTypes.includes('CalendarSubscriptionBoardFilterOverride') &&
      source.databaseTypes.includes('global_filter?: LegacyTaskFilterStateV4;') &&
      source.databaseTypes.includes('board_overrides?: Record<string, CalendarSubscriptionBoardFilterOverride>;'),
  );

  assert(
    'Migration validates v2 payload shape and readable project snapshot',
    source.migration.includes('calendar_subscription_task_filter_allowed') &&
      source.migration.includes('all_accessible_boards_snapshot') &&
      source.migration.includes("version_value not in ('1', '2')") &&
      source.migration.includes('calendar_subscription_task_filter_allowed(filters ->') &&
      source.migration.includes("jsonb_each(filters -> 'board_overrides')") &&
      source.migration.includes('board_override.key::uuid <> all(project_ids)') &&
      source.migration.includes('private.current_user_can_read_project') &&
      source.migration.includes('revoke execute on function public.calendar_subscription_task_filter_allowed(jsonb) from public, anon') &&
      source.migration.includes('revoke execute on function public.calendar_subscription_filter_allowed(jsonb) from public, anon') &&
      source.migration.includes('grant execute on function public.calendar_subscription_task_filter_allowed(jsonb) to authenticated') &&
      source.migration.includes('grant execute on function public.calendar_subscription_filter_allowed(jsonb) to authenticated'),
  );

  assert(
    'Edge feed applies v2 compatibility filters after permission-scoped task query',
    source.edgeFunction.includes('type TaskFilterState') &&
      source.edgeFunction.includes('normalizeTaskFilterState') &&
      source.edgeFunction.includes('normalizeBoardOverrides') &&
      source.edgeFunction.includes('getEffectiveTaskFilter') &&
      source.edgeFunction.includes('matchesSubscriptionTaskFilters') &&
      source.edgeFunction.includes('attachTaskTags') &&
      source.edgeFunction.includes('.from("wbs_item_tags")') &&
      source.edgeFunction.includes('matchesSubscriptionTaskFilters(item, normalizedFilters)') &&
      source.edgeFunction.includes('getAllowedTenantAndProjectScope'),
  );

  assert(
    'Edge matcher covers status, due date, assignee, tag, keyword, and per-board exclusion',
    source.edgeFunction.includes('DEFAULT_STATUS_FILTERS') &&
      source.edgeFunction.includes('matchesDueDateFilter') &&
      source.edgeFunction.includes('matchesAssigneeFilter') &&
      source.edgeFunction.includes('matchesTagFilter') &&
      source.edgeFunction.includes('matchesKeywordFilter') &&
      source.edgeFunction.includes('override?.enabled === false') &&
      source.edgeFunction.includes('Asia/Taipei'),
  );

  assert(
    'Edge assignee filtering includes primary and collaborator assignments in coarse and exact matching',
    source.edgeFunction.includes('assignee_ids,assignee_id,collaborator_ids') &&
      source.edgeFunction.includes('getTaskAssignmentIds') === false &&
      source.edgeFunction.includes('...primaryIds') &&
      source.edgeFunction.includes('...(item.collaborator_ids ?? [])') &&
      source.edgeFunction.includes('buildAssigneeQueryClauses') &&
      source.edgeFunction.includes('assignee_ids.ov.') &&
      source.edgeFunction.includes('collaborator_ids.ov.') &&
      source.edgeFunction.includes('assignee_id.is.null'),
  );

  assert(
    'Package script and governance docs classify v2 as historical compatibility evidence',
    source.packageJson.includes('"verify:dev-045-calendar-subscription-v2-feed"') &&
      source.spec.includes('### v2 historical local contract') &&
      source.qa.includes('v1/v2 materialization') &&
      source.qc.includes('Historical v2 Evidence Preserved') &&
      source.devTask.includes('DEV-045') &&
      source.devTask.includes('v1相容') &&
      source.documentationMap.includes('Historical v2 Evidence Preserved'),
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

async function check045CalendarSubscriptionV3Feed() {
  const files = {
    packageJson: 'package.json',
    calendarView: 'src/components/CalendarSubscriptionsView.tsx',
    service: 'src/services/supabase/calendarSubscriptionService.ts',
    databaseTypes: 'src/services/supabase/database.types.ts',
    edgeFunction: 'supabase/functions/calendar-feed/index.ts',
    ics: 'supabase/functions/calendar-feed/ics.mjs',
    builder: 'src/components/CalendarSubscriptionBuilderPreview.tsx',
    taskTypes: 'src/types/index.ts',
    projedService: 'src/services/supabase/projedService.ts',
    migration: 'supabase/migrations/20260711171058_calendar_subscription_v3_per_board_filters.sql',
    policyRebindMigration: 'supabase/migrations/20260713033000_calendar_subscription_v3_rls_policy_rebind.sql',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details) => results.push({ name, ok, details });
  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }
  const source = Object.fromEntries(
    Object.entries(files)
      .filter(([, file]) => existsSync(resolve(file)))
      .map(([label, file]) => [label, read(file)]),
  );

  assert(
    'Frontend persists the v3 builder payload as the only save contract',
    source.calendarView.includes('builderPayload ?? filters') &&
      source.calendarView.includes('onValidationChange={setBuilderValidation}') &&
      !source.calendarView.includes("scope_type: 'custom',\n      assignee: filters.assignee"),
  );

  assert(
    'Client resolves aliases and normalizes an exact per-board snapshot map',
    source.service.includes('normalizeV3Filters') &&
      source.service.includes("v3_scope_type: 'per_board_filter_snapshot'") &&
      source.service.includes('usedSnapshotKeys.size !== inputSnapshotKeys.length') &&
      source.service.includes('normalizedBoardFilters[project.id]') &&
      source.service.includes('snapshotDateTypes') &&
      source.service.includes('至少需要一種事件日期') &&
      source.service.includes('至少需要包含一張看板'),
  );

  assert(
    'SQL preserves v1/v2 and enforces exact v3 project-to-snapshot coverage',
    source.migration.includes('calendar_subscription_v1_v2_filter_allowed') &&
      source.migration.includes('calendar_subscription_v3_filter_allowed') &&
      source.migration.includes("cardinality(project_ids) <> (select count(*) from jsonb_each(filters -> 'board_filters'))") &&
      source.migration.includes('snapshot_project_id <> all(project_ids)') &&
      source.migration.includes("or filters ? 'date_types'") &&
      source.migration.includes("board_snapshot.value -> 'date_types'") &&
      source.migration.includes('included_board_count > 0'),
  );

  assert(
    'SQL evaluates manage permission and assignee membership per included board',
    source.migration.includes('private.current_user_can_manage_project(snapshot_tenant_id, snapshot_project_id)') &&
      source.migration.includes("selected_assignee <> '__unassigned__'") &&
      source.migration.includes('tm.tenant_id = snapshot_tenant_id') &&
      source.migration.includes('tm.status = \'active\''),
  );

  assert(
    'SQL write policies are rebound to the v3-aware validator after the function rename',
    source.policyRebindMigration.includes('drop policy if exists "users create own calendar subscriptions"') &&
      source.policyRebindMigration.includes('drop policy if exists "users update own calendar subscriptions"') &&
      source.policyRebindMigration.match(/calendar_subscription_filter_allowed\(filters_json\)/g)?.length === 2 &&
      !source.policyRebindMigration.includes('calendar_subscription_v1_v2_filter_allowed(filters_json)'),
  );

  assert(
    'Edge normalizes and applies v3 filters per project after permission scoping',
    source.edgeFunction.includes('normalizeBoardFilters') &&
      source.edgeFunction.includes('filters.version === 3') &&
      source.edgeFunction.includes('snapshot?.included ? snapshot.filters : null') &&
      source.edgeFunction.includes('getEffectiveDateTypes') &&
      source.edgeFunction.includes('dateTypesByProjectId') &&
      source.edgeFunction.includes('projectRequiresManagePermission') &&
      source.edgeFunction.includes('matchesSubscriptionTaskFilters') &&
      source.edgeFunction.includes('attachTaskTags'),
  );

  assert(
    'Edge coarse assignee query cannot drop unrestricted per-board results',
    source.edgeFunction.includes('unrestricted = true') &&
      source.edgeFunction.includes('if (!assigneeSelection.unrestricted)') &&
      source.edgeFunction.includes('getProjectSelectedUserIds') &&
      source.edgeFunction.includes('includedProjectIds.has(project.id)'),
  );

  assert(
    'Edge v3 assignee filtering preserves collaborator matches through query and exact matching',
    source.edgeFunction.includes('assignee_ids,assignee_id,collaborator_ids') &&
      source.edgeFunction.includes('buildAssigneeQueryClauses') &&
      source.edgeFunction.includes('assignee_ids.ov.') &&
      source.edgeFunction.includes('collaborator_ids.ov.') &&
      source.edgeFunction.includes('...(item.collaborator_ids ?? [])'),
  );

  assert(
    'Preview and ICS expose the same canonical event identity without changing UID',
    source.taskTypes.includes('storageId?: string') &&
      source.projedService.includes('storageId: item.id') &&
      source.builder.includes('event.node.storageId ?? event.node.id') &&
      source.builder.includes('event.board.storageId ?? event.board.id') &&
      source.ics.includes('X-PROJED-TASK-ID') &&
      source.ics.includes('X-PROJED-BOARD-ID') &&
      source.ics.includes('X-PROJED-DATE-TYPE') &&
      source.ics.includes('`${item.id}-${eventSpec.type}-${subscription.id}@projed`'),
  );

  assert(
    'Package exposes the v3 feed verifier',
    source.packageJson.includes('verify:dev-045-calendar-subscription-v3-feed'),
  );

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));
  if (failed.length > 0) process.exit(1);
}
