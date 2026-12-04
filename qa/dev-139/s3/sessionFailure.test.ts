import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpApiClient, HttpApiError } from '../../../src/services/httpApi/httpApiClient';

const actor = { accountId: 'owner', contextId: 'session-a' };
const failure = (status = 401, code = 'IDENTITY_INVALID') => new Response(JSON.stringify({
  error: { code, requestId: 'server-request' },
}), { status, headers: { 'content-type': 'application/json' } });

test('current session failures notify once across concurrent reads and writes without retrying writes', async () => {
  let fetches = 0;
  const client = new HttpApiClient(async () => { fetches++; return failure(); });
  client.bindExpectedActor(actor);
  const seen: unknown[] = [];
  client.subscribeSessionFailure(expected => { seen.push(expected); client.clearExpectedActor(expected); });
  const results = await Promise.allSettled([
    client.request('/api/v1/tasks'),
    client.request('/api/v1/tasks', { method: 'POST', body: {} }),
  ]);
  assert.equal(results.every(result => result.status === 'rejected'), true);
  assert.deepEqual(seen, [actor]);
  assert.equal(fetches, 2);
  assert.equal(client.getExpectedActor(), null);
});

test('authorization denial, temporary failure, and unbound login failure keep the current session', async () => {
  for (const [status, code, path] of [
    [403, 'IDENTITY_INVALID', '/api/v1/tasks'],
    [404, 'RESOURCE_NOT_FOUND', '/api/v1/tasks'],
    [503, 'DEPENDENCY_UNAVAILABLE', '/api/v1/tasks'],
    [401, 'IDENTITY_INVALID', '/api/v1/session'],
  ] as const) {
    const client = new HttpApiClient(async () => failure(status, code));
    client.bindExpectedActor(actor);
    let notifications = 0;
    client.subscribeSessionFailure(() => { notifications++; });
    await assert.rejects(client.request(path), HttpApiError);
    assert.equal(notifications, 0);
    assert.deepEqual(client.getExpectedActor(), actor);
  }
});

test('a late old-session failure cannot invalidate the new session', async () => {
  let reply!: (response: Response) => void;
  const client = new HttpApiClient(() => new Promise(resolve => { reply = resolve; }));
  client.bindExpectedActor(actor);
  let notifications = 0;
  client.subscribeSessionFailure(() => { notifications++; });
  const pending = client.request('/api/v1/tasks');
  const newer = { ...actor, contextId: 'session-b' };
  client.bindExpectedActor(newer);
  reply(failure());
  await assert.rejects(pending, (error: HttpApiError) => error.code === 'ACTOR_CHANGED' && error.requestId === null);
  assert.equal(notifications, 0);
  assert.deepEqual(client.getExpectedActor(), newer);
});

test('audio failures use the same recovery boundary and preserve their original error', async () => {
  const client = new HttpApiClient(async () => failure());
  client.bindExpectedActor(actor);
  let notifications = 0;
  const stop = client.subscribeSessionFailure(() => { notifications++; });
  await assert.rejects(client.getMeetingAudio('/api/v1/meeting-audio/11111111-1111-4111-8111-111111111111', 'record'), HttpApiError);
  assert.equal(notifications, 1);
  stop();
  await assert.rejects(client.request('/api/v1/tasks'), HttpApiError);
  assert.equal(notifications, 1);
});
