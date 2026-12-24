import assert from 'node:assert/strict';
import test from 'node:test';
import type { QuickAuthSnapshot } from '../../../src/features/quickTaskCapture/contract';
import type { QuickAuthContext } from '../../../src/features/quickTaskCapture/model';
import { isQuickSyncAllowed } from '../../../src/features/quickTaskCapture/sync';
import { classifyQuickSyncError, isQuickCaptureWritePaused, isQuickSourceWritePaused, QUICK_SOURCE_WRITE_PAUSED } from '../../../src/features/quickTaskCapture/model';

const auth: QuickAuthSnapshot = {
  accountId: 'local-user-a',
  accessToken: 'http:context-a',
  authEpoch: 3,
  contextRevision: 7,
  contextProjectRef: 'http:https://projed.invalid',
};
const context: QuickAuthContext = {
  key: 'current',
  projectRef: auth.contextProjectRef!,
  accountId: auth.accountId,
  displayLabel: null,
  verifiedAt: 1,
  bindingAllowed: true,
  revision: auth.contextRevision!,
  barrierAt: null,
  sessionId: auth.accessToken,
};

test('quick sync guard accepts the selected HTTP auth snapshot and matching binding', () => {
  assert.equal(isQuickSyncAllowed(auth, auth, context), true);
});

test('quick sync guard rejects another auth module cache, account or context revision', () => {
  assert.equal(isQuickSyncAllowed(null, auth, context), false);
  assert.equal(isQuickSyncAllowed({ ...auth, accountId: 'other' }, auth, context), false);
  assert.equal(isQuickSyncAllowed(auth, auth, { ...context, revision: context.revision + 1 }), false);
});

test('actor changes wait for authenticated owner recovery while other conflicts stay permanent', () => {
  assert.equal(classifyQuickSyncError({ status: 409, code: 'ACTOR_CHANGED' }), 'failed_auth');
  assert.equal(classifyQuickSyncError({ status: 409, code: 'IDEMPOTENCY_CONFLICT' }), 'failed_permanent');
  assert.equal(classifyQuickSyncError({ status: 409, code: 'VERSION_CONFLICT' }), 'failed_permanent');
});

test('the exact source write fence keeps a Quick draft out of automatic retries', () => {
  const error = Object.assign(new Error('PROJED_SOURCE_WRITE_PAUSED'), { code: 'PT503', status: 503 });
  assert.equal(classifyQuickSyncError(error), 'failed_permanent');
});

test('an ordinary 503 or a different database error remains an unknown outcome', () => {
  for (const error of [
    Object.assign(new Error('Service unavailable'), { code: 'PT503', status: 503 }),
    Object.assign(new Error(QUICK_SOURCE_WRITE_PAUSED), { code: '503', status: 503 }),
    Object.assign(new Error(QUICK_SOURCE_WRITE_PAUSED), { code: 'P0001', status: 503 }),
    { code: 'PT503', message: `${QUICK_SOURCE_WRITE_PAUSED} extra`, status: 503 },
    { status: 503 },
  ]) {
    assert.equal(isQuickSourceWritePaused(error), false);
    assert.equal(classifyQuickSyncError(error), 'failed_retryable');
  }
});

test('raw PostgREST errors and durable pause records use the precise marker', () => {
  assert.equal(isQuickSourceWritePaused({ code: 'PT503', message: QUICK_SOURCE_WRITE_PAUSED }), true);
  assert.equal(isQuickCaptureWritePaused({ state: 'failed_permanent', lastErrorCode: QUICK_SOURCE_WRITE_PAUSED }), true);
  assert.equal(isQuickCaptureWritePaused({ state: 'failed_retryable', lastErrorCode: QUICK_SOURCE_WRITE_PAUSED }), false);
  assert.equal(isQuickCaptureWritePaused({ state: 'failed_permanent', lastErrorCode: 'PT503' }), false);
  assert.equal(classifyQuickSyncError(Object.assign(new Error('denied'), { code: '42501', status: 403 })), 'failed_permanent');
});
