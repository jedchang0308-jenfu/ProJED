import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectAnalysisSlot } from '../../../scripts/inspect-dev139-analysis-slot.mjs';

const { URL, Response } = globalThis;
const job = 'projects/jenfu-platform-prod/locations/asia-east1/jobs/projed-meeting-analysis';
const key = '_runtime/meeting-analysis-slot-v1';
const path = 'https://storage.googleapis.com/storage/v1/b/jenfu-platform-prod-projed-meeting-audio/o/_runtime%2Fmeeting-analysis-slot-v1';
const execution = 'projed-meeting-analysis-o1234';
const generation = '9007199254740993';
const slot = { name: key, generation, size: '46', timeCreated: '2026-12-14T03:00:00Z' };
const done = { name: job + '/executions/' + execution, job: 'projed-meeting-analysis',
  completionTime: '2026-12-14T03:10:00Z', conditions: [{ type: 'Completed', state: 'CONDITION_FAILED' }] };
const latest = 'projed-meeting-analysis-l1234';
const current = { ...done, name: job + '/executions/' + latest, conditions: [{ type: 'Completed', state: 'CONDITION_SUCCEEDED' }] };
const ready = { name: job, uid: 'existing', generation: '11', observedGeneration: '11', etag: 'same',
  terminalCondition: { type: 'Ready', state: 'CONDITION_SUCCEEDED' },
  latestCreatedExecution: { name: latest, completionTime: done.completionTime } };

function fixture(responses, maintenance = false) {
  const calls = [];
  const result = inspectAnalysisSlot(async url => {
    calls.push(new URL(url));
    const item = responses[calls.length - 1];
    if (typeof item === 'number') return new Response(null, { status: item });
    if (item instanceof Error) throw item;
    return Response.json(item, { headers: { date: 'Mon, 14 Dec 2026 03:12:00 GMT' } });
  }, maintenance);
  return { result, calls };
}

test('missing and recent markers produce no release plan or owner lookup', async () => {
  for (const [first, status] of [[404, 'absent'], [{ ...slot, timeCreated: '2026-12-14T03:00:01Z' }, 'recent']]) {
    const { result, calls } = fixture([first]);
    assert.deepEqual(await result, { renderOnly: true, status });
    assert.equal(calls.length, 1);
  }
});

test('operator can review a failed owner after a crash or a successful owner after failed cleanup', async () => {
  for (const terminal of [done, { ...done, conditions: current.conditions }]) {
    const { result, calls } = fixture([slot, { execution }, terminal, slot]);
    const plan = await result;
    assert.equal(plan.renderOnly, true);
    assert.equal(plan.proof, 'terminal-owner');
    assert.deepEqual(plan.request, { method: 'DELETE', url: path + '?ifGenerationMatch=' + generation });
    assert.equal(calls[0].href.split('?')[0], path);
    assert.equal(calls[1].searchParams.get('alt'), 'media');
    assert.equal(calls[2].href.split('?')[0], 'https://run.googleapis.com/v2/' + done.name);
    for (const index of [1, 3]) assert.equal(calls[index].searchParams.get('ifGenerationMatch'), generation);
    assert.equal(calls.length, 4);
  }
});

test('wrong identity, active owner, unknown state or generation race never produce a request', async () => {
  for (const responses of [
    [403], [new Error('offline')], [{ ...slot, generation: '0' }], [{ ...slot, generation: '9223372036854775808' }], [{ ...slot, name: 'audio' }],
    [slot, 412], [slot, { execution: 'projed-prod-migration-1' }], [slot, { execution, extra: true }],
    ...[403, 404, 500, { ...done, name: current.name }, { ...done, job: 'projed-prod-migration' },
      { ...done, completionTime: undefined }, { ...done, completionTime: '2026-12-13T12:00:00Z' }, { ...done, conditions: [] },
      { ...done, runningCount: 1 }, { ...done, reconciling: true }].map(row => [slot, { execution }, row, slot]),
    ...[404, 412, { ...slot, generation: '24' }].map(row => [slot, { execution }, done, row]),
  ]) await assert.rejects(fixture(responses).result);
});

test('purged owner requires explicit maintenance and complete stable terminal readback across pages', async () => {
  const first = { executions: [current], nextPageToken: 'second+page' };
  const last = { executions: [{ ...done, name: done.name + '2' }] };
  const responses = [slot, { execution }, 404, ready, first, last, ready, slot];
  await assert.rejects(fixture(responses).result);
  const { result, calls } = fixture(responses, true);
  assert.equal((await result).proof, 'maintenance-drain');
  assert.equal(calls[4].searchParams.get('showDeleted'), 'true');
  assert.equal(calls[5].searchParams.get('pageToken'), 'second+page');
  for (const [i, value] of [[2, 403], [3, { ...ready, reconciling: true }], [4, last], [5, 403],
    [5, first], [5, { executions: [{ ...done, runningCount: 1 }] }], [6, { ...ready, etag: 'changed' }], [7, 412]]) {
    await assert.rejects(fixture(responses.with(i, value), true).result);
  }
});
