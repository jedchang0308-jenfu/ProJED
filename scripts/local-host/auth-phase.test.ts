import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import type {PoolClient} from 'pg';
import {localAuthPhaseTrace} from './auth-phase.js';

function traceEnvironment(t: TestContext, enabled: string | undefined) {
  const previous=process.env.PROJED_LOCAL_TRACE_PHASES;
  if(enabled===undefined) delete process.env.PROJED_LOCAL_TRACE_PHASES;
  else process.env.PROJED_LOCAL_TRACE_PHASES=enabled;
  t.after(()=>{if(previous===undefined) delete process.env.PROJED_LOCAL_TRACE_PHASES;else process.env.PROJED_LOCAL_TRACE_PHASES=previous;});
  const logs: string[]=[];t.mock.method(console,'log',(message: string)=>logs.push(message));return logs;
}

test('trace is disabled by default and returns the identical client with noop finish even on failure', async t => {
  const logs=traceEnvironment(t,undefined);
  const raw={async query(){return {rows:[]};},get processID(){throw new Error('disabled trace must not inspect the client');}} as unknown as PoolClient;
  const off=localAuthPhaseTrace(raw);
  assert.equal(off.client,raw);
  await off.client.query('SELECT private_sql_marker($1)',['private_parameter_marker']);
  off.finish('failed');off.finish('committed');assert.deepEqual(logs,[]);
  process.env.PROJED_LOCAL_TRACE_PHASES='0';assert.equal(localAuthPhaseTrace(raw).client,raw);
});

test('explicit trace records phase timings and lag once without SQL or parameter values', async t => {
  const logs=traceEnvironment(t,'1');
  const raw={processID:12345,async query(){return {rows:[]};}} as unknown as PoolClient;
  const trace=localAuthPhaseTrace(raw);assert.notEqual(trace.client,raw);
  await trace.client.query('BEGIN');
  await trace.client.query('SELECT private_sql_marker($1)',['private_parameter_marker']);
  await trace.client.query('COMMIT');trace.finish('committed');trace.finish('committed');
  assert.equal(logs.length,1);
  const result=JSON.parse(logs[0]!);
  assert.equal(result.outcome,'committed');assert.equal(result.backendPid,12345);
  assert.deepEqual(result.queries.map((q:{phase:string})=>q.phase),['begin','permission-or-session-query','commit']);
  assert.equal(typeof result.eventLoopLagMaxMs,'number');
  assert.ok(result.queries.every((q:{elapsedMs:number;gapMs:number})=>q.elapsedMs>=0&&q.gapMs>=0));
  assert.doesNotMatch(logs.join(''),/private_sql_marker|private_parameter_marker|SELECT|BEGIN|COMMIT/);
});

test('explicit trace preserves the original query failure and logs only its safe code', async t => {
  const logs=traceEnvironment(t,'1');
  const error=Object.assign(new Error('private_error_details'),{code:'25P03'});
  const raw={async query(){throw error;}} as unknown as PoolClient;
  const trace=localAuthPhaseTrace(raw);
  await assert.rejects(trace.client.query('SELECT private_sql_marker($1)',['private_parameter_marker']),e=>e===error);
  trace.finish('failed');
  const result=JSON.parse(logs[0]!);assert.equal(result.queries[0].code,'25P03');assert.equal(result.outcome,'failed');
  assert.doesNotMatch(logs.join(''),/private_error_details|private_sql_marker|private_parameter_marker/);
});
