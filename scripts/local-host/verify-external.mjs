import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
const settings = JSON.parse(readFileSync('output/local-host/data/settings.json'));
const envFile = resolve('output/local-host/external-private.json');
writeFileSync(envFile,JSON.stringify({
  PROJED_SOURCE_PROFILE:'config/dev-139/s3-read-disposable.profile.json',
  PROJED_RUNTIME_BINDING_FILE:resolve('output/local-host/data/binding.json'),
  PROJED_DATABASE_URL:`postgresql://projed_runtime_disposable:${settings.rolePasswords.projed_runtime_disposable}@127.0.0.1:${settings.databasePort}/${settings.databaseName}`,
}));
const child = spawn(process.execPath,['--import','tsx','scripts/local-host/main.ts'],{
  env:{...process.env,PROJED_LOCAL_PORT:'22443',PROJED_LOCAL_RUNTIME_ENV_FILE:envFile},
  windowsHide:true,stdio:['pipe','pipe','pipe']});
let log = '';
child.stdout.on('data',part => {log += part;});
child.stderr.on('data',part => {log += part;});
try {
  for (let i=0;i<120 && !log.includes('local-host-ready');i++) {
    if (child.exitCode !== null) throw Error(log);
    await setTimeout(250);
  }
  assert.ok(log.includes('local-host-ready'),log);
  const origin = 'http://localhost:22443';
  const response = await fetch(origin+'/api/local-host/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({person:'admin'})});
  assert.equal(response.status,200,await response.text());
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(origin+'/api/v1/session',{headers:{cookie}})).status,200);
  child.stdin.write('stop\n');
  await new Promise(done => child.once('exit',done));
  assert.equal((await fetch('http://localhost:22441/health/ready')).status,200);
  writeFileSync('output/local-host/external.json',JSON.stringify({status:'PASS',
    results:['owner-prepared runtime binding','runtime-role login','external shutdown preserves data provider']},null,2));
  console.log('PASS external runtime and provider ownership');
} finally {
  if (child.exitCode === null) { child.stdin.write('stop\n'); await setTimeout(1000); if (child.exitCode === null) child.kill(); }
}
