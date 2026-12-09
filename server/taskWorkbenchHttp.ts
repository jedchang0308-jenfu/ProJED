import type { IncomingMessage } from 'node:http';

import { runActorTransaction } from './actorTransaction.js';
import type { RuntimeConfig } from './config.js';
import type { RuntimeDatabase } from './db.js';
import type { TrustedSessionActorResolver } from './domainReadHttp.js';
import { asDatabaseTimeoutError, asKernelError, KernelError } from './errors.js';
import { isSameOriginWrite, readJsonBody } from './domainWriteHttp.js';
import { TaskWorkbenchRepository } from './taskWorkbench.js';
import { assertExpectedActor } from './expectedActorHttp.js';

export interface TaskWorkbenchHttpResult {
  readonly matched: boolean;
  readonly status?: number;
  readonly body?: unknown;
}

function errorResult(error: unknown, requestId: string, isPlacement: boolean, started?: number): TaskWorkbenchHttpResult {
  const kernelError = isPlacement ? asDatabaseTimeoutError(error) : asKernelError(error);
  if (isPlacement) {
    console.warn(JSON.stringify({
      event: 'task_placement_failed', requestId, code: kernelError.code, status: kernelError.httpStatus,
      ...(started === undefined ? {} : { durationMs: Math.round(performance.now() - started) }),
    }));
  }
  return {
    matched: true,
    status: kernelError.httpStatus,
    body: {
      error: {
        code: kernelError.code,
        requestId,
        retryable: kernelError.httpStatus === 429 || kernelError.httpStatus >= 500,
      },
    },
  };
}

function taskPath(url: URL): string | null {
  const match = /^\/api\/v1\/task-workbench\/unplaced\/([^/]+)$/u.exec(url.pathname);
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match[1]!);
    return decoded && !decoded.includes('/') && !decoded.includes('\\') ? decoded : null;
  } catch {
    return null;
  }
}

export function createTaskWorkbenchHttpDispatcher(
  config: RuntimeConfig,
  database: RuntimeDatabase,
  resolveActor?: TrustedSessionActorResolver,
  repository = new TaskWorkbenchRepository(),
) {
  return async (request: IncomingMessage, requestId: string): Promise<TaskWorkbenchHttpResult> => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const isList = url.pathname === '/api/v1/task-workbench/unplaced' && request.method === 'GET';
    const isPlace = url.pathname === '/api/v1/task-workbench/placements' && request.method === 'POST';
    const started = isPlace ? performance.now() : undefined;
    const itemId = taskPath(url);
    const isUpsert = itemId !== null && request.method === 'PUT';
    const isDelete = itemId !== null && request.method === 'DELETE';
    const isNamespace = url.pathname === '/api/v1/task-workbench/unplaced'
      || url.pathname === '/api/v1/task-workbench/placements'
      || url.pathname.startsWith('/api/v1/task-workbench/unplaced/');
    if (!isNamespace) return { matched: false };
    if ((!isList && !isPlace && !isUpsert && !isDelete) || url.search !== '') {
      request.resume();
      return { matched: true, status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED', requestId, retryable: false } } };
    }
    if (!resolveActor) {
      request.resume();
      return { matched: true, status: 404, body: { error: { code: 'ENDPOINT_UNAVAILABLE', requestId, retryable: false } } };
    }
    if (!isList && !isSameOriginWrite(request)) {
      request.resume();
      return errorResult(new KernelError('ACCESS_DENIED', 'Task workbench write must be same-origin', 403), requestId, isPlace, started);
    }
    try {
      const actor = await resolveActor(request);
      if (actor.entry !== 'main') {
        request.resume();
        throw new KernelError('ACCESS_DENIED', 'Main Session entry is required', 403);
      }
      assertExpectedActor(request, actor);
      if (isList) {
        const data = await runActorTransaction(database, config, actor, port => repository.list(port), { readOnly: true });
        return { matched: true, status: 200, body: { data } };
      }
      if (isDelete) {
        await runActorTransaction(database, config, actor, port => repository.remove(port, itemId));
        return { matched: true, status: 204 };
      }
      const body = await readJsonBody(request);
      if (isUpsert) {
        if (!Object.hasOwn(body, 'task') || Object.keys(body).some(key => key !== 'task' && key !== 'expectedTask')) {
          throw new KernelError('DOMAIN_DATA_INVALID', 'Unplaced task body is invalid', 400);
        }
        const data = await runActorTransaction(database, config, actor, port => repository.upsert(port, itemId, body.task, body.expectedTask ?? null));
        return { matched: true, status: 200, body: { data } };
      }
      const data = await runActorTransaction(database, config, actor, port => repository.place(port, body));
      console.info(JSON.stringify({ event: 'task_placement_committed', requestId,
        durationMs: Math.round(performance.now() - started!), movedTaskCount: data.movedTaskIds.length }));
      return { matched: true, status: 200, body: { data } };
    } catch (error) {
      return errorResult(error, requestId, isPlace, started);
    }
  };
}
