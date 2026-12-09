import assert from 'node:assert/strict';
import test from 'node:test';
import { asDatabaseTimeoutError, KernelError } from '../../../server/errors.js';
import { taskPlacementFailureMessage } from '../../../src/features/taskWorkbench/placementFailure.js';

test('placement diagnostics distinguish lock and statement timeout without relabeling cancellation or unknown commits', () => {
  const lock = asDatabaseTimeoutError({ code: '55P03', message: 'canceling statement due to lock timeout' });
  const statement = asDatabaseTimeoutError(new KernelError('DB_UNAVAILABLE', 'Database operation failed', 503,
    { cause: { code: '57014', message: 'canceling statement due to statement timeout' } }));
  assert.equal(lock.code, 'DB_LOCK_TIMEOUT');
  assert.equal(statement.code, 'DB_STATEMENT_TIMEOUT');
  assert.equal(statement.httpStatus, 503);
  assert.equal(asDatabaseTimeoutError({ code: '57014', message: 'canceling statement due to user request' }).code, 'DB_UNAVAILABLE');
  const unknown = new KernelError('DB_COMMIT_UNKNOWN', 'Commit result is unknown', 503, { cause: { code: '57014' } });
  assert.equal(asDatabaseTimeoutError(unknown), unknown);
  const message = taskPlacementFailureMessage({ code: statement.code, requestId: 'timeout-request-123' }, false);
  assert.match(message, /目的看板資料時逾時/u);
  assert.match(message, /DB_STATEMENT_TIMEOUT.*requestId timeout-request-123/u);
  assert.doesNotMatch(message, /任務已保留在未歸位/u);
});
