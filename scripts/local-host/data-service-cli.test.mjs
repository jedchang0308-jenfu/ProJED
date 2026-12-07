import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DATA_SERVICE_CLI_TIMEOUT_MS, runDataServiceCli } from './data-service-cli.mjs';

test('data-service acquire survives a real child slower than the previous 30s budget', { timeout: 45_000 }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'projed-slow-acquire-'));
  const cli = join(folder, 'cli.mjs');
  writeFileSync(cli, `if (process.argv[2] === 'acquire') {
    setTimeout(() => console.log(JSON.stringify({lease:'task-lease',host:'127.0.0.1',port:51870})), 31_000);
  } else if (process.argv[2] === 'release') {
    console.log(JSON.stringify({released:process.argv.at(-1)}));
  } else process.exit(7);`);
  try {
    assert.equal(DATA_SERVICE_CLI_TIMEOUT_MS, 180_000);
    const started = Date.now();
    const lease = JSON.parse(runDataServiceCli(cli, ['acquire', '--binding', 'private.json']));
    assert.ok(Date.now() - started >= 31_000);
    assert.equal(lease.lease, 'task-lease');
    assert.deepEqual(JSON.parse(runDataServiceCli(cli, ['release', '--lease', lease.lease])), {released:'task-lease'});
    assert.throws(() => runDataServiceCli(cli, ['unknown']), error => error.status === 7);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
