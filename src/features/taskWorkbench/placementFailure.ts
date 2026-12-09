const reasons: Record<string, string> = {
  ACCESS_DENIED: '目前帳號無法執行這項歸位操作。',
  ACTOR_CHANGED: '登入狀態已變更。',
  ACTOR_REQUIRED: '登入已失效，請重新登入。',
  DB_BUSY: '歸位服務忙碌中。',
  DB_COMMIT_UNKNOWN: '伺服器未能確認歸位交易的結果。',
  DB_LOCK_TIMEOUT: '等待其他資料更新完成時逾時，請稍後重試。',
  DB_STATEMENT_TIMEOUT: '處理目的看板資料時逾時，請稍後重試。',
  DB_UNAVAILABLE: '資料庫暫時無法完成歸位。',
  DEPENDENCY_UNAVAILABLE: '目前無法連線到歸位服務。',
  DOMAIN_DATA_INVALID: '任務資料或歸位位置未通過驗證。',
  ENDPOINT_UNAVAILABLE: '歸位服務目前無法使用。',
  INVALID_RESPONSE: '歸位服務的回應格式有誤。',
  REQUEST_THROTTLED: '操作過於頻繁，請稍後再試。',
  RESOURCE_NOT_FOUND: '任務或目的看板已無法存取。',
  REVISION_CONFLICT: '任務資料已變更，請重新整理。',
  TASK_PLACEMENT_ARCHIVED: '任務或其子任務已封存，無法歸位。',
  TASK_PLACEMENT_ASSIGNMENTS_INVALID: '任務或子任務的負責人或協作者並非目的看板的有效成員。',
  TASK_PLACEMENT_CLIENT_SYNC_FAILED: '任務已歸位，但畫面未能同步。',
  TASK_PLACEMENT_IDEMPOTENCY_CONFLICT: '歸位操作編號與既有紀錄衝突。',
  TASK_PLACEMENT_IDENTITY_CONFLICT: '目的看板已有相同的任務。',
  TASK_PLACEMENT_LIMIT_EXCEEDED: '每次最多可歸位 200 項任務（含子任務）。',
  TASK_PLACEMENT_NOT_ALLOWED: '目前帳號沒有目的看板的任務搬移權限。',
  TASK_PLACEMENT_RESULT_INVALID: '系統無法讀取歸位結果。',
  TASK_PLACEMENT_SOURCE_UNAVAILABLE: '目前帳號的未歸位清單找不到這項任務。',
  TASK_PLACEMENT_SUBTREE_CHANGED: '任務的子任務結構已變更，請重新整理。',
  TASK_PLACEMENT_TAGS_INVALID: '任務或子任務有標籤在目的工作區無法使用。',
  TASK_PLACEMENT_TARGET_UNAVAILABLE: '目的看板或放置位置已無法存取。',
};

export class TaskPlacementValidationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'TaskPlacementValidationError';
  }
}

export function taskPlacementDiagnostics(error: unknown): { code: string | null; requestId: string | null } {
  if (!error || typeof error !== 'object') return { code: null, requestId: null };
  const { code, requestId } = error as { code?: unknown; requestId?: unknown };
  return {
    code: typeof code === 'string' && /^[A-Z0-9_]{1,128}$/.test(code) ? code : null,
    requestId: typeof requestId === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(requestId) ? requestId : null,
  };
}

export function taskPlacementFailureMessage(error: unknown, retained: boolean): string {
  const { code, requestId } = taskPlacementDiagnostics(error);
  const reason = (code && reasons[code]) || '系統無法完成歸位。';
  const committed = code === 'TASK_PLACEMENT_CLIENT_SYNC_FAILED';
  const location = retained && !committed ? '任務已保留在未歸位。' : '請重新整理以確認任務位置。';
  const diagnostics = [code, requestId && `requestId ${requestId}`].filter(Boolean).join(' · ');
  return `${committed ? '' : '歸位失敗。'}${reason}${location}${diagnostics ? `（${diagnostics}）` : ''}`;
}
