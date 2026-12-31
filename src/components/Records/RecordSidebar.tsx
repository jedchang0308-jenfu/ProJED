import React from 'react';
import dayjs from 'dayjs';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, FileText, Loader2, LogOut, MoreHorizontal, PenLine, Plus, Save, Send, SendHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import useAuthStore from '../../store/useAuthStore';
import { usePausedDraft } from '../../hooks/usePausedDraft';
import useBoardStore from '../../store/useBoardStore';
import useRecordStore, { createRecordScopeKey } from '../../store/useRecordStore';
import { useMemberStore } from '../../store/useMemberStore';
import { useTagStore } from '../../store/useTagStore';
import { useWbsStore } from '../../store/useWbsStore';
import { useRecordDraftGuard } from '../../hooks/useRecordDraftGuard';
import { useMeetingDraftDiscard } from '../../hooks/useMeetingDraftDiscard';
import { useMeetingRecordAvailability } from '../../utils/meetingRecordAvailability';
import { eventLogService } from '../../services/dataBackend';
import { synthesizeMeetingRecord } from '../../services/meetingSynthesisService';
import { getMeetingRecordActionState, getMeetingWorkflowStepActions, getRecordDraftSignature, type MeetingWorkflowStepAction } from '../../utils/meetingRecordWorkflow';
import { getRecordComposerVariant } from '../../utils/recordComposerVariant';
import { PROJECT_CHANGE_EVENT_TYPES, createProjectChangeSynthesisInput, wrapProjectChangeImportContent, type ProjectChangeScope } from '../../utils/projectChangeImport';
import {
  isProjectChangePreviewForCurrentSource,
  ProjectChangePreviewRequestGate,
  projectChangePreviewSourceKey,
  type ProjectChangePreviewSource,
} from './projectChangePreviewRequest';
import {
  matchesMeetingReviewCallbackBinding,
  meetingReviewScopeKey,
  type CurrentMeetingReviewBinding,
  type MeetingReviewCallbackBinding,
} from './meetingReviewRequestGate';
import { cn } from '../../utils/cn';
import RecordContentEditor from './RecordContentEditor';
import { TaskDescriptionIndicator } from '../TaskDescriptionIndicator';
import MeetingProjectChangeImportControl from './MeetingProjectChangeImportControl';
import MeetingRecordingControls from './MeetingRecordingControls';
import MeetingTaskMatchReview from './MeetingTaskMatchReview';
import type { EditableKnowledgeRecord, EditableKnowledgeRecordType, KnowledgeRecordStatus, KnowledgeRecordType, KnowledgeRecordVisibility, RecordTaskLinkRole } from '../../types';
import { reconcileMeetingResolutionTaskLinks } from '../../features/meetingTaskResolution/meetingAnalysisContract';
import { isPrimaryPointerActivation } from '../../interactions/pointerActivation';
import { getMeetingTaskReservations } from '../../utils/meetingTaskReservation';

type ProjectChangeImportStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error';
type ProjectChangeImportStepState = 'pending' | 'skipped' | 'inserted';

const isDev123MeetingTaskResolutionEnabled =
  import.meta.env.MODE !== 'production' ||
  import.meta.env.VITE_DEV123_MEETING_TASK_RESOLUTION_ENABLED === 'true';

const LINK_ROLE_OPTIONS: Array<{ value: RecordTaskLinkRole; label: string }> = [
  { value: 'main', label: '主任務' },
  { value: 'related', label: '相關' },
  { value: 'decision', label: '決議' },
  { value: 'blocker', label: '阻礙' },
  { value: 'follow_up', label: '追蹤' },
];

const toInputDateTime = (value?: number) =>
  value ? dayjs(value).format('YYYY-MM-DDTHH:mm') : '';

const fromInputDateTime = (value: string) =>
  value ? dayjs(value).valueOf() : undefined;

const toTextDateTime = (value?: number) =>
  value ? dayjs(value).format('YYYY/MM/DD HH:mm') : '';

const fromTextDateTime = (value: string) => {
  const match = value.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})$/);
  if (!match) return undefined;

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;

  const parsed = dayjs(`${yearText}-${monthText.padStart(2, '0')}-${dayText.padStart(2, '0')}T${hourText.padStart(2, '0')}:${minuteText}`);
  return parsed.isValid() && parsed.year() === year && parsed.month() === month - 1 && parsed.date() === day && parsed.hour() === hour && parsed.minute() === minute
    ? parsed.valueOf()
    : undefined;
};

const meetingCaptureIdForDraft = (draft: { metadata?: Record<string, unknown> | null } | null) => {
  const resolution = draft?.metadata?.meetingTaskResolution;
  return resolution && typeof resolution === 'object' && !Array.isArray(resolution)
    && typeof (resolution as Record<string, unknown>).captureId === 'string'
    ? String((resolution as Record<string, unknown>).captureId)
    : null;
};

const RecordTextDateTimeInput: React.FC<{
  value?: number;
  onChange: (value?: number) => void;
  dataAttribute: string;
}> = ({ value, onChange, dataAttribute }) => {
  const [draftValue, setDraftValue] = React.useState<string | null>(null);
  const lastCommittedValueRef = React.useRef(value);

  React.useEffect(() => {
    if (lastCommittedValueRef.current !== value) {
      lastCommittedValueRef.current = value;
      setDraftValue(null);
    }
  }, [value]);

  const inputValue = draftValue ?? toTextDateTime(value);
  const handleChange = (nextValue: string) => {
    setDraftValue(nextValue);
    if (!nextValue.trim()) {
      lastCommittedValueRef.current = undefined;
      onChange(undefined);
      return;
    }

    const parsed = fromTextDateTime(nextValue);
    if (parsed === undefined) return;
    lastCommittedValueRef.current = parsed;
    onChange(parsed);
  };

  const handleBlur = () => {
    const parsed = fromTextDateTime(draftValue ?? inputValue);
    if (parsed === undefined) {
      setDraftValue(null);
      return;
    }
    lastCommittedValueRef.current = parsed;
    setDraftValue(toTextDateTime(parsed));
  };

  return (
    <input
      type="text"
      value={inputValue}
      onChange={event => handleChange(event.target.value)}
      onBlur={handleBlur}
      data-record-datetime-input={dataAttribute}
      placeholder="YYYY/MM/DD HH:mm"
      autoComplete="off"
      className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
    />
  );
};

const recordTypeLabel = (type: KnowledgeRecordType) =>
  type === 'meeting' ? '會議紀錄' : '個人工作紀錄';

const statusLabel = (status: KnowledgeRecordStatus) =>
  status === 'published' ? '已發布' : status === 'archived' ? '已封存' : '草稿';

const RECORD_SIDEBAR_WIDTH_STORAGE_KEY = 'projed-record-sidebar-width';
const DEFAULT_RECORD_SIDEBAR_WIDTH = 390;
const MIN_RECORD_SIDEBAR_WIDTH = 320;
const MAX_RECORD_SIDEBAR_WIDTH = 760;
const RECORD_SIDEBAR_MAIN_VIEW_MIN_WIDTH = 560;

const clampRecordSidebarWidth = (value: number) => {
  const viewportWidth = typeof window === 'undefined' ? 1365 : window.innerWidth;
  const viewportMaxWidth = Math.max(
    MIN_RECORD_SIDEBAR_WIDTH,
    Math.min(MAX_RECORD_SIDEBAR_WIDTH, viewportWidth - RECORD_SIDEBAR_MAIN_VIEW_MIN_WIDTH)
  );
  return Math.min(Math.max(value, MIN_RECORD_SIDEBAR_WIDTH), viewportMaxWidth);
};

const readRecordSidebarWidth = () => {
  if (typeof window === 'undefined') return DEFAULT_RECORD_SIDEBAR_WIDTH;
  try {
    const stored = Number(window.localStorage.getItem(RECORD_SIDEBAR_WIDTH_STORAGE_KEY));
    return Number.isFinite(stored) ? clampRecordSidebarWidth(stored) : DEFAULT_RECORD_SIDEBAR_WIDTH;
  } catch {
    return DEFAULT_RECORD_SIDEBAR_WIDTH;
  }
};

const persistRecordSidebarWidth = (width: number) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECORD_SIDEBAR_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Ignore storage failures; resizing should still work during the current session.
  }
};

const visibilityLabel = (visibility: KnowledgeRecordVisibility) => {
  if (visibility === 'private') return '私人';
  if (visibility === 'tenant') return '目前工作區';
  return '專案';
};

const getMeetingWorkflowArrowClipPath = (index: number, total: number) => {
  const arrow = '12px';
  const first = index === 0;
  const last = index === total - 1;
  if (first && last) return 'polygon(0 0, 100% 0, 100% 100%, 0 100%)';
  if (first) return `polygon(0 0, calc(100% - ${arrow}) 0, 100% 50%, calc(100% - ${arrow}) 100%, 0 100%)`;
  if (last) return `polygon(0 0, 100% 0, 100% 100%, 0 100%, ${arrow} 50%)`;
  return `polygon(0 0, calc(100% - ${arrow}) 0, 100% 50%, calc(100% - ${arrow}) 100%, 0 100%, ${arrow} 50%)`;
};

type MeetingWorkflowArrowStepItem = MeetingWorkflowStepAction;

const getMeetingWorkflowArrowClass = (step: MeetingWorkflowArrowStepItem) => {
  if (step.visualState === 'processing' || step.visualState === 'current') {
    return `border-emerald-700 bg-emerald-700 text-white shadow-sm${step.enabled ? ' hover:bg-emerald-800' : ''}`;
  }
  if (step.visualState === 'complete') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100';
  }
  if (step.visualState === 'optional') {
    return 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100';
  }
  if (step.visualState === 'available') {
    return 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50';
  }
  return 'border-slate-200 bg-slate-50 text-slate-400';
};

