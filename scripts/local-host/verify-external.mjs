import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
const settings = JSON.parse(readFileSync('output/local-host/data/settings.json'));
const envFile = resolve('output/local-host/external-private.json');
const dataBinding = resolve('output/local-host/external-data-binding.json');
const installedCli = resolve('output/local-host/tools/node_modules/@jenfu/local-data-service/cli.mjs');
writeFileSync(dataBinding,JSON.stringify({version:1,mode:'external',
  stateRoot:resolve('output/local-host/external-data-service'),host:'127.0.0.1',port:settings.databasePort}));
const leaseStatus = () => JSON.parse(execFileSync(process.execPath,[installedCli,'status','--binding',dataBinding],
  {encoding:'utf8',windowsHide:true}));
writeFileSync(envFile,JSON.stringify({
  PROJED_SOURCE_PROFILE:'config/dev-139/s3-read-disposable.profile.json',
  PROJED_RUNTIME_BINDING_FILE:resolve('output/local-host/data/binding.json'),
  PROJED_DATABASE_URL:`postgresql://projed_runtime_disposable:${settings.rolePasswords.projed_runtime_disposable}@127.0.0.1:${settings.databasePort}/${settings.databaseName}`,
}));
const child = spawn(process.execPath,['--import','tsx','scripts/local-host/main.ts'],{
  env:{...process.env,PROJED_LOCAL_PORT:'22443',PROJED_LOCAL_RUNTIME_ENV_FILE:envFile,
    PROJED_LOCAL_DATA_SERVICE_BINDING:dataBinding},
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
  const acquired = leaseStatus();
  assert.equal(acquired.demands.length,1);
  assert.equal(acquired.demands[0].worktree,process.cwd());
  const origin = 'http://localhost:22443';
  const response = await fetch(origin+'/api/local-host/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({person:'admin'})});
  assert.equal(response.status,200,await response.text());
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(origin+'/api/v1/session',{headers:{cookie}})).status,200);
  child.stdin.write('stop\n');
  await new Promise(done => child.once('exit',done));
  assert.equal((await fetch('http://localhost:22441/health/ready')).status,200);
  assert.equal(leaseStatus().demands.length,0);
  const oldPackage = resolve('output/local-host/old-data-service-fixture');
  mkdirSync(oldPackage,{recursive:true});
  writeFileSync(oldPackage+'/package.json',JSON.stringify({name:'@jenfu/local-data-service',version:'1.0.0'}));
  assert.throws(() => execFileSync(process.execPath,['--import','tsx','scripts/local-host/main.ts'],{
    env:{...process.env,PROJED_LOCAL_PORT:'22444',PROJED_LOCAL_RUNTIME_ENV_FILE:envFile,
      PROJED_LOCAL_DATA_SERVICE_BINDING:dataBinding,PROJED_LOCAL_DATA_SERVICE_CLI:oldPackage+'/cli.mjs'},
    windowsHide:true,stdio:'pipe',timeout:10000,
  }),error => error.stderr.toString().includes('Install the pinned local data-service 1.0.1 artifact'));
  assert.equal(leaseStatus().demands.length,0);
  writeFileSync('output/local-host/external.json',JSON.stringify({status:'PASS',
    dataServiceVersion:'1.0.1',archiveSha256:'527f48b9c89d409579a0886557b91f0d5054513c30d712e138a5076408635854',
    results:['installed artifact acquire records exact worktree demand','owner-prepared runtime binding',
      'runtime-role login','release removes its demand','external shutdown preserves data provider',
      'old 1.0.0 package rejected before acquire']},null,2));
  console.log('PASS external runtime and provider ownership');
} finally {
  if (child.exitCode === null) { child.stdin.write('stop\n'); await setTimeout(1000); if (child.exitCode === null) child.kill(); }
}
