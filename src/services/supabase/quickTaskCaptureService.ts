import type { QuickCaptureRecord } from '../../features/quickTaskCapture/model';
import type { QuickAuthSnapshot, QuickTaskCreateResult } from '../../features/quickTaskCapture/contract';
import { isHttpBackend } from '../backendMode';
import { httpQuickTaskService } from '../httpApi/backend';

export type { QuickAuthSnapshot, QuickTaskCreateResult } from '../../features/quickTaskCapture/contract';

const parseResult = (value: unknown): QuickTaskCreateResult => {
  if (!value || typeof value !== 'object') throw Object.assign(new Error('INVALID_RECEIPT'), { code: 'INVALID_RECEIPT' });
  const candidate = value as Record<string, unknown>;
  if (candidate.status !== 'committed' || typeof candidate.captureId !== 'string' || typeof candidate.ownerId !== 'string'
    || typeof candidate.titleHash !== 'string' || !/^[a-f0-9]{64}$/u.test(candidate.titleHash)
    || typeof candidate.created !== 'boolean' || !Number.isSafeInteger(candidate.committedAt)
    || Number(candidate.committedAt) <= 0) {
    throw Object.assign(new Error('INVALID_RECEIPT'), { code: 'INVALID_RECEIPT' });
  }
  return candidate as unknown as QuickTaskCreateResult;
};

const sha256Hex = async (value: string) => {
  if (typeof crypto === 'undefined' || !crypto.subtle) throw Object.assign(new Error('CRYPTO_UNAVAILABLE'), { code: 'CRYPTO_UNAVAILABLE' });
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

export const createQuickUnplacedTask = async (input: {
  capture: QuickCaptureRecord;
  auth: QuickAuthSnapshot;
  signal: AbortSignal;
}) => {
  if (isHttpBackend) {
    const result = input.capture.receiptPending
      ? await httpQuickTaskService.readReceipt(input.capture.captureId, input.signal)
      : await httpQuickTaskService.create(input.capture, input.signal);
    if (!result) throw Object.assign(new Error('RECEIPT_PENDING'), { code: 'RECEIPT_PENDING' });
    if (result.captureId !== input.capture.captureId || result.ownerId !== input.auth.accountId
      || result.titleHash !== await sha256Hex(input.capture.title)) {
      throw Object.assign(new Error('INVALID_RECEIPT'), { code: 'INVALID_RECEIPT' });
    }
    return result;
  }
  const env = (import.meta as ImportMeta & {
    env?: { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string };
  }).env;
  const supabaseUrl = env?.VITE_SUPABASE_URL;
  const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) throw Object.assign(new Error('BACKEND_UNSUPPORTED'), { code: 'BACKEND_UNSUPPORTED' });
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/create_quick_unplaced_task_v1`, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${input.auth.accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      p_capture_id: input.capture.captureId,
      p_title: input.capture.title,
      p_workspace_hint: input.capture.workspaceHint,
    }),
    signal: input.signal,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    // RAISE EXCEPTION uses P0001 for every business error. Preserve a typed QT
    // message so the durable outbox can distinguish workspace recovery from
    // permanent conflicts after reload.
    const databaseCode = typeof error.code === 'string' ? error.code : String(response.status);
    const code = databaseCode === 'P0001' && typeof error.message === 'string' && /^QT_[A-Z_]+$/u.test(error.message)
      ? error.message
      : databaseCode;
    throw Object.assign(new Error(typeof error.message === 'string' ? error.message : `RPC_${response.status}`), {
      code,
      status: response.status,
      retryAfter: response.headers.get('Retry-After'),
    });
  }
  const result = parseResult(payload);
  if (result.captureId !== input.capture.captureId || result.ownerId !== input.auth.accountId
    || result.titleHash !== await sha256Hex(input.capture.title)) {
    throw Object.assign(new Error('INVALID_RECEIPT'), { code: 'INVALID_RECEIPT' });
  }
  return result;
};