const getProjectImportStepTitle = (
  status: ProjectChangeImportStatus,
  stepState: ProjectChangeImportStepState,
  isExpanded: boolean,
  eventCount: number,
) => {
  if (status === 'loading') return '正在整理專案變化。';
  if (stepState === 'inserted') return eventCount > 0 ? `已插入 ${eventCount} 筆專案變化，可再次點擊調整或補匯入。` : '已插入專案變化，可再次點擊調整或補匯入。';
  if (stepState === 'skipped') return '已略過專案變化匯入，可再次點擊展開設定。';
  return isExpanded ? '收合專案變化匯入設定。' : '展開專案變化匯入設定。';
};

const getProjectImportStepStatusLabel = (
  status: ProjectChangeImportStatus,
  stepState: ProjectChangeImportStepState,
  isExpanded: boolean,
  eventCount: number,
) => {
  if (status === 'loading') return '整理中';
  if (stepState === 'inserted') return eventCount > 0 ? `${eventCount} 筆` : '已插入';
  if (stepState === 'skipped') return '已略過';
  if (status === 'ready') return '可插入';
  if (status === 'empty') return '無變化';
  if (status === 'error') return '需處理';
  return isExpanded ? '設定中' : '選用';
};

const AI_MEETING_SYNTHESIS_TOOLTIP = 'AI整理會保留目前手寫內容，並將任務變更與手動紀錄統整成同一份草稿。';
const PROJECT_CHANGE_IMPORT_TIMEOUT_MS = 45000;

type MeetingSynthesisTraceView = {
  runId?: string;
  contractVersion?: string;
  functionVersion?: string;
  provider?: string;
  model?: string;
  quality?: { passed?: boolean };
};

const getMeetingSynthesisTrace = (metadata?: Record<string, unknown>): MeetingSynthesisTraceView | null => {
  const trace = metadata?.meetingSynthesis;
  return trace && typeof trace === 'object' && !Array.isArray(trace)
    ? trace as MeetingSynthesisTraceView
    : null;
};

const isRuleBasedSynthesisProvider = (provider: string | null | undefined) =>
  Boolean(provider?.startsWith('deterministic'));

const withProjectChangeImportTimeout = async <T,>(
  promise: Promise<T>,
  timeoutMessage: string,
): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((_resolve, reject) => {
    timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), PROJECT_CHANGE_IMPORT_TIMEOUT_MS);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

const getMeetingWorkflowStepTitle = (step: MeetingWorkflowArrowStepItem) => {
  const baseTitle = step.enabled
    ? `${step.outcomeLabel}。${step.statusLabel}`
    : step.disabledReason ?? step.statusLabel;

  return step.stage === 'ai_suggestion'
    ? `${baseTitle}\n${AI_MEETING_SYNTHESIS_TOOLTIP}`
    : baseTitle;
};

const MeetingWorkflowArrowStepper: React.FC<{
  steps: MeetingWorkflowArrowStepItem[];
  onSaveDraft: () => void;
  onFocusContent: () => void;
  onRunAi: () => void;
  onPublish: () => void;
}> = ({ steps, onSaveDraft, onFocusContent, onRunAi, onPublish }) => {
  const handleStepClick = (step: MeetingWorkflowArrowStepItem) => {
    if (step.command === 'focusContent') onFocusContent();
    if (step.command === 'saveDraft') onSaveDraft();
    if (step.command === 'runAi') onRunAi();
    if (step.command === 'publish') onPublish();
  };

  return (
    <div data-meeting-workflow-arrow-stepper className="flex min-w-0 items-stretch overflow-visible" aria-label="會議紀錄流程">
      {steps.map((step, index) => (
        <button
          key={step.stage}
          type="button"
          data-meeting-workflow-step={step.stage}
          data-meeting-workflow-step-state={step.visualState}
          data-meeting-workflow-step-tone={step.tone}
          data-meeting-workflow-step-optional={step.isOptional ? 'true' : 'false'}
          aria-current={step.isRecommended ? 'step' : undefined}
          aria-label={`${step.label}，${step.outcomeLabel}，${step.ariaDescription}`}
          disabled={!step.enabled}
          onClick={() => handleStepClick(step)}
          title={getMeetingWorkflowStepTitle(step)}
          className={`relative flex h-9 min-w-0 flex-1 flex-col items-center justify-center border text-center transition ${step.enabled ? 'cursor-pointer' : 'cursor-not-allowed'} disabled:cursor-not-allowed ${index > 0 ? '-ml-2' : ''} ${getMeetingWorkflowArrowClass(step)}`}
          style={{
            clipPath: getMeetingWorkflowArrowClipPath(index, steps.length),
            paddingLeft: index === 0 ? '0.35rem' : '0.85rem',
            paddingRight: index === steps.length - 1 ? '0.35rem' : '0.85rem',
            zIndex: steps.length - index,
          }}
        >
          <span className="truncate text-[10px] font-semibold leading-3">{step.label}</span>
        </button>
      ))}
    </div>
  );
};

type WorkLogWorkflowStep = {
  id: 'project_import' | 'write' | 'save' | 'publish';
  label: string;
  hint: string;
  enabled: boolean;
  complete: boolean;
  current: boolean;
  title: string;
  icon: React.ReactNode;
  onClick?: () => void;
  optional?: boolean;
};

const getWorkLogWorkflowStepClass = (step: WorkLogWorkflowStep) => {
  if (step.current) return 'border-blue-700 bg-blue-700 text-white shadow-sm';
  if (step.complete) return 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100';
  if (step.id === 'project_import' && step.optional && step.enabled) return 'border-blue-700 bg-blue-700 text-white shadow-sm hover:bg-blue-800';
  if (step.enabled) return 'border-blue-200 bg-white text-blue-700 hover:bg-blue-50';
  return 'border-slate-200 bg-slate-50 text-slate-400';
};

