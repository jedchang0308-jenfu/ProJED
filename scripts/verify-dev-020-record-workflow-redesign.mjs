import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');

const checks = [
  {
    path: 'src/components/MainLayout.tsx',
    label: 'record action wiring',
    snippets: [
      'useRecordDraftGuard',
      'handleStartMeetingRecord',
      'const isNonMeetingRecordOpen = isRecordOpen && !isMeetingMode',
      'const isSelectingMode = Boolean(dependencySelection || isTaskSelectionMode)',
      'disabledTitle="選取模式中無法切換檢視"',
    ],
    forbiddenSnippets: [
      'data-board-share-open',
      'data-app-more-meeting-record',
      'data-work-log-unavailable="true"',
    ],
  },
  {
    path: 'src/components/account-menu.tsx',
    label: 'account settings entry',
    snippets: ['data-app-more-settings="true"', 'onClick={settings}', '{settingsTitle}'],
    forbiddenSnippets: [],
  },
  {
    path: 'src/components/AppMoreMenu.tsx',
    label: 'overflow menu workspace actions',
    snippets: [
      '分享看板',
      'data-board-share-open',
      'data-app-more-share="true"',
      '開始會議模式',
      'data-app-more-meeting-record="true"',
      'data-active-record-kind="meeting"',
      'data-active-record-kind="work-log"',
      '紀錄中',
      '已開啟會議紀錄；離開請使用右側紀錄欄的離開紀錄。',
      '已開啟個人紀錄；若要開始會議模式，請先離開目前紀錄。',
    ],
    forbiddenSnippets: [
      '新增個人紀錄',
      'data-work-log-unavailable="true"',
      'BookOpenText',
      'LockKeyhole',
      '<Settings size=',
      '<span className="hidden lg:inline">離開會議</span>',
    ],
  },
  {
    path: 'src/components/AppMoreMenu.tsx',
    label: 'overflow menu records and settings entries',
    snippets: [
      'data-app-more-records="true"',
      'data-sidebar-records-button="true"',
      '紀錄庫',
      'settings={() => { closeMenu(); onOpenSettings(); }}',
    ],
    forbiddenSnippets: [
      "label: '紀錄庫(開發中)'",
    ],
  },
  {
    path: 'src/components/MainLayout.tsx',
    label: 'system page navigation handlers',
    snippets: [
      'const nextView = isRecordsView',
      'const nextView = isSettingsScopeView',
      'setView(nextView)',
      'void guardRecordDraft',
      'handleOpenRecords',
      'handleOpenSettings',
    ],
  },
  {
    path: 'src/hooks/useRecordDraftGuard.ts',
    label: 'shared draft guard',
    snippets: [
      'showActionDialog',
      '存草稿後繼續',
      '不儲存，繼續',
      '取消',
      'saveDraft({ nodes })',
      'getRecordDraftSignature',
      'getMeetingRecordActionState',
    ],
  },
  {
    path: 'src/components/Records/RecordSidebar.tsx',
    label: 'record composer workflow',
    snippets: [
      'data-project-change-import-panel',
      'data-record-context-summary',
      'data-record-sidebar-header',
      'data-record-sidebar-title',
      'data-record-sidebar-collapse-toggle',
      'ChevronLeft',
      'data-record-composer-shell',
      'data-record-composer-header',
      'data-record-composer-close',
      'data-record-composer-summary',
      'data-record-summary-kind',
      'data-record-summary-status',
      'className="sr-only"',
      'data-record-composer-meta',
      'data-record-compact-controls',
      'data-record-visibility-control',
      'data-record-composer-linked-tasks',
      'isLinkedTasksOpen',
      'data-record-linked-tasks-toggle',
      'aria-expanded={isLinkedTasksOpen}',
      'data-record-linked-tasks-list',
      'data-record-composer-actions',
      '整理專案變化',
      '插入紀錄並開始撰寫',
      '整個看板',
      '整個工作區',
      '新增會後會議紀錄',
      '補一筆會後紀錄',
      'title="離開紀錄；若有未儲存變更會先詢問是否存草稿。"',
      'aria-label="離開紀錄"',
      'data-meeting-draft-save',
      'data-meeting-draft-save-and-exit',
      'data-meeting-draft-discard',
      '儲存草稿',
      '儲存並離開',
      '刪除並離開',
      'data-record-workflow-kind="meeting"',
      'data-record-workflow-kind="work-log"',
      'data-work-log-workflow-step',
      'project_import',
      '個人流程',
      '匯入、撰寫、存草稿與發布在同一條流程上操作。',
      'handleGuardedNewMeetingRecord',
      'handleGuardedClosePanel',
      'handleGuardedOpenExistingRecord',
      'eventLogService.listActivity',
      'createProjectChangeSynthesisInput',
      'synthesizeMeetingRecord',
      '選取任務',
      'data-record-linked-tasks-empty-action',
    ],
    forbiddenSnippets: [
      'data-record-status-summary',
      '目前狀態',
      '<option value="published">已發布</option>',
      'onClick={closePanel}',
      "onClick={() => openNewRecord('meeting')}",
      "onClick={() => openNewRecord('work_log')}",
      "onClick={() => handleGuardedNewRecord('work_log')}",
      '關閉紀錄面板？',
      "aria-label={isMeetingMode ? '離開會議模式' : '關閉紀錄面板'}",
      "title={isMeetingMode ? '離開會議模式；離開不等於發布，若有未儲存變更會先詢問是否存草稿' : '關閉紀錄面板'}",
      "{isMeetingMode ? '會議速記' : '專案紀錄'}",
      '收合面板',
      '建立時已決定',
      '會議紀錄中',
      '個人紀錄中',
      'data-record-help-dialog',
      '紀錄功能說明',
      'AI選用',
      '本機已保存，雲端已完成 checkpoint',
      'BookOpenText',
      'PanelRightClose',
    ],
  },
  {
    path: 'src/utils/projectChangeImport.ts',
    label: 'project change import helper',
    snippets: [
      'PROJECT_CHANGE_EVENT_TYPES',
      'task_created',
      'task_status_changed',
      'task_dates_changed',
      'task_assigned',
      'task_collaborators_changed',
      'task_moved',
      'task_tags_changed',
      'task_archived',
      'task_restored',
      'createProjectChangeSynthesisInput',
      'path',
      'MeetingSynthesisInput',
    ],
  },
  {
    path: 'src/services/dataBackend.ts',
    label: 'activity event read service',
    snippets: [
      'ActivityEventListQuery',
      'localTestEventLogService.logActivity',
      'supabaseEventLogService.listActivity',
      'listActivity',
    ],
  },
  {
    path: 'src/services/localTestService.ts',
    label: 'local-test activity persistence',
    snippets: [
      'ACTIVITY_EVENTS_KEY',
      'localTestEventLogService',
      'readActivityEvents',
      'writeActivityEvents',
      'listActivity',
    ],
  },
  {
    path: 'src/services/supabase/projedService.ts',
    label: 'supabase activity query',
    snippets: [
      'ActivityEventListQuery',
      'ActivityEventRow',
      'mapActivityEvent',
      ".from('activity_events')",
      ".gte('created_at'",
      ".lte('created_at'",
      'ACTIVITY_EVENT_QUERY_TIMEOUT_MS',
      'createTimeoutAbortSignal',
      '.abortSignal(signal)',
    ],
  },
  {
    path: 'src/components/Records/RecordsView.tsx',
    label: 'records library guarded existing-record flow',
    snippets: [
      'useRecordDraftGuard',
      'handleOpenRecord',
      'recordGroups',
      'data-record-section',
      'data-record-section-tab',
    ],
    forbiddenSnippets: [
      "onClick={() => handleNewRecord('work_log')}",
    ],
  },
  {
    path: 'src/components/TaskDetailsModal.tsx',
    label: 'retired inline task-history surface',
    snippets: [
      'TaskMeetingQuickNoteSection',
      'TaskDetailsSubtaskSection',
    ],
    forbiddenSnippets: [
      'TaskRecordTimeline',
      'data-task-knowledge-toggle',
      'data-task-knowledge-panel',
      '補會後紀錄',
      '補工作紀錄',
    ],
  },
  {
    path: 'src/store/useRecordStore.ts',
    label: 'draft save semantics',
    snippets: [
      "if (wantsPublish && !draft.content.trim())",
      "set({ error: '請先輸入標題。' })",
    ],
    forbiddenSnippets: [
      "(wantsPublish || draft.type === 'work_log') && !draft.content.trim()",
      '標題與內容不可空白。',
    ],
  },
];

const failures = [];

for (const check of checks) {
  const content = read(check.path);
  for (const snippet of check.snippets) {
    if (!content.includes(snippet)) failures.push(`${check.label} missing: ${snippet}`);
  }
  for (const snippet of check.forbiddenSnippets || []) {
    if (content.includes(snippet)) failures.push(`${check.label} forbidden snippet present: ${snippet}`);
  }
}

if (failures.length) {
  console.error('DEV-020 record workflow redesign verification failed.');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`DEV-020 record workflow redesign verification passed: ${checks.length} file groups checked.`);
