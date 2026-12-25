import { isHttpBackend } from '../../services/backendMode';
import { HttpApiError } from '../../services/httpApi/httpApiClient';
import { writesPaused } from '../../services/httpApi/serviceAvailability';
import {
  acquireQuickCaptureLease,
  finishQuickCaptureLease,
  listQuickCaptures,
  getQuickAuthContext,
  prepareQuickCapturesForSync,
} from './outbox';
import { classifyQuickSyncError, isQuickSourceWritePaused, QUICK_SOURCE_WRITE_PAUSED, type QuickAuthContext } from './model';
import { createQuickUnplacedTask, type QuickAuthSnapshot } from '../../services/supabase/quickTaskCaptureService';

export type QuickTaskAuthGuard = {
  getQuickAuthSnapshot(): QuickAuthSnapshot | null;
};

export const isQuickSyncAllowed = (
  latest: QuickAuthSnapshot | null,
  auth: QuickAuthSnapshot,
  context: QuickAuthContext | undefined,
) => latest?.accountId === auth.accountId && latest.authEpoch === auth.authEpoch
  && context?.bindingAllowed && context.accountId === auth.accountId
  && context.revision === auth.contextRevision && context.projectRef === auth.contextProjectRef;

const parseRetryAfter = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim()) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.min(15 * 60_000, seconds * 1000));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.min(15 * 60_000, date - Date.now())) : 0;
};

export const flushQuickTaskOutbox = async (
  auth: QuickAuthSnapshot,
  authApi: QuickTaskAuthGuard,
  onProgress?: (captureId: string, state: string) => void,
) => {
  const allowed = async () => {
    const context = await getQuickAuthContext();
    const latest = authApi.getQuickAuthSnapshot();
    return isQuickSyncAllowed(latest, auth, context);
  };
  if (!await allowed()) return false;
  await prepareQuickCapturesForSync(auth.accountId);
  const records = await listQuickCaptures(auth.accountId);
  for (const record of records) {
    if (record.state === 'synced' || record.state === 'failed_permanent') continue;
    if (!await allowed() || (isHttpBackend && writesPaused() && !record.receiptPending)) return false;
    const leased = await acquireQuickCaptureLease(record.captureId, auth.accountId,
      { revision: auth.contextRevision!, projectRef: auth.contextProjectRef!, http: isHttpBackend });
    if (!leased || leased.accountId !== auth.accountId) continue;
    if (!await allowed()) {
      await finishQuickCaptureLease(leased.captureId, leased.leaseId!, 'failed_auth', leased.receiptPending ? 'ACCOUNT_SWITCHED' : 'NOT_DISPATCHED');
      return false;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await createQuickUnplacedTask({ capture: leased, auth, signal: controller.signal });
      const finished = await finishQuickCaptureLease(leased.captureId, leased.leaseId!, 'synced', null, 0, result);
      if (finished?.state === 'synced' && await allowed()) onProgress?.(leased.captureId, 'synced');
    } catch (error) {
      const state = classifyQuickSyncError(error);
      // The server checks the expected actor before creating the task. A local
      // binding change has no request ID and may follow an actual commit.
      const refusedBeforeCreate = isHttpBackend && !leased.receiptPending
        && error instanceof HttpApiError && error.status === 409
        && error.code === 'ACTOR_CHANGED' && !!error.requestId?.trim();
      const writePaused = isQuickSourceWritePaused(error);
      const unavailable = !leased.receiptPending && error instanceof Error && error.message === 'SERVICE_MAINTENANCE';
      const retryAfter = unavailable ? 60000 : parseRetryAfter(error && typeof error === 'object' && 'retryAfter' in error ? (error as { retryAfter?: unknown }).retryAfter : null);
      await finishQuickCaptureLease(
        leased.captureId,
        leased.leaseId!,
        state,
        unavailable ? 'NOT_DISPATCHED' : writePaused ? QUICK_SOURCE_WRITE_PAUSED
          : error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : 'SYNC_FAILED',
        retryAfter, undefined, refusedBeforeCreate,
      );
      if (await allowed()) onProgress?.(leased.captureId, state);
      if (state === 'failed_auth') return true;
      if (writePaused) return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }
  return false;
};
