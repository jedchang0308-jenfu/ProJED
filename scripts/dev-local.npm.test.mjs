import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const npmCli = process.env.npm_execpath;
const host = 'scripts/local-host/main.ts';
const stub = `
import { writeFileSync } from 'node:fs';
console.log('STUB_HOST:' + JSON.stringify({args:process.argv.slice(2),pid:process.pid}));
if (process.env.STUB_CLEANUP_FILE) {
  const timer = setTimeout(() => process.exit(99), 5000);
  process.on('message', message => {
    if (message === 'shutdown') {
      clearTimeout(timer);
      writeFileSync(process.env.STUB_CLEANUP_FILE, 'cleaned:' + process.pid);
      process.exit(0);
    }
  });
  console.log('STUB_READY');
}
`;

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dev021-npm-'));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  // Use the actual script map, including Grease's predev hook; only host/dependencies are stubs.
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  mkdirSync(join(dir, dirname(host)), {recursive:true});
  copyFileSync(join(root, 'scripts/dev-local.mjs'), join(dir, 'scripts/dev-local.mjs'));
  writeFileSync(join(dir, host), stub);
  mkdirSync(join(dir, 'node_modules/tsx'), {recursive:true});
  writeFileSync(join(dir, 'node_modules/tsx/package.json'), JSON.stringify({name:'tsx',type:'module',exports:'./index.mjs'}));
  writeFileSync(join(dir, 'node_modules/tsx/index.mjs'), '// Stub import hook: host contains plain JavaScript.');
  writeFileSync(join(dir, 'scripts/prepare-report-fonts.mjs'), '// No font or runtime writes in this fixture.');
  return dir;
}

test('actual npm run dev:local solo and joint work without an argument separator', () => {
  assert.ok(npmCli, 'Run through npm run verify:dev-local to use the actual npm CLI.');
  const dir = fixture();
  try {
    for (const mode of ['solo', 'joint']) {
      const output = execFileSync(process.execPath, [npmCli, 'run', 'dev:local', mode],
        {cwd:dir,encoding:'utf8',windowsHide:true,timeout:15000});
      const marker = output.split(/\r?\n/).find(line => line.startsWith('STUB_HOST:'));
      assert.ok(marker, output);
      assert.deepEqual(JSON.parse(marker.slice('STUB_HOST:'.length)).args,
        mode === 'joint' ? ['--integrated'] : []);
    }
    assert.throws(() => execFileSync(process.execPath, [npmCli, 'run', 'dev:local', 'invalid'],
      {cwd:dir,encoding:'utf8',windowsHide:true,timeout:15000,stdio:'pipe'}), error => {
        assert.equal(error.status, 1);
        assert.doesNotMatch(error.stdout, /STUB_HOST:/);
        return true;
      });
  } finally { rmSync(dir, {recursive:true,force:true}); }
});

test('supervisor IPC disconnect waits for real child cleanup and exit', async () => {
  const dir = fixture();
  const marker = join(dir, 'cleaned.txt');
  const child = fork(join(dir, 'scripts/dev-local.mjs'), ['solo'], {
    cwd:dir,silent:true,windowsHide:true,env:{...process.env,STUB_CLEANUP_FILE:marker}
  });
  const finished = once(child, 'exit');
  const deadline = setTimeout(() => child.kill(), 8000);
  let output = '';
  let errors = '';
  child.stderr.on('data', data => { errors += data; });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Stub host did not become ready: ' + errors)), 6000);
      child.stdout.on('data', data => {
        output += data;
        if (output.includes('STUB_READY')) { clearTimeout(timer); resolve(); }
      });
    });
    const pid = JSON.parse(output.split(/\r?\n/).find(line => line.startsWith('STUB_HOST:')).slice('STUB_HOST:'.length)).pid;
    child.disconnect();
    const [code] = await finished;
    assert.equal(code, 0, errors);
    assert.equal(readFileSync(marker, 'utf8'), 'cleaned:' + pid);
    assert.throws(() => process.kill(pid, 0), error => error.code === 'ESRCH');
  } finally {
    clearTimeout(deadline);
    child.stdin.end();
    child.stdout.destroy();
    child.stderr.destroy();
    if (child.exitCode === null) { child.kill(); await finished; }
    rmSync(dir, {recursive:true,force:true});
  }
});
