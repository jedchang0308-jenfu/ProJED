import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acquireMeetingJobSlot, MEETING_JOB_TIMEOUT_MS } from '../../../server/meetingAudioStorage.js';
import { MANAGED_MEETING_AUDIO_BUCKET as bucket } from '../../../shared/dev139MeetingAudio.mjs';

const name = '_runtime/meeting-analysis-slot-v1';
const execution = 'projed-meeting-analysis-first';
const signal = new AbortController().signal;
const getAccessToken = async () => 'fixture';
function fixture() {
  let terminal: 'active' | 'complete' | 'denied' | 'wrong' | 'draining' = 'active';
  let marker = '';
  let now = Date.UTC(2026, 11, 14);
  let current: { generation: string; timeCreated: string; name: string } | undefined;
  let seq = 9007199254740993n;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.origin === 'https://run.googleapis.com') {
      if (terminal === 'denied') return new Response(null, { status: 403 });
      const resource = url.pathname.slice('/v2/'.length);
      assert.ok(resource.endsWith('/jobs/projed-meeting-analysis/executions/' + execution));
      return Response.json({ name: terminal === 'wrong' ? 'other' : resource,
        runningCount: terminal === 'draining' ? 1 : 0,
        ...(terminal === 'active' ? {} : { completionTime: new Date(now).toISOString() }) });
    }
    assert.equal(url.origin, 'https://storage.googleapis.com');
    assert.equal(init?.redirect, 'error');
    const method = init?.method;
    const match = url.searchParams.get('ifGenerationMatch');
    if (method === 'POST') {
      assert.equal(url.pathname, '/upload/storage/v1/b/' + bucket + '/o');
      assert.equal(url.searchParams.get('name'), name);
      if (match !== (current?.generation ?? '0')) return new Response(null, { status: 412 });
      marker = String(init?.body);
      current = { name, generation: String(seq++), timeCreated: new Date(now).toISOString() };
      return Response.json(current);
    }
    assert.equal(decodeURIComponent(url.pathname), '/storage/v1/b/' + bucket + '/o/' + name);
    if (method === 'DELETE') {
      if (!current || current.generation !== match) return new Response(null, { status: 412 });
      current = undefined;
      return new Response(null, { status: 204 });
    }
    assert.equal(method, 'GET');
    if (url.searchParams.get('alt') === 'media') {
      if (current?.generation !== match) return new Response(null, { status: 412 });
      return new Response(marker);
    }
    return current ? Response.json(current, { headers: { date: new Date(now).toUTCString() } })
      : new Response(null, { status: 404 });
  };
  return {
    acquire: (id = execution) => acquireMeetingJobSlot({ bucket, execution: id, fetchImpl, getAccessToken }, signal),
    setStatus: (value: 'active' | 'complete' | 'denied' | 'wrong' | 'draining') => { terminal = value; },
    advance: (ms: number) => { now += ms; },
  };
}

test('overlapping scheduler and upload executions admit only one owner until release', async () => {
  const f = fixture();
  const attempts = await Promise.all(Array.from({ length: 10 }, (_, i) => f.acquire(execution + i)));
  const admitted = attempts.filter(a => a !== null);
  assert.equal(admitted.length, 1);
  f.advance(MEETING_JOB_TIMEOUT_MS + 119_999);
  assert.equal(await f.acquire(), null);
  await admitted[0]!.release();
  assert.ok(await f.acquire());
});

test('only one replacement for an abandoned slot and the previous generation cannot remove it', async () => {
  const f = fixture();
  const original = await f.acquire();
  assert.ok(original);
  f.advance(MEETING_JOB_TIMEOUT_MS + 120_000);
  const next = 'projed-meeting-analysis-next';
  assert.equal(await f.acquire(), null);
  assert.equal(await f.acquire(next), null);
  f.setStatus('draining');
  assert.equal(await f.acquire(next), null);
  for (const status of ['denied', 'wrong'] as const) {
    f.setStatus(status);
    await assert.rejects(f.acquire(next), { code: 'MEETING_STORAGE_UNAVAILABLE' });
  }
  f.setStatus('complete');
  const winners = (await Promise.all([f.acquire(next), f.acquire(next + '2')])).filter(a => a !== null);
  assert.equal(winners.length, 1);
  await assert.rejects(original.release(), { code: 'MEETING_STORAGE_UNAVAILABLE' });
  assert.equal(await f.acquire(), null);
  await winners[0]!.release();
});

test('uncertain creation, invalid metadata and stale reads fail closed without blind retries', async () => {
  for (const scenario of ['lost', 'drift', 'invalid', 'unavailable', 'no-date']) {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls++;
      if (scenario === 'lost') throw new Error('secret');
      if (scenario === 'unavailable') return new Response(null, { status: 503 });
      if (scenario === 'no-date' && calls === 1) return new Response(null, { status: 412 });
      return Response.json({ name: scenario === 'drift' ? 'other' : name,
        generation: scenario === 'invalid' ? '0' : '42', timeCreated: new Date(0).toISOString() });
    };
    await assert.rejects(acquireMeetingJobSlot({ bucket, execution, getAccessToken, fetchImpl }, signal),
      { code: 'MEETING_STORAGE_UNAVAILABLE' });
    assert.equal(calls, scenario === 'no-date' ? 2 : 1);
  }
  let tokens = 0;
  const getToken = async () => { tokens++; return 'fixture'; };
  await assert.rejects(acquireMeetingJobSlot({ bucket: 'wrong', execution, getAccessToken: getToken }, signal));
  await assert.rejects(acquireMeetingJobSlot({ bucket, execution, getAccessToken: getToken }, AbortSignal.abort()));
  assert.equal(tokens, 0);
});

test('release between create and read only permits a fresh conditional create', async () => {
  const operations: Array<string | null> = [];
  const fetchImpl: typeof fetch = async input => {
    operations.push(new URL(String(input)).searchParams.get('ifGenerationMatch'));
    if (operations.length === 1) return new Response(null, { status: 412 });
    if (operations.length === 2) return new Response(null, { status: 404 });
    return Response.json({ name, generation: '11', timeCreated: new Date().toISOString() });
  };
  assert.ok(await acquireMeetingJobSlot({ bucket, execution, getAccessToken, fetchImpl }, signal));
  assert.deepEqual(operations, ['0', null, '0']);
});
