import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { invocation, runInvocation } from './dev-local.mjs';

test('no argument preserves the legacy launcher', () => {
  const plan = invocation([]);
  assert.match(plan.command, /powershell/);
  assert.ok(plan.args.includes('-Command'));
});
test('solo/joint use the existing local host and exact integrated flag', () => {
  const solo = invocation(['solo']), joint = invocation(['joint']);
  assert.equal(solo.command, process.execPath);
  assert.deepEqual(joint.args, [...solo.args, '--integrated']);
  assert.ok(solo.args.includes('scripts/local-host/main.ts'));
  assert.ok(solo.args.includes('tsx'));
});
test('unknown modes and trailing input are rejected before spawn', () => {
  for (const args of [['other'], ['--integrated'], ['solo','joint'], ['joint','--bad']]) {
    assert.throws(() => invocation(args), /Use npm run dev:local/);
  }
});
test('child exit status is retained', async () => {
  assert.equal(await runInvocation({command:process.execPath,args:['-e','process.exit(7)']}, new EventEmitter()), 7);
});
test('IPC shutdown reaches child and completes cleanup before returning', async () => {
  const parent = new EventEmitter();
  const result = runInvocation({command:process.execPath,args:['-e',
    "const timer=setTimeout(()=>process.exit(99),3000);process.on('message',m=>{if(m==='shutdown'){clearTimeout(timer);setTimeout(()=>process.exit(0),30)}});"]}, parent);
  // Queue on the child IPC channel; Node delivers it once the fixture installs its listener.
  parent.emit('message','shutdown');
  assert.equal(await result, 0);
  assert.equal(parent.listenerCount('message'), 0);
});

import { localHostOptions } from './local-host/launch-options.mjs';
test('default ports, private joint binding and explicit overrides', () => {
  assert.equal(localHostOptions([], {}).port, 1041);
  const joint = localHostOptions(['--integrated'], {});
  assert.equal(joint.port, 1040);
  assert.equal(joint.origin, 'http://127.0.0.1:1040');
  assert.equal(joint.portalBinding, '.local-host.integrated.local.json');
  const override = localHostOptions(['--integrated'], {PROJED_LOCAL_PORT:'12042',PROJED_LOCAL_PORTAL_BINDING:'private.json'});
  assert.equal(override.port, 12042);
  assert.equal(override.portalBinding, 'private.json');
  for (const port of ['bad', '0', '65536', '1040.5']) assert.throws(() => localHostOptions([], {PROJED_LOCAL_PORT:port}));
  assert.throws(() => localHostOptions(['unexpected'], {}));
});

import { parseEnv } from 'node:util';
import {serializeLocalRuntimePaths} from './local-host/launch-options.mjs';
test('private Windows runtime paths round-trip through actual dotenv parsing',()=>{
  const raw=String.raw`C:\VIBE CODING\ProJED\output\node_modules\cli.mjs`;
  const decoded=parseEnv(serializeLocalRuntimePaths({PROJED_LOCAL_DATA_SERVICE_CLI:raw}));
  assert.equal(decoded.PROJED_LOCAL_DATA_SERVICE_CLI,'C:/VIBE CODING/ProJED/output/node_modules/cli.mjs');
  assert.ok(!decoded.PROJED_LOCAL_DATA_SERVICE_CLI.includes('\n'));
});