const WorkLogWorkflowCard: React.FC<{
  projectImportStep: WorkLogWorkflowStep;
  projectImportPanel: React.ReactNode;
  canSave: boolean;
  canPublish: boolean;
  saving: boolean;
  isSynthesizing: boolean;
  isPublished: boolean;
  hasSavedDraftRecord: boolean;
  draftIsDirty: boolean;
  onSaveDraft: () => void;
  onPublish: () => void;
}> = ({
  projectImportStep,
  projectImportPanel,
  canSave,
  canPublish,
  saving,
  isSynthesizing,
  isPublished,
  hasSavedDraftRecord,
  draftIsDirty,
  onSaveDraft,
  onPublish,
}) => {
  const isProcessing = saving || isSynthesizing;
  const draftSynced = hasSavedDraftRecord && !draftIsDirty;
  const steps: WorkLogWorkflowStep[] = [
    projectImportStep,
    {
      id: 'write',
      label: '撰寫',
      hint: isPublished ? '已完成' : draftSynced ? '可續寫' : '編輯中',
      enabled: false,
      complete: isPublished || draftSynced,
      current: !isPublished && !draftSynced,
      title: '填寫個人工作紀錄內容。',
      icon: <PenLine size={12} />,
    },
    {
      id: 'save',
      label: '存草稿',
      hint: draftSynced ? '已存草稿' : '保存草稿',
      enabled: canSave && !isProcessing && !isPublished,
      complete: isPublished || draftSynced,
      current: false,
      title: canSave ? '保存目前編輯器內容為草稿，不會發布。' : '請先輸入標題。',
      icon: draftSynced ? <CheckCircle2 size={12} /> : <Save size={12} />,
      onClick: onSaveDraft,
    },
    {
      id: 'publish',
      label: '發布',
      hint: isPublished ? '已發布' : '正式紀錄',
      enabled: canPublish && !isProcessing && !isPublished,
      complete: isPublished,
      current: false,
      title: isPublished ? '這筆工作紀錄已發布。' : canPublish ? '發布目前編輯器內容為正式工作紀錄。' : '請先輸入標題與內容。',
      icon: isPublished ? <CheckCircle2 size={12} /> : <SendHorizontal size={12} />,
      onClick: onPublish,
    },
  ];

  return (
    <div
      data-record-composer-workflow
      data-record-composer-actions
      data-record-workflow-kind="work-log"
      className="rounded-md border border-slate-200 bg-white p-2"
    >
      <div className="mb-1.5 flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-slate-700">個人流程</div>
          <div className="truncate text-[10px] text-slate-500">匯入、撰寫、存草稿與發布在同一條流程上操作。</div>
        </div>
        <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          個人紀錄
        </span>
      </div>
      <div className="flex min-w-0 items-stretch overflow-visible" aria-label="個人工作紀錄流程">
        {steps.map((step, index) => (
          <button
            key={step.id}
            type="button"
            data-work-log-workflow-step={step.id}
            data-work-log-workflow-step-optional={step.optional ? 'true' : 'false'}
            data-work-log-workflow-step-state={step.current ? 'current' : step.complete ? 'complete' : step.enabled ? 'available' : 'locked'}
            disabled={!step.enabled}
            onClick={step.onClick}
            title={step.title}
            className={`relative flex h-12 min-w-0 flex-1 flex-col items-center justify-center border text-center transition disabled:cursor-not-allowed ${index > 0 ? '-ml-2' : ''} ${getWorkLogWorkflowStepClass(step)}`}
            style={{
              clipPath: getMeetingWorkflowArrowClipPath(index, steps.length),
              paddingLeft: index === 0 ? '0.35rem' : '0.85rem',
              paddingRight: index === steps.length - 1 ? '0.35rem' : '0.85rem',
              zIndex: steps.length - index,
            }}
          >
            <span className="flex min-w-0 items-center justify-center gap-1 text-[10px] font-semibold leading-3">
              <span className="shrink-0">{isProcessing && step.id !== 'write' && step.enabled ? <Loader2 size={12} className="animate-spin" /> : step.icon}</span>
              <span className="truncate">{step.label}</span>
            </span>
            <span className="mt-0.5 flex min-w-0 max-w-full items-center justify-center text-[8px] font-semibold leading-3 opacity-90">
              <span className="truncate">{step.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {projectImportPanel ? (
        <div className="mt-2">
          {projectImportPanel}
        </div>
      ) : null}
    </div>
  );
};

const RecordContextSummary: React.FC<{
  draft: { id?: string; type: EditableKnowledgeRecordType; status: KnowledgeRecordStatus; taskLinks: unknown[] };
  typeState?: 'draft-type-locked' | 'meeting-mode-locked';
}> = ({ draft, typeState = 'draft-type-locked' }) => {
  return (
    <div
      data-record-composer-summary
      data-record-context-summary
      data-record-type-state={typeState}
      data-record-summary-kind={draft.type}
      data-record-summary-status={draft.status}
      data-record-summary-task-count={draft.taskLinks.length}
      className="sr-only"
    >
      {recordTypeLabel(draft.type)}，{statusLabel(draft.status)}，已連結 {draft.taskLinks.length} 個任務
    </div>
  );
};

type ProjectChangeImportState = {
  scope: ProjectChangeScope;
  startedAt: string;
  endedAt: string;
  status: ProjectChangeImportStatus;
  stepState: ProjectChangeImportStepState;
  dismissedDraftId: string | null;
  previewContent: string;
  eventCount: number;
  message: string | null;
  sourceKey: string | null;
};

const createInitialProjectChangeImportState = (): ProjectChangeImportState => ({
  scope: 'board',
  startedAt: dayjs().subtract(7, 'day').startOf('day').format('YYYY-MM-DD'),
  endedAt: dayjs().endOf('day').format('YYYY-MM-DD'),
  status: 'idle',
  stepState: 'pending',
  dismissedDraftId: null,
  previewContent: '',
  eventCount: 0,
  message: null,
  sourceKey: null,
});

const ProjectChangeImportPanel: React.FC<{
  state: ProjectChangeImportState;
  disabled: boolean;
  onChange: (updates: Partial<ProjectChangeImportState>) => void;
  onPreview: () => void;
  onInsert: () => void;
  onSkip: () => void;
}> = ({ state, disabled, onChange, onPreview, onInsert }) => {
  return (
    <section data-project-change-import-panel className="@container rounded-md border border-blue-200 bg-blue-50 p-1.5">
      <div className="mt-1.5 grid grid-cols-2 items-center gap-1.5 @min-[480px]:grid-cols-4">
        <label className="flex min-w-0 items-center gap-1">
          <span className="shrink-0 text-[10px] font-semibold text-blue-800">起始</span>
        <input
          aria-label="起始日期"
          type="date"
          value={state.startedAt}
          onChange={event => onChange({ startedAt: event.target.value })}
          className="h-7 min-w-0 flex-1 rounded border border-blue-200 bg-white px-1.5 text-[11px] text-slate-800 outline-none focus:border-blue-400"
        />
        </label>
        <label className="flex min-w-0 items-center gap-1">
          <span className="shrink-0 text-[10px] font-semibold text-blue-800">結束</span>
        <input
          aria-label="結束日期"
          type="date"
          value={state.endedAt}
          onChange={event => onChange({ endedAt: event.target.value })}
          className="h-7 min-w-0 flex-1 rounded border border-blue-200 bg-white px-1.5 text-[11px] text-slate-800 outline-none focus:border-blue-400"
        />
        </label>
        {([
          ['board', '整個看板'],
          ['workspace', '整個工作區'],
        ] as Array<[ProjectChangeScope, string]>).map(([scope, label]) => (
          <button
            key={scope}
            type="button"
            onClick={() => onChange({ scope })}
            className={`h-7 rounded border text-[11px] font-semibold ${
              state.scope === scope
                ? 'border-blue-400 bg-white text-blue-700 ring-1 ring-blue-100'
                : 'border-blue-100 bg-white/70 text-slate-600 hover:bg-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={`mt-1.5 grid gap-1.5 ${state.status === 'ready' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          disabled={disabled || state.status === 'loading'}
          onClick={onPreview}
          className="inline-flex h-7 min-w-0 items-center justify-center gap-1 rounded-md bg-blue-600 px-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-200"
        >
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-white/20 px-0.5 text-[10px]">2</span>
          {state.status === 'loading' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          整理專案變化
        </button>
        {state.status === 'ready' ? (
          <button
            type="button"
            onClick={onInsert}
            className="inline-flex h-7 min-w-0 items-center justify-center gap-1 rounded-md bg-slate-900 px-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
          >
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-white/15 px-0.5 text-[10px]">3</span>
            <Plus size={12} />
            插入紀錄並開始撰寫
          </button>
        ) : null}
      </div>
      {state.message ? (
        <div className={`mt-1.5 rounded border px-1.5 py-1 text-[10px] leading-4 ${
          state.status === 'error'
            ? 'border-red-200 bg-red-50 text-red-700'
            : state.status === 'empty'
              ? 'border-slate-200 bg-white text-slate-500'
              : 'border-blue-100 bg-white text-blue-700'
        }`}>
          {state.message}
        </div>
      ) : null}
      {state.previewContent ? (
        <div className="mt-1.5 max-h-36 overflow-auto whitespace-pre-wrap rounded border border-blue-100 bg-white p-1.5 text-[10px] leading-4 text-slate-700">
          {state.previewContent}
        </div>
      ) : null}
    </section>
  );
};

const RecordListItem: React.FC<{ record: EditableKnowledgeRecord; onOpen: () => void }> = ({ record, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="block w-full rounded-md border border-slate-200 bg-white p-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
  >
    <div className="mb-1 flex items-center justify-between gap-2">
      <span className="truncate text-sm font-semibold text-slate-800">{record.title}</span>
      <span className="shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500">
        {statusLabel(record.status)}
      </span>
    </div>
    <div className="flex items-center gap-2 text-[11px] text-slate-500">
      <span>{recordTypeLabel(record.type)}</span>
      <span>{visibilityLabel(record.visibility)}</span>
      <span>{record.taskLinks.length} 任務</span>
    </div>
  </button>
);

const RecordSidebar: React.FC = () => {
  const user = useAuthStore(state => state.user);
  const isPanelOpen = useRecordStore(state => state.isPanelOpen);
  const nodes = useWbsStore(state => isPanelOpen ? state.nodes : null);
  const boardMembers = useMemberStore(state => state.boardMembers);
  const tags = useTagStore(state => state.tags);
  const activeWorkspaceId = useBoardStore(s => s.activeWorkspaceId);
  const activeBoardId = useBoardStore(s => s.activeBoardId);
  const guardRecordDraft = useRecordDraftGuard();
  const { canDiscard: canDiscardMeetingDraft, discard: discardMeetingDraft } = useMeetingDraftDiscard();
  const { isMeetingRecordUnavailable } = useMeetingRecordAvailability();
  const [sidebarWidth, setSidebarWidth] = React.useState(readRecordSidebarWidth);
  const [isResizing, setIsResizing] = React.useState(false);
  const [isLinkedTasksOpen, setIsLinkedTasksOpen] = React.useState(false);
  const [isProjectImportExpanded, setIsProjectImportExpanded] = React.useState(false);
  const [projectChangeImport, setProjectChangeImport] = React.useState(createInitialProjectChangeImportState);
  const projectChangePreviewGateRef = React.useRef<ProjectChangePreviewRequestGate | null>(null);
  const sidebarWidthRef = React.useRef(sidebarWidth);
  const resizeCleanupRef = React.useRef<(() => void) | null>(null);
  const composerScrollRef = React.useRef<HTMLDivElement | null>(null);
  const meetingOverflowRef = React.useRef<HTMLDivElement | null>(null);
  const meetingOverflowButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const [isMeetingOverflowOpen, setIsMeetingOverflowOpen] = React.useState(false);
  const [meetingSaveFeedback, setMeetingSaveFeedback] = React.useState<'saving' | 'saved' | 'error' | null>(null);
  const records = useRecordStore(state => state.records);
  const draft = useRecordStore(state => state.draft);
  const recordListLoad = useRecordStore(state => state.recordListLoad);
  const loadRecords = useRecordStore(state => state.loadRecords);
  const saving = useRecordStore(state => state.saving);
  const error = useRecordStore(state => state.error);
  const isPanelCollapsed = useRecordStore(state => state.isPanelCollapsed);
  const isMeetingMode = useRecordStore(state => state.isMeetingMode);
  const openNewRecord = useRecordStore(state => state.openNewRecord);
  const openExistingRecord = useRecordStore(state => state.openExistingRecord);
  const closePanel = useRecordStore(state => state.closePanel);
  const togglePanelCollapsed = useRecordStore(state => state.togglePanelCollapsed);
  const updateDraft = useRecordStore(state => state.updateDraft);
  const draftSignatureForPreview = getRecordDraftSignature(draft);
  const authContextIdForPreview = user && 'authContextId' in user && typeof user.authContextId === 'string'
    ? user.authContextId
    : null;
  const meetingReviewScope = {
    accountId: user?.uid ?? null,
    authContextId: authContextIdForPreview,
    workspaceId: activeWorkspaceId,
    boardId: activeBoardId,
    recordId: draft?.id ?? null,
    captureId: meetingCaptureIdForDraft(draft),
  };
  const meetingReviewScopeIdentity = meetingReviewScopeKey({ ...meetingReviewScope, scopeGeneration: 0 });
  const meetingReviewScopeGenerationRef = React.useRef({ key: meetingReviewScopeIdentity, generation: 0 });
  if (meetingReviewScopeGenerationRef.current.key !== meetingReviewScopeIdentity) {
    meetingReviewScopeGenerationRef.current = {
      key: meetingReviewScopeIdentity,
      generation: meetingReviewScopeGenerationRef.current.generation + 1,
    };
  }
  const meetingReviewScopeGeneration = meetingReviewScopeGenerationRef.current.generation;
  const readCurrentMeetingReviewBinding = (): CurrentMeetingReviewBinding => {
    const currentDraft = useRecordStore.getState().draft;
    const currentUser = useAuthStore.getState().user;
    const currentAuthContextId = currentUser && 'authContextId' in currentUser && typeof currentUser.authContextId === 'string'
      ? currentUser.authContextId
      : null;
    const board = useBoardStore.getState();
    const currentScope = {
      accountId: currentUser?.uid ?? null,
      authContextId: currentAuthContextId,
      workspaceId: board.activeWorkspaceId,
      boardId: board.activeBoardId,
      recordId: currentDraft?.id ?? null,
      captureId: meetingCaptureIdForDraft(currentDraft),
    };
    const currentIdentity = meetingReviewScopeKey({ ...currentScope, scopeGeneration: 0 });
    return {
      ...currentScope,
      scopeGeneration: meetingReviewScopeGenerationRef.current.key === currentIdentity
        ? meetingReviewScopeGenerationRef.current.generation
        : -1,
      draftSignature: getRecordDraftSignature(currentDraft) ?? '',
    };
  };
  const meetingRecordingScope = {
    accountId: user?.uid ?? null, authContextId: authContextIdForPreview,
    tenantId: activeWorkspaceId, projectId: activeBoardId,
    recordId: draft?.id ?? null, captureId: meetingCaptureIdForDraft(draft),
  };
  const readCurrentMeetingRecordingScope = () => {
    const current = readCurrentMeetingReviewBinding();
    return {
      accountId: current.accountId, authContextId: current.authContextId,
      tenantId: current.workspaceId, projectId: current.boardId,
      recordId: current.recordId, captureId: current.captureId,
    };
  };
  const projectChangePreviewSource = React.useMemo<ProjectChangePreviewSource>(() => ({
    draftId: draft?.id ?? null,
    draftSignature: draftSignatureForPreview,
    accountId: user?.uid ?? null,
    authContextId: authContextIdForPreview,
    workspaceId: activeWorkspaceId,
    boardId: activeBoardId,
  }), [
    draft?.id,
    draftSignatureForPreview,
    user?.uid,
    authContextIdForPreview,
    activeWorkspaceId,
    activeBoardId,
  ]);
  if (!projectChangePreviewGateRef.current) {
    projectChangePreviewGateRef.current = new ProjectChangePreviewRequestGate(projectChangePreviewSource);
  }
  const readCurrentProjectChangePreviewSource = (): ProjectChangePreviewSource => {
    const currentDraft = useRecordStore.getState().draft;
    const currentUser = useAuthStore.getState().user;
    const currentAuthContextId = currentUser && 'authContextId' in currentUser && typeof currentUser.authContextId === 'string'
      ? currentUser.authContextId
      : null;
    const board = useBoardStore.getState();
    return {
      draftId: currentDraft?.id ?? null,
      draftSignature: getRecordDraftSignature(currentDraft),
      accountId: currentUser?.uid ?? null,
      authContextId: currentAuthContextId,
      workspaceId: board.activeWorkspaceId,
      boardId: board.activeBoardId,
    };
  };
  const handleMeetingReviewApplied = React.useCallback((
    reviewRevision: number,
    acceptedTaskIds: string[],
    manuallyResolvedTaskIds: string[],
    binding: MeetingReviewCallbackBinding,
  ) => {
    if (!matchesMeetingReviewCallbackBinding(binding, readCurrentMeetingReviewBinding())) return;
    const currentDraft = useRecordStore.getState().draft;
    if (!currentDraft || currentDraft.type !== 'meeting') return;
    const currentResolution = currentDraft.metadata?.meetingTaskResolution;
    const resolution = currentResolution && typeof currentResolution === 'object' && !Array.isArray(currentResolution)
      ? currentResolution as Record<string, unknown>
      : {};
    const currentRevision = typeof resolution.reviewRevision === 'number' ? resolution.reviewRevision : undefined;
    const previousAutoLinkSet = Array.isArray(resolution.autoLinkSet)
      ? resolution.autoLinkSet.filter((item): item is string => typeof item === 'string')
      : [];
    const previousManualLinkSet = Array.isArray(resolution.manualLinkSet)
      ? resolution.manualLinkSet.filter((item): item is string => typeof item === 'string')
      : [];
    const previousResolutionLinkSet = Array.isArray(resolution.resolutionLinkSet)
      ? resolution.resolutionLinkSet.filter((item): item is string => typeof item === 'string')
      : [];
    const nextResolution = reconcileMeetingResolutionTaskLinks(
      currentDraft.taskLinks,
      acceptedTaskIds,
      manuallyResolvedTaskIds,
      previousAutoLinkSet,
      previousResolutionLinkSet,
    );
    const { taskLinks: nextTaskLinks, autoLinkSet: nextAutoLinkSet, manualLinkSet: nextManualLinkSet, resolutionLinkSet: nextResolutionLinkSet } = nextResolution;
    const sameLinks = currentDraft.taskLinks.length === nextTaskLinks.length
      && currentDraft.taskLinks.every((link, index) => link.nodeId === nextTaskLinks[index]?.nodeId && link.role === nextTaskLinks[index]?.role);
    const sameIds = (left: string[], right: string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
    if (currentRevision === reviewRevision
      && sameLinks
      && sameIds(previousAutoLinkSet, nextAutoLinkSet)
      && sameIds(previousManualLinkSet, nextManualLinkSet)
      && sameIds(previousResolutionLinkSet, nextResolutionLinkSet)) return;
    updateDraft({
      taskLinks: nextTaskLinks,
      metadata: {
        ...(currentDraft.metadata ?? {}),
        meetingTaskResolution: {
          ...resolution,
          reviewRevision,
          autoLinkSet: nextAutoLinkSet,
          manualLinkSet: nextManualLinkSet,
          resolutionLinkSet: nextResolutionLinkSet,
        },
      },
    });
  }, [updateDraft]);
  const contentCursorOffset = useRecordStore(state => state.contentCursorOffset);
  const setContentCursorOffset = useRecordStore(state => state.setContentCursorOffset);
  const meetingActivities = useRecordStore(state => state.meetingActivities);
  const meetingSynthesisStatus = useRecordStore(state => state.meetingSynthesisStatus);
  const meetingSynthesisError = useRecordStore(state => state.meetingSynthesisError);
  const meetingSynthesisWarnings = useRecordStore(state => state.meetingSynthesisWarnings);
  const meetingSynthesisProvider = useRecordStore(state => state.meetingSynthesisProvider);
  const lastSaveFeedback = useRecordStore(state => state.lastSaveFeedback);
  const meetingDraftRecovery = useRecordStore(state => state.meetingDraftRecovery);
  const draftBaselineSignature = useRecordStore(state => state.draftBaselineSignature);
  const draftEditorSession = useRecordStore(state => state.draftEditorSession);
  const contentFocusRequestId = useRecordStore(state => state.contentFocusRequestId);
  const contentFocusPending = useRecordStore(state => state.contentFocusPending);
  const meetingProjectImportStatus = useRecordStore(state => state.meetingProjectImportStatus);
  const meetingProjectImportMessage = useRecordStore(state => state.meetingProjectImportMessage);
  const requestContentFocus = useRecordStore(state => state.requestContentFocus);
  const consumeContentFocus = useRecordStore(state => state.consumeContentFocus);
  const importMeetingProjectChanges = useRecordStore(state => state.importMeetingProjectChanges);
  const setDraftTaskRole = useRecordStore(state => state.setDraftTaskRole);
  const enterTaskSelectionMode = useRecordStore(state => state.enterTaskSelectionMode);
  const synthesizeMeetingDraft = useRecordStore(state => state.synthesizeMeetingDraft);
  const saveDraft = useRecordStore(state => state.saveDraft);
  const archiveRecord = useRecordStore(state => state.archiveRecord);
  const recordScopeKey = activeWorkspaceId && activeBoardId ? createRecordScopeKey(activeWorkspaceId, activeBoardId) : null;
  const recordsLoading = recordListLoad.status === 'loading' && recordListLoad.scopeKey === recordScopeKey;
  const recordsLoadError = recordListLoad.status === 'error' && recordListLoad.scopeKey === recordScopeKey
    ? recordListLoad.error
    : null;
  const scopedRecords = React.useMemo(
    () => recordScopeKey && recordListLoad.scopeKey === recordScopeKey ? records : [],
    [recordListLoad.scopeKey, recordScopeKey, records],
  );
  const meetingSynthesisTrace = getMeetingSynthesisTrace(draft?.metadata);
  const meetingSynthesisUsedRules = isRuleBasedSynthesisProvider(meetingSynthesisProvider);
  const activitySummaryResolvers = React.useMemo(() => ({
    memberNameById: new Map(
      boardMembers.flatMap(member => {
        const name = member.profile?.displayName || member.profile?.email;
        return name ? [[member.userId, name] as const] : [];
      }),
    ),
    tagNameById: new Map(tags.map(tag => [tag.id, tag.name] as const)),
  }), [boardMembers, tags]);

  React.useEffect(() => {
    const handleOpenRecord = (event: Event) => {
      const detail = (event as CustomEvent<{ recordId?: string }>).detail;
      const record = scopedRecords.find(item => item.id === detail?.recordId);
      if (record?.type === 'meeting' && isMeetingRecordUnavailable) return;
      if (record) {
        void guardRecordDraft(() => openExistingRecord(record), {
          title: '開啟另一筆紀錄？',
          message: '開啟另一筆紀錄會替換目前編輯中的草稿；若目前紀錄尚未儲存，請先決定是否存草稿。',
        });
      }
    };
    document.addEventListener('open-knowledge-record', handleOpenRecord);
    return () => document.removeEventListener('open-knowledge-record', handleOpenRecord);
  }, [guardRecordDraft, isMeetingRecordUnavailable, openExistingRecord, scopedRecords]);

  React.useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  React.useEffect(() => {
    const handleViewportResize = () => {
      setSidebarWidth(previousWidth => {
        const nextWidth = clampRecordSidebarWidth(previousWidth);
        sidebarWidthRef.current = nextWidth;
        persistRecordSidebarWidth(nextWidth);
        return nextWidth;
      });
    };

    window.addEventListener('resize', handleViewportResize);
    return () => window.removeEventListener('resize', handleViewportResize);
  }, []);

  React.useEffect(() => {
    if (!isMeetingOverflowOpen) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && meetingOverflowRef.current?.contains(event.target)) return;
      setIsMeetingOverflowOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMeetingOverflowOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMeetingOverflowOpen]);

  React.useEffect(() => () => resizeCleanupRef.current?.(), []);

  React.useEffect(() => {
    if (!meetingSaveFeedback || meetingSaveFeedback === 'saving') return undefined;
    const timeoutId = window.setTimeout(() => setMeetingSaveFeedback(null), 2200);
    return () => window.clearTimeout(timeoutId);
  }, [meetingSaveFeedback]);

  React.useEffect(() => {
    setMeetingSaveFeedback(null);
    setProjectChangeImport(createInitialProjectChangeImportState());
    setIsProjectImportExpanded(false);
    setIsLinkedTasksOpen(false);
    window.requestAnimationFrame(() => composerScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' }));
  }, [draft?.id]);

  React.useEffect(() => {
    const gate = projectChangePreviewGateRef.current;
    if (!gate) return;
    const transition = gate.reconcileSource(projectChangePreviewSource, projectChangeImport);
    if (transition.changed) setProjectChangeImport(transition.state);
  }, [projectChangePreviewSource, projectChangeImport]);

  const draftIsDirty = Boolean(draft && getRecordDraftSignature(draft) !== draftBaselineSignature);
  const maintenance = usePausedDraft(draftEditorSession, draftIsDirty);
  if (!nodes || (isMeetingMode && isMeetingRecordUnavailable)) return null;

  const composerVariant = getRecordComposerVariant(draft, isMeetingMode);
  const isLiveMeeting = composerVariant === 'live-meeting';
  const isWorkLog = composerVariant === 'work-log';
  const meetingTaskResolutionCaptureId = isLiveMeeting ? meetingCaptureIdForDraft(draft) : null;
  const selectedLinks = draft?.taskLinks || [];
  const isSynthesizing = meetingSynthesisStatus === 'synthesizing';
  const isMeetingWorkflow = draft?.type === 'meeting';
  const meetingActionState = getMeetingRecordActionState({
    draft,
    activeWorkspaceId,
    activeBoardId,
    saving,
    meetingSynthesisStatus,
    meetingSynthesisError,
    meetingActivityCount: meetingActivities.length,
    draftBaselineSignature,
    lastSaveFeedback,
  });
  const meetingWorkflowSteps = getMeetingWorkflowStepActions(meetingActionState);
  const meetingRecoveryStatus = meetingDraftRecovery.cloudStatus === 'conflict'
    ? '雲端版本有衝突，請選擇保留本機或使用雲端'
    : meetingDraftRecovery.cloudStatus === 'error'
      ? String(meetingDraftRecovery.localStatus) === 'saved' || String(meetingDraftRecovery.localStatus) === 'degraded'
        ? '本機已保存，雲端稍後重試'
        : '本機保存狀態待確認'
      : meetingDraftRecovery.cloudStatus === 'paused'
        ? '本機已保存，雲端暫停 checkpoint'
        : meetingDraftRecovery.cloudStatus === 'saving'
          ? '本機已保存，雲端保存中…'
          : String(meetingDraftRecovery.localStatus) === 'saving'
            ? '本機保存中…'
            : String(meetingDraftRecovery.localStatus) === 'degraded'
              ? '本機部分保存，請保留此分頁'
            : String(meetingDraftRecovery.localStatus) === 'error'
                ? '本機保存失敗，請勿關閉此分頁'
                : '';
  const shouldShowMeetingRecoveryStatus = Boolean(meetingRecoveryStatus);
  const visibleRecords = isMeetingRecordUnavailable
    ? scopedRecords.filter(record => record.type !== 'meeting')
    : scopedRecords;
  const isPublished = isMeetingWorkflow
    ? meetingActionState.isPublished
    : Boolean(
      draft?.status === 'published' ||
      draft?.id &&
      lastSaveFeedback?.recordId === draft.id &&
      lastSaveFeedback.status === 'published'
    );
  const hasSavedDraftRecord = Boolean(
    draft?.id &&
    (scopedRecords.some(record => record.id === draft.id) || lastSaveFeedback?.recordId === draft.id)
  );
  const publishedAt = lastSaveFeedback?.savedAt ? dayjs(lastSaveFeedback.savedAt).format('HH:mm') : '';
  const canSave = !maintenance.paused && (isMeetingWorkflow
    ? meetingActionState.canSaveDraft
    : Boolean(activeWorkspaceId && activeBoardId && draft && draft.title.trim()));
  const canPublish = !maintenance.paused && Boolean(
    isMeetingWorkflow
      ? meetingActionState.canPublish
      : activeWorkspaceId &&
        activeBoardId &&
        draft &&
        draft.title.trim() &&
        draft.content.trim() &&
        !isPublished
  );
  const publishLabel = isMeetingWorkflow
    ? isPublished
      ? '已發布'
      : '發布會議紀錄'
    : isPublished
      ? '已發布'
      : draft?.type === 'work_log'
        ? '發布工作紀錄'
        : '發布會議紀錄';
  const canUseProjectChangeImport = Boolean(draft && !isPublished && (isLiveMeeting || isWorkLog));
  const shouldShowProjectChangeImport = Boolean(canUseProjectChangeImport && isProjectImportExpanded);
  const sidebarRecordTitle = draft ? recordTypeLabel(draft.type) : '紀錄';
  const isMeetingSidebar = draft?.type === 'meeting';
  const meetingReservationTotal = isMeetingSidebar
    ? Object.values(getMeetingTaskReservations(draft.metadata)?.values ?? {}).reduce((total, value) => total + value, 0)
    : 0;
  const projectImportStepEnabled = canUseProjectChangeImport && !saving && !isSynthesizing;
  const contentMinHeightClass = draft?.type === 'meeting' ? 'min-h-[220px]' : 'min-h-[150px]';
  const projectImportStatusLabel = getProjectImportStepStatusLabel(
    projectChangeImport.status,
    projectChangeImport.stepState,
    isProjectImportExpanded,
    projectChangeImport.eventCount,
  );
  const meetingWorkflowStepsForDisplay: MeetingWorkflowArrowStepItem[] = meetingWorkflowSteps.map(step =>
    maintenance.paused && step.command !== 'focusContent' ? { ...step, enabled: false } : step);
  const projectImportWorkLogStep: WorkLogWorkflowStep = {
    id: 'project_import',
    label: '匯入',
    hint: projectImportStatusLabel,
    enabled: projectImportStepEnabled,
    complete: projectChangeImport.stepState === 'inserted' || projectChangeImport.stepState === 'skipped',
    current: isProjectImportExpanded || projectChangeImport.status === 'loading',
    title: getProjectImportStepTitle(
      projectChangeImport.status,
      projectChangeImport.stepState,
      isProjectImportExpanded,
      projectChangeImport.eventCount,
    ),
    icon: projectChangeImport.status === 'loading'
      ? <Loader2 size={12} className="animate-spin" />
      : projectChangeImport.stepState === 'inserted'
        ? <CheckCircle2 size={12} />
        : <FileText size={12} />,
    onClick: () => setIsProjectImportExpanded(value => !value),
    optional: true,
  };

  const handleSave = async (status: KnowledgeRecordStatus) => {
    await saveDraft({ nodes, status });
  };

  const showDraftSaveResult = (saved: boolean) => {
    const current = useRecordStore.getState();
    if (current.draft?.id !== draft?.id || current.saving) return;
    setMeetingSaveFeedback(saved ? 'saved' : current.error ? 'error' : null);
  };

  const handleMeetingSaveDraft = async () => {
    setIsMeetingOverflowOpen(false);
    setMeetingSaveFeedback('saving');
    const saved = await saveDraft({ nodes, status: 'draft' });
    showDraftSaveResult(Boolean(saved));
  };

  const handleEnsureMeetingSaved = async () => {
    if (!draft || draft.type !== 'meeting') return null;
    if (draft.id && scopedRecords.some(record => record.id === draft.id)) return draft.id;
    setMeetingSaveFeedback('saving');
    const saved = await saveDraft({ nodes, status: 'draft' });
    showDraftSaveResult(Boolean(saved));
    return saved?.id ?? null;
  };

  const handleMeetingCaptureStarted = (captureId: string) => {
    const currentDraft = useRecordStore.getState().draft;
    if (!currentDraft || currentDraft.type !== 'meeting' || currentDraft.id !== draft?.id) return;
    const currentResolution = currentDraft.metadata?.meetingTaskResolution;
    updateDraft({
      metadata: {
        ...(currentDraft.metadata ?? {}),
        meetingTaskResolution: {
          ...(currentResolution && typeof currentResolution === 'object' && !Array.isArray(currentResolution) ? currentResolution : {}),
          captureId,
          contractVersion: 'dev-123.v1',
          reviewRevision: 0,
        },
      },
    });
  };

  const handleMeetingSaveAndExit = async () => {
    setIsMeetingOverflowOpen(false);
    if (isPublished) {
      setMeetingSaveFeedback(null);
      closePanel();
      return;
    }

    setMeetingSaveFeedback('saving');
    const saved = await saveDraft({ nodes, status: 'draft' });
    if (!saved) {
      showDraftSaveResult(false);
      return;
    }

    setMeetingSaveFeedback(null);
    closePanel();
  };

  const handleSynthesizeMeetingDraft = async () => {
    await synthesizeMeetingDraft(nodes);
  };

  const handleGuardedNewMeetingRecord = () => {
    void guardRecordDraft(() => openNewRecord('meeting'), {
      title: '新增會後會議紀錄？',
      message: '新增會後會議紀錄會開啟新的草稿；若目前紀錄尚未儲存，請先決定是否存草稿。',
    });
  };

  const handleGuardedClosePanel = () => {
    void guardRecordDraft(() => closePanel(), {
      title: '離開紀錄？',
      message: '離開紀錄會關閉目前編輯中的紀錄；若尚未儲存，請先決定是否存草稿。',
    });
  };

  const handleGuardedOpenExistingRecord = (record: EditableKnowledgeRecord) => {
    void guardRecordDraft(() => openExistingRecord(record), {
      title: '開啟另一筆紀錄？',
      message: '開啟另一筆紀錄會替換目前編輯中的草稿；若目前紀錄尚未儲存，請先決定是否存草稿。',
    });
  };

  const handleMeetingDiscard = () => {
    setIsMeetingOverflowOpen(false);
    void discardMeetingDraft().then(discarded => {
      if (discarded) return;
      window.requestAnimationFrame(() => meetingOverflowButtonRef.current?.focus());
    });
  };

  const handleProjectChangePreview = async () => {
    const gate = projectChangePreviewGateRef.current;
    if (!gate) return;
    const requestId = gate.begin(projectChangePreviewSource);
    const requestSourceKey = projectChangePreviewSourceKey(projectChangePreviewSource);
    const workspaceId = activeWorkspaceId;
    const boardId = activeBoardId;
    const sourceDraft = draft;
    const isCurrentRequest = () => gate.isCurrent(requestId, readCurrentProjectChangePreviewSource());

    if (!workspaceId || !sourceDraft) {
      setProjectChangeImport(state => ({
        ...state,
        status: 'error',
        message: '請先選擇工作區並建立紀錄。',
      }));
      return;
    }
    const startedAt = dayjs(projectChangeImport.startedAt).startOf('day').valueOf();
    const endedAt = dayjs(projectChangeImport.endedAt).endOf('day').valueOf();
    if (!dayjs(projectChangeImport.startedAt).isValid() || !dayjs(projectChangeImport.endedAt).isValid() || startedAt > endedAt) {
      setProjectChangeImport(state => ({
        ...state,
        status: 'error',
        message: '請確認時間範圍，起始日期不可晚於結束日期。',
      }));
      return;
    }

    setProjectChangeImport(state => ({
      ...state,
      status: 'loading',
      stepState: 'pending',
      previewContent: '',
      eventCount: 0,
      message: '正在整理指定範圍內的專案變化。',
      sourceKey: requestSourceKey,
    }));

    try {
      const events = await withProjectChangeImportTimeout(
        eventLogService.listActivity({
          workspaceId,
          boardId,
          scope: projectChangeImport.scope,
          startedAt,
          endedAt,
          eventTypes: PROJECT_CHANGE_EVENT_TYPES,
        }),
        '讀取專案變化逾時，請確認正式環境連線後重試；也可以縮短日期範圍再整理。',
      );
      if (!isCurrentRequest()) return;

      if (events.length === 0) {
        setProjectChangeImport(state => ({
          ...state,
          status: 'empty',
          previewContent: '',
          eventCount: 0,
          message: '這個時間範圍內沒有可匯入的任務變化。',
          sourceKey: null,
        }));
        return;
      }

      const result = await withProjectChangeImportTimeout(
        synthesizeMeetingRecord(createProjectChangeSynthesisInput(
          sourceDraft.title || '專案變化紀錄',
          events,
          nodes,
          activitySummaryResolvers,
        ), { workspaceId, boardId }),
        '整理專案變化逾時，請稍後重試；也可以縮短日期範圍或先手動撰寫紀錄。',
      );
      if (!isCurrentRequest()) return;
      setProjectChangeImport(state => ({
        ...state,
        status: 'ready',
        previewContent: result.content,
        eventCount: events.length,
        message: `已整理 ${events.length} 筆任務變化。確認後可插入紀錄內容。`,
        sourceKey: requestSourceKey,
      }));
    } catch (error) {
      if (!isCurrentRequest()) return;
      setProjectChangeImport(state => ({
        ...state,
        status: 'error',
        previewContent: '',
        eventCount: 0,
        message: error instanceof Error ? error.message : String(error),
        sourceKey: null,
      }));
    }
  };

  const handleInsertProjectChanges = () => {
    if (!draft || !projectChangeImport.previewContent.trim()
        || !isProjectChangePreviewForCurrentSource(projectChangeImport.sourceKey, readCurrentProjectChangePreviewSource())) return;
    projectChangePreviewGateRef.current?.cancel();
    const projectChangeBlock = wrapProjectChangeImportContent(projectChangeImport.previewContent);
    const nextContent = [draft.content.trim(), projectChangeBlock]
      .filter(Boolean)
      .join('\n\n');
    updateDraft({ content: nextContent });
    setContentCursorOffset(nextContent.length);
    const insertedSource = readCurrentProjectChangePreviewSource();
    projectChangePreviewGateRef.current?.markInserted(insertedSource);
    const insertedSourceKey = projectChangePreviewSourceKey(insertedSource);
    setProjectChangeImport(state => ({
      ...state,
      dismissedDraftId: draft.id ?? null,
      status: 'ready',
      stepState: 'inserted',
      message: `已插入 ${state.eventCount} 筆專案變化整理，請繼續撰寫。`,
      sourceKey: insertedSourceKey,
    }));
    setIsProjectImportExpanded(false);
  };

  const handleSkipProjectChanges = () => {
    projectChangePreviewGateRef.current?.cancel();
    setProjectChangeImport(state => ({
      ...state,
      dismissedDraftId: draft?.id ?? null,
      status: 'idle',
      stepState: 'skipped',
      previewContent: '',
      eventCount: 0,
      message: null,
      sourceKey: null,
    }));
    setIsProjectImportExpanded(false);
  };

  const projectChangeImportPanel = shouldShowProjectChangeImport ? (
    <ProjectChangeImportPanel
      state={projectChangeImport}
      disabled={!activeWorkspaceId || (projectChangeImport.scope === 'board' && !activeBoardId) || saving || isSynthesizing}
      onChange={updates => {
        projectChangePreviewGateRef.current?.cancel();
        setProjectChangeImport(state => ({
          ...state,
          ...updates,
          status: 'idle',
          stepState: 'pending',
          previewContent: '',
          eventCount: 0,
          message: null,
          sourceKey: null,
        }));
      }}
      onPreview={() => void handleProjectChangePreview()}
      onInsert={handleInsertProjectChanges}
      onSkip={handleSkipProjectChanges}
    />
  ) : null;

  const applySidebarWidth = (nextWidth: number, persist = false) => {
    const clampedWidth = clampRecordSidebarWidth(nextWidth);
    sidebarWidthRef.current = clampedWidth;
    setSidebarWidth(clampedWidth);
    if (persist) persistRecordSidebarWidth(clampedWidth);
  };

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isPrimaryPointerActivation(event)) return;
    event.preventDefault();
    event.stopPropagation();
    resizeCleanupRef.current?.();

    const startX = event.clientX;
    const startWidth = sidebarWidthRef.current;
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;

    setIsResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      applySidebarWidth(startWidth + startX - moveEvent.clientX);
    };

    const cleanup = () => {
      setIsResizing(false);
      persistRecordSidebarWidth(sidebarWidthRef.current);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      resizeCleanupRef.current = null;
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    applySidebarWidth(sidebarWidth + (event.key === 'ArrowLeft' ? 24 : -24), true);
  };

  const sidebarResizeStyle = {
    '--record-sidebar-width': `${sidebarWidth}px`,
  } as React.CSSProperties;

  if (isPanelCollapsed) {
    return (
      <aside className={`viewport-bottom fixed inset-x-0 bottom-0 z-30 flex h-12 w-full shrink-0 flex-row items-center justify-between rounded-xl border bg-white px-3 sm:relative sm:inset-auto sm:z-auto sm:h-auto sm:w-[34px] sm:flex-col sm:justify-start sm:px-0 sm:py-3 ${isMeetingSidebar ? 'border-primary-400 shadow-[0_0_12px_4px_rgba(99,102,241,0.75),0_0_28px_10px_rgba(99,102,241,0.48)]' : 'border-slate-200 shadow-sm'}`}>
        <button
          type="button"
          onClick={togglePanelCollapsed}
          data-record-sidebar-expand-toggle
          data-record-sidebar-expand-direction="left"
          aria-label="展開紀錄欄"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
          title="展開紀錄欄"
        >
          <ChevronLeft size={17} />
        </button>
        <div className={`mt-0 flex text-[11px] [writing-mode:horizontal-tb] sm:mt-3 sm:[writing-mode:vertical-rl] ${isMeetingSidebar ? 'font-bold text-primary-700 drop-shadow-[0_0_8px_rgba(99,102,241,1)]' : 'font-medium text-slate-500'}`}>
          {isMeetingSidebar ? '會議進行中...' : sidebarRecordTitle}
        </div>
        {isMeetingSidebar && meetingReservationTotal > 0 ? (
          <div
            className="mt-0 flex items-center gap-1 text-[10px] font-medium text-slate-600 sm:mt-3 sm:flex-col"
            aria-label={`預約合計 ${meetingReservationTotal}`}
            title={`預約合計 ${meetingReservationTotal}`}
            data-meeting-reservation-total={meetingReservationTotal}
          >
            <span className="sm:hidden">預約合計</span>
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-[#f6cd03] px-1 py-px text-[12px] font-semibold leading-none tabular-nums text-black">
              {meetingReservationTotal}
            </span>
          </div>
        ) : null}
        {selectedLinks.length ? (
          <div className="mt-0 rounded-md bg-blue-50 px-1.5 py-1 text-[11px] font-semibold text-blue-600 sm:mt-3">
            {selectedLinks.length}
          </div>
        ) : null}
      </aside>
    );
  }

  return (
    <>
    <aside
      data-record-composer-shell
      className="viewport-bottom fixed inset-x-0 bottom-0 z-30 flex max-h-[48vh] w-full shrink-0 flex-col rounded-xl border border-slate-200 bg-white shadow-2xl sm:relative sm:inset-auto sm:z-auto sm:max-h-none sm:w-[var(--record-sidebar-width)] sm:shadow-sm"
      style={sidebarResizeStyle}
    >
      <div
        role="separator"
        aria-label="調整紀錄欄寬度"
        aria-orientation="vertical"
        aria-valuemin={MIN_RECORD_SIDEBAR_WIDTH}
        aria-valuemax={MAX_RECORD_SIDEBAR_WIDTH}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={handleResizeStart}
        data-record-sidebar-resize-handle="true"
        onKeyDown={handleResizeKeyDown}
        title="拖拉調整紀錄欄寬度；方向鍵也可微調"
        className={`record-sidebar-resize-handle absolute left-0 top-0 z-20 hidden h-full w-3 -translate-x-1/2 cursor-col-resize items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 sm:flex ${
          isResizing ? 'bg-blue-50/80' : 'hover:bg-blue-50/70'
        }`}
      >
        <span className={`h-12 w-0.5 rounded-full ${isResizing ? 'bg-blue-500' : 'bg-slate-300'}`} />
      </div>
      <div data-record-sidebar-header data-record-composer-header className="flex h-11 items-center justify-between border-b border-slate-200 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={togglePanelCollapsed}
            data-record-sidebar-collapse-toggle
            data-record-sidebar-collapse-direction="right"
            aria-label={isLiveMeeting ? '收合會議速記面板' : '收合紀錄面板'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
            title={isLiveMeeting ? '收合會議速記面板' : '收合紀錄面板'}
          >
            <ChevronRight size={16} />
          </button>
          <span data-record-sidebar-title className="truncate text-sm font-semibold text-slate-800">{sidebarRecordTitle}</span>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {isLiveMeeting ? (
            <div ref={meetingOverflowRef} className="relative">
              <button
                type="button"
                data-meeting-draft-overflow
                ref={meetingOverflowButtonRef}
                aria-haspopup="menu"
                aria-expanded={isMeetingOverflowOpen}
                aria-label="會議操作"
                title="會議操作"
                onClick={() => setIsMeetingOverflowOpen(value => !value)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
              >
                <MoreHorizontal size={16} />
              </button>
              {isMeetingOverflowOpen ? (
                <div
                  role="menu"
                  data-meeting-draft-overflow-menu
                  className="absolute right-0 top-full z-30 mt-1 min-w-44 rounded-md border border-slate-200 bg-white p-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-meeting-draft-save
                    disabled={!canSave || saving || isSynthesizing || isPublished}
                    onClick={() => void handleMeetingSaveDraft()}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    title={isPublished ? '已發布的會議紀錄不可再存成草稿' : canSave ? '儲存目前會議內容為草稿，不會發布' : '請先輸入標題'}
                  >
                    {meetingSaveFeedback === 'saving' ? <Loader2 size={13} className="animate-spin" /> : meetingSaveFeedback === 'saved' ? <CheckCircle2 size={13} className="text-emerald-600" /> : <Save size={13} />}
                    {meetingSaveFeedback === 'saving' ? '儲存中…' : meetingSaveFeedback === 'saved' ? '已儲存草稿' : '儲存草稿'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-meeting-draft-save-and-exit
                    disabled={saving || isSynthesizing || (!isPublished && !canSave)}
                    onClick={() => void handleMeetingSaveAndExit()}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    title={isPublished ? '會議紀錄已發布；離開會議面板' : canSave ? '儲存目前會議內容為草稿，成功後離開' : '請先輸入標題'}
                  >
                    <LogOut size={13} />
                    儲存並離開
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    data-meeting-draft-discard
                    disabled={!canDiscardMeetingDraft}
                    onClick={() => {
                      handleMeetingDiscard();
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                    title={canDiscardMeetingDraft ? '刪除尚未正式儲存的會議內容並離開' : '目前沒有可刪除的會議內容'}
                  >
                    <Trash2 size={13} />
                    刪除並離開
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {!isLiveMeeting ? (
            <button
              type="button"
              data-record-composer-close
              onClick={handleGuardedClosePanel}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
              title="離開紀錄；若有未儲存變更會先詢問是否存草稿。"
              aria-label="離開紀錄"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      </div>

      {isLiveMeeting && meetingSaveFeedback ? (
        <div
          role="status"
          data-meeting-save-feedback
          className={`pointer-events-none absolute right-3 top-12 z-40 flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] shadow-sm ${meetingSaveFeedback === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
        >
          {meetingSaveFeedback === 'saving' ? <Loader2 size={11} className="animate-spin" /> : meetingSaveFeedback === 'saved' ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
          {meetingSaveFeedback === 'saving' ? '儲存中…' : meetingSaveFeedback === 'saved' ? '已儲存草稿' : '儲存失敗，請重試'}
        </div>
      ) : null}

      <div ref={composerScrollRef} data-record-composer-scroll-owner className="flex min-h-0 flex-1 flex-col overflow-auto">
        {maintenance.resumed && canSave && !saving && (
          <p role="status" className="px-3 pt-2 text-xs text-primary-700">尚未儲存，現在可以儲存。</p>
        )}
        <section data-record-composer-variant={composerVariant} className="flex min-h-0 flex-1 flex-col border-b border-slate-100 p-3">
          {draft ? (
            <div className="flex min-h-0 flex-1 flex-col space-y-3">
              <RecordContextSummary
                draft={draft}
                typeState={isLiveMeeting ? 'meeting-mode-locked' : 'draft-type-locked'}
              />

              {isMeetingWorkflow ? (
                <div
                  data-record-composer-workflow
                  data-record-composer-actions
                  data-record-workflow-kind="meeting"
                  data-meeting-workflow-card="compact"
                  data-meeting-workflow-context={isLiveMeeting ? 'live' : 'saved-draft'}
                  data-project-change-import-expanded={isProjectImportExpanded ? 'true' : 'false'}
                  className="min-w-0"
                >
                  <MeetingWorkflowArrowStepper
                    steps={meetingWorkflowStepsForDisplay}
                    onSaveDraft={() => handleSave('draft')}
                    onFocusContent={requestContentFocus}
                    onRunAi={() => void handleSynthesizeMeetingDraft()}
                    onPublish={() => handleSave('published')}
                  />
                  {isLiveMeeting && isDev123MeetingTaskResolutionEnabled ? (
                    <>
                      <div className="mt-2">
                        <MeetingRecordingControls
                          tenantId={activeWorkspaceId}
                          projectId={activeBoardId}
                          scope={meetingRecordingScope}
                          readCurrentScope={readCurrentMeetingRecordingScope}
                          initialCaptureId={meetingTaskResolutionCaptureId}
                          onEnsureSaved={handleEnsureMeetingSaved}
                          onCaptureStarted={handleMeetingCaptureStarted}
                        />
                      </div>
                      <MeetingTaskMatchReview
                        captureId={meetingTaskResolutionCaptureId}
                        recordId={draft?.id ?? null}
                        accountId={user?.uid ?? null}
                        authContextId={authContextIdForPreview}
                        workspaceId={activeWorkspaceId}
                        boardId={activeBoardId}
                        scopeGeneration={meetingReviewScopeGeneration}
                        draftSignature={draftSignatureForPreview ?? ''}
                        nodes={nodes}
                        onReviewApplied={handleMeetingReviewApplied}
                      />
                    </>
                  ) : null}
                  {isLiveMeeting && shouldShowMeetingRecoveryStatus ? (
                    <div
                      role="status"
                      aria-live="polite"
                      data-meeting-draft-recovery-status
                      className={cn(
                        'mt-1.5 flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-4',
                        meetingDraftRecovery.cloudStatus === 'conflict' || meetingDraftRecovery.cloudStatus === 'error' || meetingDraftRecovery.localStatus === 'error'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600',
                      )}
                      title={meetingDraftRecovery.message ?? meetingActionState.riskMessage ?? meetingActionState.exitWarning ?? ''}
                    >
                      {meetingDraftRecovery.cloudStatus === 'conflict' || meetingDraftRecovery.cloudStatus === 'error' || meetingDraftRecovery.localStatus === 'error'
                        ? <AlertTriangle size={11} className="shrink-0" />
                        : null}
                      <span className="truncate">
                        {meetingDraftRecovery.cloudStatus === 'saving' || String(meetingDraftRecovery.localStatus) === 'saving'
                          ? <span className="projet-wait" aria-hidden="true" /> : null}
                        {meetingRecoveryStatus}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : isWorkLog ? (
                <WorkLogWorkflowCard
                  projectImportStep={projectImportWorkLogStep}
                  projectImportPanel={projectChangeImportPanel}
                  canSave={canSave}
                  canPublish={canPublish}
                  saving={saving}
                  isSynthesizing={isSynthesizing}
                  isPublished={isPublished}
                  hasSavedDraftRecord={hasSavedDraftRecord}
                  draftIsDirty={draftIsDirty}
                  onSaveDraft={() => handleSave('draft')}
                  onPublish={() => handleSave('published')}
                />
              ) : null}

              <div data-record-composer-meta className="flex flex-1 flex-col space-y-3">
                {draft.type === 'meeting' ? (
                  <>
                    <div data-record-meeting-meta-grid className="grid grid-cols-2 gap-2">
                      <label className="block min-w-0 text-xs font-medium text-slate-500">
                        標題
                        <input
                          data-record-title-input
                          value={draft.title}
                          onChange={event => updateDraft({ title: event.target.value })}
                          className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block min-w-0 text-xs font-medium text-slate-500">
                        紀錄時間
                        <RecordTextDateTimeInput
                          value={draft.occurredAt}
                          onChange={occurredAt => updateDraft({ occurredAt })}
                          dataAttribute="meeting-occurred-at"
                        />
                      </label>
                    </div>
                    <label className="block text-xs font-medium text-slate-500">
                      參與人員
                      <div className="mt-1">
                        <input
                          value={draft.participantsText || ''}
                          onChange={event => updateDraft({ participantsText: event.target.value })}
                          placeholder="例如：PM、RD、QA、供應商"
                          className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                      </div>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="block text-xs font-medium text-slate-500">
                      標題
                      <input
                        data-record-title-input
                        value={draft.title}
                        onChange={event => updateDraft({ title: event.target.value })}
                        className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-medium text-slate-500">
                        開始時間
                        <input
                          type="datetime-local"
                          value={toInputDateTime(draft.startedAt)}
                          onChange={event => updateDraft({ startedAt: fromInputDateTime(event.target.value) })}
                          className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-500">
                        結束時間
                        <input
                          type="datetime-local"
                          value={toInputDateTime(draft.endedAt)}
                          onChange={event => updateDraft({ endedAt: fromInputDateTime(event.target.value) })}
                          className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                      <div className="col-span-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-500">
                        記錄人員：{user?.displayName || user?.email || user?.uid || '目前使用者'}
                      </div>
                    </div>
                  </>
                )}

                <div className={`flex flex-1 flex-col text-xs font-medium text-slate-500 ${contentMinHeightClass}`}>
                  <div data-record-content-header className="flex min-w-0 items-start justify-between gap-2">
                    <span className="shrink-0">內容</span>
                    {isLiveMeeting ? (
                      <MeetingProjectChangeImportControl
                        status={meetingProjectImportStatus}
                        message={meetingProjectImportMessage}
                        disabled={!projectImportStepEnabled}
                        onImport={() => void importMeetingProjectChanges({ nodes })}
                        onCustomImport={(startedAt, endedAt) => void importMeetingProjectChanges({ mode: 'custom', startedAt, endedAt, nodes })}
                      />
                    ) : null}
                  </div>
                  <label className="flex min-h-0 flex-1 flex-col">
                    <RecordContentEditor
                      key={draftEditorSession}
                      value={draft.content}
                      nodes={nodes}
                      cursorOffset={contentCursorOffset}
                      onChange={content => updateDraft({ content })}
                      onCursorOffsetChange={setContentCursorOffset}
                      focusRequestId={contentFocusRequestId}
                      focusPending={contentFocusPending}
                      onFocusConsumed={consumeContentFocus}
                      placeholder="記錄討論、決議、進度、風險、待追蹤事項..."
                      editorClassName={`${contentMinHeightClass} flex-1`}
                      editorContainerClassName={`flex ${contentMinHeightClass} flex-1 flex-col`}
                    />
                  </label>
                </div>
              </div>

              {isMeetingWorkflow && meetingSynthesisStatus !== 'idle' ? (
                <div
                  data-meeting-synthesis-status={meetingSynthesisStatus}
                  role={meetingSynthesisStatus === 'error' ? 'alert' : 'status'}
                  data-meeting-synthesis-provider={meetingSynthesisProvider ?? undefined}
                  data-meeting-synthesis-contract={meetingSynthesisTrace?.contractVersion}
                  data-meeting-synthesis-function={meetingSynthesisTrace?.functionVersion}
                  data-meeting-synthesis-run-id={meetingSynthesisTrace?.runId}
                  data-meeting-synthesis-model={meetingSynthesisTrace?.model}
                  data-meeting-synthesis-quality={meetingSynthesisTrace?.quality?.passed === true ? 'passed' : undefined}
                  className={`rounded-md border px-3 py-2 text-xs leading-5 ${
                  isPublished
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : meetingSynthesisStatus === 'error'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : meetingSynthesisStatus === 'ready'
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {isPublished ? <CheckCircle2 size={14} /> : <Sparkles size={14} />}
                    {isPublished
                      ? `會議紀錄已發布 ${publishedAt}`
                      : meetingSynthesisStatus === 'synthesizing'
                        ? 'AI整理中'
                        : meetingSynthesisStatus === 'ready'
                          ? meetingSynthesisUsedRules
                             ? '規則整理完成，請確認後發布'
                             : 'AI整理完成，請確認後發布'
                        : meetingSynthesisStatus === 'error'
                          ? 'AI整理未完成'
                            : 'AI整理是建議動作，可跳過'}
                  </div>
                  <div className="mt-1">
                    {isPublished
                      ? '已儲存為正式紀錄，可在紀錄庫與任務相關紀錄中查找。'
                      : meetingSynthesisStatus === 'ready'
                        ? meetingSynthesisUsedRules
                          ? '草稿來源：規則整理。請確認結論、決議、待辦與阻塞。'
                          : '草稿來源：AI 整理。請確認結論、決議、待辦與阻塞。'
                      : meetingSynthesisStatus === 'error'
                          ? meetingSynthesisError
                          : '直接發布會保存目前編輯器內容；若要整理任務變更，請先按 AI整理或手動寫入內容。'}
                  </div>
                  {meetingSynthesisWarnings.length ? (
                    <ul className="mt-1 list-disc pl-4">
                      {meetingSynthesisWarnings.slice(0, 2).map(warning => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {!isMeetingMode ? (
                <div data-record-compact-controls className="rounded-md border border-slate-200 bg-white">
                  <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-3">
                    <label data-record-visibility-control className="min-w-0 bg-white px-2.5 py-2">
                      <span className="block text-[10px] font-semibold leading-4 text-slate-400">紀錄分享範圍</span>
                      <select
                        value={draft.visibility}
                        onChange={event => updateDraft({ visibility: event.target.value as KnowledgeRecordVisibility })}
                        className="mt-0.5 h-7 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        aria-label="紀錄分享範圍"
                      >
                        <option value="private">私人</option>
                        <option value="project">專案</option>
                        <option value="tenant">目前工作區</option>
                      </select>
                    </label>
                    {selectedLinks.length ? (
                      <button
                        type="button"
                        data-record-composer-linked-tasks
                        data-record-linked-tasks-toggle
                        aria-expanded={isLinkedTasksOpen}
                        onClick={() => setIsLinkedTasksOpen(value => !value)}
                        className="col-span-2 flex min-w-0 items-center gap-2 bg-white px-2.5 py-2 text-left hover:bg-slate-50 sm:col-span-1"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isLinkedTasksOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          <span className="truncate text-xs font-semibold text-slate-700">關聯任務</span>
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-record-composer-linked-tasks
                        data-record-linked-tasks-empty-action
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => enterTaskSelectionMode()}
                        className="col-span-2 inline-flex min-w-0 items-center justify-center gap-1.5 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:col-span-1"
                        title="從看板選取任務並建立紀錄關聯"
                        aria-label="選取任務"
                      >
                        <Plus size={13} />
                        選取任務
                      </button>
                    )}
                  </div>
                  {selectedLinks.length && isLinkedTasksOpen ? (
                    <div data-record-linked-tasks-list className="border-t border-slate-100">
                      <div className="flex justify-end px-2 py-2">
                        <button
                          type="button"
                          title="從看板選取任務並建立紀錄關聯"
                          onMouseDown={event => event.preventDefault()}
                          onClick={() => enterTaskSelectionMode()}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <Plus size={13} />
                          選取任務
                        </button>
                      </div>
                      <div className="max-h-40 overflow-auto px-2 pb-2">
                        {selectedLinks.map(link => (
                          <div key={`${link.nodeId}-${link.role}`} className="mb-2 flex items-center gap-2 rounded-md bg-slate-50 p-2">
                            <FileText size={13} className="shrink-0 text-slate-400" />
                            <span
                              className="flex min-w-0 flex-1 items-center gap-1 truncate text-xs text-slate-700"
                              data-task-description-hover-trigger="true"
                              data-task-id={link.nodeId}
                            >
                              <span className="truncate">{nodes[link.nodeId]?.title || link.nodeId}</span>
                              <TaskDescriptionIndicator description={nodes[link.nodeId]?.description} />
                            </span>
                            <select
                              value={link.role}
                              onChange={event => setDraftTaskRole(link.nodeId, event.target.value as RecordTaskLinkRole)}
                              className="h-7 rounded-md border border-slate-200 bg-white px-1 text-xs text-slate-700"
                            >
                              {LINK_ROLE_OPTIONS.map(option => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {error ? <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{error}</div> : null}

              {!isMeetingMode ? (
                <div className="flex items-center justify-between gap-2">
                  {draft.id ? (
                    <button
                      type="button"
                      onClick={() => draft.id && archiveRecord(draft.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 px-3 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                      封存
                    </button>
                  ) : <span />}
                  {!isMeetingWorkflow ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canSave || saving || isSynthesizing}
                        onClick={() => handleSave('draft')}
                        title={!canSave ? '請先輸入標題。' : undefined}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300"
                      >
                        <Save size={13} />
                        存草稿
                      </button>
                      <button
                        type="button"
                        disabled={!canPublish || saving || isSynthesizing}
                        onClick={() => handleSave('published')}
                        title={isPublished ? `已於 ${publishedAt} 發布成功。` : !canPublish ? '請先輸入標題與內容。' : '發布。'}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {isPublished ? <CheckCircle2 size={13} /> : <Send size={13} />}
                        {publishLabel}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-slate-200 px-3 py-6 text-center">
              <div className="text-sm font-semibold text-slate-700">先選擇紀錄類型</div>
              <div className="mt-1 text-xs text-slate-500">這裡用來補一筆會後紀錄；個人工作紀錄請用上方全域入口建立。</div>
              <div className="mt-3">
                {!isMeetingRecordUnavailable ? <button
                  type="button"
                  onClick={handleGuardedNewMeetingRecord}
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus size={13} />
                  補一筆會後紀錄
                </button> : null}
              </div>
            </div>
          )}
        </section>

        {composerVariant === 'empty' ? (
          <section data-record-recent-records className="p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-600">最近紀錄</h3>
              {recordsLoading ? <span className="text-[11px] text-slate-400"><span className="projet-wait">載入中</span></span> : null}
            </div>
            {recordsLoadError ? (
              <div role="alert" className="mb-2 flex items-center justify-between gap-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                <span className="truncate">紀錄載入失敗</span>
                {activeWorkspaceId && activeBoardId ? <button type="button" onClick={() => void loadRecords(activeWorkspaceId, activeBoardId)} className="shrink-0 font-semibold underline">重試</button> : null}
              </div>
            ) : null}
            <div className="space-y-2">
              {visibleRecords.map(record => (
                <RecordListItem
                  key={record.id}
                  record={record}
                  onOpen={() => handleGuardedOpenExistingRecord(record)}
                />
              ))}
              {!recordsLoading && !recordsLoadError && visibleRecords.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-400">
                  尚無紀錄
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </aside>
    </>
  );
};

export default RecordSidebar;
