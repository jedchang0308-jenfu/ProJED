import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["002-records", check002Records],
  ["007-meeting-activity", check007MeetingActivity],
  ["016-records-list-view", check016RecordsListView],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check002Records() {
  const read = (path) => readFileSync(resolve(path), 'utf8');

  const checks = [
    {
      path: 'supabase/migrations/20260604100000_meeting_work_records.sql',
      label: 'record schema migration',
      snippets: [
        'create table public.knowledge_records',
        'create table public.record_task_links',
        "alter type public.document_source_type add value if not exists 'work_log'",
        'alter table public.knowledge_records enable row level security',
        'alter table public.record_task_links enable row level security',
        'private.current_user_can_read_project',
        "visibility <> 'private'",
        'or rag_enabled = false',
      ],
    },
    {
      path: 'supabase/migrations/20260604103000_record_rag_visibility_guard.sql',
      label: 'record RAG visibility guard migration',
      snippets: [
        'private.current_user_can_read_document',
        "d.source_table = 'knowledge_records'",
        "kr.status = 'published'",
        'kr.rag_enabled = true',
        'drop policy if exists "members read documents"',
        'authorized users read document chunks',
        'private.current_user_can_read_document(d.tenant_id, d.id)',
        'create or replace function public.match_project_knowledge',
      ],
    },
    {
      path: 'supabase/migrations/20260604104000_record_rag_sync_jobs.sql',
      label: 'record RAG sync job policy migration',
      snippets: [
        'private.current_user_can_index_record_document',
        "d.source_table = 'knowledge_records'",
        "kr.status = 'published'",
        "kr.visibility <> 'private'",
        'private.current_user_can_write_project',
        'record writers create pending rag sync jobs',
        "provider = 'google'",
        "status = 'pending'",
      ],
    },
    {
      path: 'src/store/useRecordStore.ts',
      label: 'record store workflow',
      snippets: [
        'end.subtract(7,',
        'isPanelCollapsed: collapsePanel ? true',
        'isTaskSelectionMode: true',
        'restoreCollapsedAfterSelection',
        'returnViewAfterSelection',
        "setView('board')",
        "visibility: 'tenant'",
        'insertTaskMentionAtCursor',
        'syncTaskLinksFromRecordContent',
        'status?: KnowledgeRecordStatus',
        'options.status',
      ],
    },
    {
      path: 'src/services/supabase/projedService.ts',
      label: 'record Supabase RAG mirror service',
      snippets: [
        'syncRecordRagDocument',
        "record.status === 'published' && record.visibility !== 'private'",
        "source_table: 'knowledge_records'",
        "record.record_type === 'meeting' ? 'meeting_note' : 'work_log'",
        ".from('rag_sync_jobs')",
        "status: 'pending'",
        'RAG_EMBEDDING_PROVIDER',
        'resolveRecordTaskLinkItemId',
        'RecordTaskLinkResolutionError',
        'throw new RecordTaskLinkResolutionError(unresolvedNodeIds)',
        'resolvedLinkedTaskIds',
        'disableRecordRagMirrorAfterFailure',
        'Record saved, but RAG mirror sync failed',
        'ragEnabled = false',
      ],
    },
    {
      path: 'src/components/Records/RecordSidebar.tsx',
      label: 'record right sidebar',
      snippets: [
        'ChevronLeft',
        'RecordContentEditor',
        'openNewRecord',
        'enterTaskSelectionMode',
        'data-record-compact-controls',
        'data-record-visibility-control',
        '紀錄分享範圍',
        '<option value="tenant">目前工作區</option>',
        'selectedLinks.length',
        'isLinkedTasksOpen',
        'data-record-linked-tasks-toggle',
        'aria-expanded={isLinkedTasksOpen}',
        'data-record-linked-tasks-list',
        'saveDraft',
        'saveDraft({ nodes, status })',
      ],
      forbiddenSnippets: ['data-record-status-summary', '目前狀態'],
    },
    {
      path: 'src/components/BoardView.tsx',
      label: 'record task picker board mode',
      snippets: [
        'isRecordTaskSelectionMode',
        '選取紀錄關聯任務',
        '直接點選看板上的任務',
        'exitRecordTaskSelectionMode(true)',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanCard.tsx',
      label: 'record task picker kanban cards',
      snippets: [
        'isRecordSelectionMode',
        'insertRecordTaskMention(nodeId',
        'isRecordSelected',
        'border-primary bg-primary text-white',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanChecklist.tsx',
      label: 'record task picker checklist adapter',
      snippets: [
        'isRecordCaptureMode',
        'insertRecordTaskMention',
        'onRecordCapture:',
        '<TaskChecklistTree',
      ],
    },
    {
      path: 'src/components/Wbs/TaskChecklistTree.tsx',
      label: 'record task picker checklist rows',
      snippets: [
        'isRecordCaptureMode',
        'hostAdapter.onRecordCapture?.(child.id',
        'isRecordSelected',
        'border-primary bg-primary text-white',
      ],
    },
    {
      path: 'src/components/Records/RecordContentEditor.tsx',
      label: 'record inline task tag Lexical editor',
      snippets: [
        'LexicalComposer',
        'TaskMentionNode',
        'HistoryPlugin',
        'onCursorOffsetChange',
      ],
    },
    {
      path: 'src/components/Records/TaskMentionNode.ts',
      label: 'record inline task tag node',
      snippets: [
        'data-record-task-mention',
        'serializeTaskMention',
        'isKeyboardSelectable',
        'exportDOM',
        'importDOM',
      ],
    },
    {
      path: 'src/utils/recordLexicalContent.ts',
      label: 'record inline task tag Lexical serialization',
      snippets: [
        '$serializeEditorContentToRecordString',
        '$setEditorContentFromRecordString',
        '$replaceTextNodeTaskMentionTokens',
        'serializeTaskMention',
      ],
    },
    {
      path: 'src/utils/recordContentMentions.ts',
      label: 'record content mention helpers',
      snippets: [
        'TASK_MENTION_PATTERN',
        'parseRecordContentMentions',
        'insertTaskMention',
        'syncTaskLinksFromRecordContent',
      ],
    },
    {
      path: 'src/components/Rag/CitationCard.tsx',
      label: 'record citation handling',
      snippets: [
        'knowledge_records',
        'open-knowledge-record',
      ],
    },
    {
      path: 'supabase/functions/match_project_knowledge/index.ts',
      label: 'edge function local test CORS and citation passthrough',
      snippets: [
        'http://127.0.0.1:4174',
        'sourceTable: row.source_table',
        'sourceId: row.source_id',
        'sourceType: row.source_type',
      ],
    },
  ];

  const failures = [];

  for (const check of checks) {
    const content = read(check.path);
    for (const snippet of check.snippets) {
      if (!content.includes(snippet)) {
        failures.push(`${check.label} missing: ${snippet}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error('DEV-002 records verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(`DEV-002 records verification passed: ${checks.length} file groups checked.`);
}

async function check007MeetingActivity() {
  const read = (path) => readFileSync(path, 'utf8');

  const checks = [
    {
      path: 'src/store/useRecordStore.ts',
      label: 'record store meeting activity source buffer',
      snippets: [
        'meetingActivities: MeetingTaskActivity[]',
        'recordMeetingTaskActivity',
        'createMeetingActivity(activity)',
        'createMeetingSynthesisInput(synthesisSourceDraft, meetingActivities, nodes)',
        'meetingSynthesisStatus',
      ],
      forbiddenSnippets: [
        'const appended = isMeetingMode',
        'appendMeetingActivitiesToDraft(currentDraft',
      ],
    },
    {
      path: 'src/store/useWbsStore.ts',
      label: 'wbs persistence-confirmed meeting capture bridge',
      snippets: [
        "import useRecordStore from './useRecordStore'",
        'const commitMeetingTaskMutation = (',
        'useRecordStore.getState().commitMeetingTaskMutation({',
        'await commitMeetingTaskMutation(oldNode, newNode',
        'await commitMeetingTaskMutation(null, node',
      ],
      forbiddenSnippets: [
        'recordMeetingTaskActivity(newNode, event.eventType, event.payload)',
        "recordMeetingTaskActivity(normalizedNode, 'task_created'",
        "recordMeetingTaskActivity(afterNode, 'task_status_changed'",
      ],
    },
    {
      path: 'src/components/Wbs/KanbanCard.tsx',
      label: 'kanban card native meeting behavior',
      snippets: [
        'const isRecordCaptureMode = isRecordSelectionMode;',
        'insertRecordTaskMention(nodeId, node.title || nodeId)',
      ],
      forbiddenSnippets: [
        'isMeetingMode && meetingTaskCaptureEnabled',
        'const meetingTaskCaptureEnabled = useRecordStore',
      ],
    },
    {
      path: 'src/components/Wbs/KanbanChecklist.tsx',
      label: 'kanban checklist native meeting behavior',
      snippets: [
        'const isRecordCaptureMode = useRecordStore(state => state.isTaskSelectionMode);',
        'onRecordCapture: (taskId: string, title: string) => insertRecordTaskMention(taskId, title),',
        '<TaskChecklistTree {...props} hostAdapter={hostAdapter} />',
      ],
      forbiddenSnippets: [
        'isMeetingMode && meetingTaskCaptureEnabled',
        'const meetingTaskCaptureEnabled = useRecordStore',
      ],
    },
    {
      path: 'src/components/Records/RecordSidebar.tsx',
      label: 'meeting activity sidebar evidence',
      snippets: [
        'meetingActivityCount: meetingActivities.length',
        'meetingWorkflowStepsForDisplay',
        'data-meeting-workflow-card="compact"',
        'data-meeting-synthesis-status={meetingSynthesisStatus}',
        'data-meeting-synthesis-contract={meetingSynthesisTrace?.contractVersion}',
        'AI_MEETING_SYNTHESIS_TOOLTIP',
        'getMeetingWorkflowStepTitle(step)',
        "step.stage === 'ai_suggestion'",
        "meetingSynthesisStatus !== 'idle'",
        'AI整理是建議動作，可跳過',
        '直接發布會保存目前編輯器內容',
      ],
      forbiddenSnippets: [
        'AI整理來源：任務變更',
        'isMeetingActivitySourceOpen',
        'data-meeting-activity-source-toggle',
        'data-meeting-activity-source-list',
      ],
    },
  ];

  const failures = [];

  for (const check of checks) {
    const content = read(check.path);
    for (const snippet of check.snippets) {
      if (!content.includes(snippet)) {
        failures.push(`${check.label} missing: ${snippet}`);
      }
    }
    for (const snippet of check.forbiddenSnippets || []) {
      if (content.includes(snippet)) {
        failures.push(`${check.label} forbidden snippet present: ${snippet}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error('DEV-007 meeting activity verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log(`DEV-007 meeting activity verification passed: ${checks.length} file groups checked.`);
}

async function check016RecordsListView() {
  const source = readFileSync('src/components/Records/RecordsView.tsx', 'utf8');

  const failures = [];
  const assert = (label, condition) => {
    if (!condition) failures.push(label);
  };

  assert('records view uses row marker for list layout', source.includes('record-list-row'));
  assert('records view uses a divided list container', source.includes('divide-y divide-slate-100'));
  assert(
    'records view uses desktop row columns',
    source.includes('md:grid-cols-[minmax(220px,1.05fr)_minmax(280px,2fr)_140px]'),
  );
  assert('records view keeps summary preview text', source.includes('renderRecordContentAsPlainText(record.content)'));
  assert(
    'records view keeps guarded existing record open action',
    source.includes('guardRecordDraft(() => openExistingRecord(record)')
      && source.includes('onClick={() => onOpen(record)')
      && source.includes('onOpen={handleOpenRecord}'),
  );
  assert('records view removes the task count column', !source.includes('84px') && !source.includes('{record.taskLinks.length} 任務'));
  assert('records view removes the redundant library header actions', !source.includes('補一筆會後紀錄') && !source.includes('<BookOpenText'));
  assert('records view removes the redundant record type status label', !source.includes('formatRecordType') && !source.includes('{formatRecordType(record.type)}'));
  assert('records view no longer uses multi-card grid', !source.includes('lg:grid-cols-2 xl:grid-cols-3'));
  assert('records view no longer uses card row shadow buttons', !source.includes('hover:border-blue-300 hover:bg-blue-50/30'));

  if (failures.length > 0) {
    console.error('DEV-016 records list view verification failed.');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log('DEV-016 records list view verification passed: records library uses a scan-friendly list layout.');
}
