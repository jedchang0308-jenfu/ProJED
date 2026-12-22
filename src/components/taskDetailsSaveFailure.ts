import { HttpApiError } from '../services/httpApi/httpApiClient';

export type TaskDetailsSaveStage = 'fields' | 'notes' | 'task' | 'readback';
export type TaskDetailsSaveFailure = {
  stage: TaskDetailsSaveStage;
  guidance?: string;
  code: string;
  requestId: string | null;
};

const reasons: Readonly<Record<string, string>> = {
  ACCESS_DENIED: '目前沒有修改這項任務的權限。',
  ACTOR_CHANGED: '登入身分已變更，請確認正在使用的帳號。',
  ACTOR_INVALID: '登入已失效，請重新登入。',
  DB_BUSY: '資料庫忙碌中。',
  DB_COMMIT_UNKNOWN: '伺服器未能確認寫入結果。',
  DB_LOCK_TIMEOUT: '資料庫忙碌，等待儲存鎖逾時。',
  DB_STATEMENT_TIMEOUT: '資料庫處理儲存逾時。',
  DB_UNAVAILABLE: '資料庫暫時無法完成儲存。',
  DEPENDENCY_UNAVAILABLE: '目前無法連線到儲存服務。',
  TASK_SAVE_MISMATCH: '雲端回傳內容與本次修改不一致，請核對後重試。',
  DOMAIN_DATA_INVALID: '送出的資料未通過驗證。',
  ENDPOINT_UNAVAILABLE: '儲存服務暫時無法使用。',
  INVALID_RESPONSE: '無法讀取伺服器的儲存結果。',
  NOT_FOUND: '雲端找不到這項任務。',
  PERMISSION_DENIED: '目前沒有修改這項任務的權限。',
  IDENTITY_STATE_UNAVAILABLE: '目前無法確認身分，請保留輸入，稍後再試。',
  SERVICE_MAINTENANCE: '維護期間暫停儲存，請保留目前輸入。',
  SAVE_PENDING: '尚未確認雲端結果，請保留目前輸入。',
  REQUEST_THROTTLED: '操作過於頻繁，請稍後再試。',
  RESOURCE_NOT_FOUND: '雲端找不到這項任務。',
  REVISION_CONFLICT: '雲端資料已被其他操作更新。',
  TASK_DETAILS_READBACK_TIMEOUT: '等候雲端資料逾時。',
  TASK_DETAILS_SAVE_TIMEOUT: '等候儲存逾時，尚未確認雲端結果。',
  '23503': '關聯資料已不存在，請重新載入任務後再試。',
  '23505': '資料與雲端現有內容衝突，請重新載入任務後再試。',
  '55P03': '資料庫忙碌，等待儲存鎖逾時。',
  '57014': '資料庫處理儲存逾時。',
  PGRST116: '雲端未找到可更新的任務，請重新載入後再試。',
};
const saveStageLabels = { fields: '欄位', notes: '備註', task: '任務' };

export function taskDetailsSaveFailure(
  stage: TaskDetailsSaveStage,
  error: unknown,
  fallback = 'TASK_DETAILS_SAVE_FAILED',
): TaskDetailsSaveFailure {
  const details = error && typeof error === 'object' ? error as { code?: unknown; requestId?: unknown } : {};
  const info = error instanceof HttpApiError && error.details && typeof error.details === 'object'
    ? error.details as Record<string, unknown> : {};
  const fieldLabels = new Map([['startDate','開始日期'],['endDate','結束日期'],['assigneeIds','主責'],
    ['collaboratorIds','協作者'],['tagIds','標籤'],['title','任務名稱'],['status','狀態'],['isDurationLocked','固定工期']]);
  const field = typeof info.field === 'string' ? fieldLabels.get(info.field) : undefined;
  const guidance = details.code === 'TASK_SAVE_MISMATCH' && field
    ? '雲端的「' + field + '」與本次修改不一致，請核對後重試。'
    : error instanceof HttpApiError && error.code === 'DOMAIN_DATA_INVALID'
    ? validationGuidance(info.reason, info.field) : undefined;
  return {
    ...(guidance ? { guidance } : {}),
    stage,
    code: typeof details.code === 'string' && /^[a-zA-Z0-9_/-]{1,128}$/.test(details.code) ? details.code : fallback,
    requestId: typeof details.requestId === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(details.requestId) ? details.requestId : null,
  };
}

function validationGuidance(reason: unknown, field: unknown) {
  switch (reason) {
    case 'DATE_FORMAT': return field === 'startDate' ? '請重新選擇開始日期。' : field === 'endDate' ? '請重新選擇結束日期。' : undefined;
    case 'DATE_ORDER': return '開始日期不能晚於結束日期。';
    case 'DURATION_LOCKED': return '固定工期需要開始日期。請先設定日期，或解除固定後再清除。';
    case 'NOT_BOARD_MEMBER': return '所選人員已不在看板中，請重新選擇主責或協作者。';
    default: return undefined;
  }
}

export function describeTaskDetailsSaveFailure({ stage, code, guidance }: TaskDetailsSaveFailure, unconfirmed: boolean): string {
  const reason = Object.prototype.hasOwnProperty.call(reasons, code) ? reasons[code] : '系統未能完成儲存。';
  const result = stage === 'readback' ? '雲端確認失敗'
    : `${saveStageLabels[stage]}${unconfirmed ? '儲存結果待確認' : '同步失敗'}`;
  return `${result}。${guidance ?? reason}`;
}

export function taskDetailsWriteOutcomeUnknown(error: unknown): boolean {
  if (error instanceof HttpApiError) {
    return ['SAVE_PENDING', 'TASK_SAVE_MISMATCH', 'DB_COMMIT_UNKNOWN', 'DEPENDENCY_UNAVAILABLE', 'INVALID_RESPONSE'].includes(error.code)
      || (error.code === 'HTTP_REQUEST_FAILED' && error.status >= 500);
  }
  if (!error || typeof error !== 'object') return false;
  const details = error as { code?: unknown; status?: unknown };
  return typeof details.status === 'number' && details.status >= 500
    || details.code === 'DEPENDENCY_UNAVAILABLE';
}
