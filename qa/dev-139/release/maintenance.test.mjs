import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { execPath } from 'node:process';
import { createRequire } from 'node:module';
import http from 'node:http';
import { MANAGED_DATABASE as db } from '../../../shared/dev139ManagedDatabase.mjs';
import { MANAGED_MEETING_AUDIO_BUCKET } from '../../../shared/dev139MeetingAudio.mjs';
import { S3_MIGRATION_PATHS } from '../../../scripts/lib/dev139-migration-paths.mjs';
import { CLOUD_RUN_TARGET as c, renderProjedCloudRun } from '../../../scripts/lib/dev139-cloud-run-plan.mjs';
import { LEGACY_ENTRY_ORIGINS } from '../../../scripts/lib/dev139-legacy-entry-plan.mjs';
import { planMaintenance, service, job, scheduler, migration } from '../../../scripts/lib/dev139-maintenance.mjs';
import { checkLoginSources, collectMaintenance, countQuery } from '../../../scripts/plan-dev139-maintenance.mjs';

const clone = globalThis.structuredClone;
const at = '2026-12-14T04:00:00Z';
const now = Date.parse(at);
const type = 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION';
const image = (suffix, ch) => c.repository + '/projed-prod' + suffix + '@sha256:' + ch.repeat(64);
const ids = ['e60f9573-a375-4d52-999f-8d451cb4c14c', 'c8457710-58b3-467e-bf70-aa69e59e7757'];
const meta = uid => ({ uid, etag: 'fixture-etag', generation: '1', observedGeneration: '1', updateTime: at,
  terminalCondition: { type: 'Ready', state: 'CONDITION_SUCCEEDED' } });

function fixture() {
  const base = { serviceUid: ids[0], jobUid: ids[1], webImage: image('', '1'), analysisImage: image('-asr-job', '2'),
    releaseId: 'before', revision: 'projed-prod-before', sourceRevision: '1'.repeat(40) };
  const release = { webImage: image('', '3'), analysisImage: image('-asr-job', '4'),
    releaseId: 'after', sourceRevision: '2'.repeat(40), staticFixtureSha256: '5'.repeat(64) };
  const binding = { databaseName: db.databaseName, databasePort: db.databasePort, runtimeRole: db.roles.runtime,
    connectionMode: db.host, cloudSqlInstance: db.cloudSqlInstance, iamLogins: { ...db.iamLogins },
    profileSha256: 'a'.repeat(64), staticFixtureSha256: 'b'.repeat(64),
    migrationSha256: Object.fromEntries(S3_MIGRATION_PATHS.map(p => [p, 'c'.repeat(64)])) };
  const render = entryStage => renderProjedCloudRun({ deploymentScope: 'candidate', entryStage,
    sourceRevision: base.sourceRevision, releaseId: base.releaseId, binding,
    runtimeImage: base.webImage, analysisImage: base.analysisImage, jobsImage: image('-jobs', '6'),
    audioBucket: MANAGED_MEETING_AUDIO_BUCKET });
  const web = { ...render('direct').service, ...meta(ids[0]) };
  const analysis = { ...render('legacy').jobs.analysis, ...meta(ids[1]) };
  const env = web.template.containers[0].env;
  for (const entry of ['main', 'quick']) env.push({ name: 'PROJED_' + entry.toUpperCase() + '_ADDITIONAL_PUBLIC_ORIGINS',
    value: JSON.stringify([LEGACY_ENTRY_ORIGINS[entry]]) });
  web.template.labels = web.labels;
  web.template.revision = base.revision;
  web.traffic = [{ type, revision: base.revision, percent: 100 }, { type, revision: base.revision, tag: 'dev139-origin-cutover' }];
  const f = { base, release, web, analysis, schedule: { name: scheduler, state: 'PAUSED' }, slotAbsent: true,
    complete: true, maintenanceObserved: true, revisions: [], executions: [], migrations: [] };
  apply(f, { name: service, template: web.template });
  f.oldRevision = clone(f.revisions[0]);
  return f;
}

function apply(f, body) {
  const r = body.name === service ? f.web : f.analysis;
  if (body.etag) {
    assert.equal(r.etag, body.etag);
    r.generation = r.observedGeneration = String(Number(r.generation) + 1);
    r.etag = 'fixture-' + r.generation;
  }
  for (const k of ['labels', 'template', 'traffic']) if (body[k]) r[k] = clone(body[k]);
  if (r === f.web) {
    if (body.template) {
      r.latestReadyRevision = r.latestCreatedRevision = service + '/revisions/' + r.template.revision;
      f.revisions.push({ name: r.latestReadyRevision, ...clone(r.template) });
    }
    r.trafficStatuses = clone(r.traffic);
    for (const rev of f.revisions) {
      rev.conditions = [{ type: 'Active', ...(rev.revision === r.traffic[0].revision ? { state: 'CONDITION_SUCCEEDED' }
        : { state: 'CONDITION_FAILED', revisionReason: 'RETIRED' }) }];
    }
  }
  f.connections = { instance: db.cloudSqlInstance, database: db.databaseName, observedAt: at, runtimeConnections: 0,
    serviceUid: f.web.uid, serviceGeneration: f.web.generation, jobUid: f.analysis.uid, jobGeneration: f.analysis.generation };
}
function step(f, action) {
  const result = planMaintenance(action, f, now);
  assert.equal(result.renderOnly, true);
  assert.equal(result.executeJob, false);
  if (result.request) {
    assert.equal(result.request.method, 'PATCH');
    assert.ok(result.request.url.startsWith('https://run.googleapis.com/v2/'));
    apply(f, result.request.body);
  }
  return result;
}
function through(...actions) {
  const f = fixture();
  for (const action of actions) step(f, action);
  return f;
}
const hold = ['pause', 'verify-paused', 'prepare', 'hold'];
const forward = [...hold, 'stage', 'pair', 'activate'];

test('park, isolate, stage matching pair, activate, then return through maintenance to parked legacy', () => {
  const f = through(...forward, 'verify-live');
  assert.equal(f.analysis.template.template.containers[0].image, f.release.analysisImage);
  assert.equal(f.web.template.containers[0].image, f.release.webImage);
  assert.throws(() => step(f, 'restore'));
  for (const action of ['pause', 'hold', 'rollback-job', 'restore', 'verify-paused']) step(f, action);
  assert.equal(f.web.traffic[0].revision, f.base.revision);
  assert.deepEqual(f.analysis.template.template.containers[0].command, ['node', 'dist-server/server/meetingAsrJob.js', '--check-only']);
  assert.equal(f.analysis.template.template.containers[0].image, f.base.analysisImage);
  assert.equal(f.schedule.state, 'PAUSED');
  const abort = through(...hold, 'restore');
  assert.equal(abort.web.traffic[0].revision, abort.base.revision);
});

test('independently pinned worker survives a Web-only predecessor and rolls back exactly', () => {
  const f = fixture();
  const row = f.analysis.template.template.containers[0].env.find(x => x.name === 'PROJED_RUNTIME_BINDING_JSON');
  const binding = { ...JSON.parse(row.value), staticFixtureSha256: '9'.repeat(64) };
  row.value = JSON.stringify(binding);
  f.analysis.labels['projed-source'] = '7'.repeat(40);
  f.analysis.labels['projed-release'] = 'worker-before';
  assert.throws(() => step(clone(f), 'pause'), /analysis template drift/);
  f.base.analysisBaseline = { sourceRevision: '7'.repeat(40), releaseId: 'worker-before', binding };
  const bad = clone(f);
  bad.base.analysisBaseline.binding.profileSha256 = '8'.repeat(64);
  assert.throws(() => step(bad, 'pause'), /analysis binding drift/);
  const original = clone(f.analysis);
  for (const action of [...forward, 'verify-live', 'pause', 'hold', 'rollback-job', 'restore', 'verify-paused']) step(f, action);
  original.template.template.containers[0].command = ['node', 'dist-server/server/meetingAsrJob.js', '--check-only'];
  assert.deepEqual(f.analysis.template, original.template);
  assert.deepEqual(f.analysis.labels, original.labels);
});

test('failed admission leaves all provider inputs unchanged', () => {
  for (const change of [
    f => { f.web.trafficStatuses.push({ revision: f.base.revision, tag: 'unsafe' }); },
    f => { f.analysis.template.template.containers[0].command.pop(); },
    f => { f.web.uid = ids[1]; }, f => { f.analysis.observedGeneration = '0'; },
    f => { f.web.template.containers.push(f.oldRevision.containers[1]); },
    f => { f.web.template.scaling.maxInstanceCount = 2; },
    f => { f.revisions[0].conditions[0].state = 'CONDITION_SUCCEEDED'; },
    f => { delete f.revisions[0].conditions[0].revisionReason; },
    f => { f.complete = false; }, f => { f.slotAbsent = false; }, f => { f.schedule.state = 'ENABLED'; },
    f => { f.maintenanceObserved = false; }, f => { f.executions.push({ name: job + '/executions/running', runningCount: 1 }); },
    f => { f.migrations.push({ name: migration + '/executions/unsettled' }); },
    f => { f.connections.runtimeConnections = 1; }, f => { f.connections.serviceGeneration = '9'; },
    f => { f.connections.observedAt = '2026-12-13T23:00:00Z'; }, f => { delete f.connections; },
  ]) {
    const f = through(...hold);
    change(f);
    const before = clone(f);
    assert.throws(() => planMaintenance('stage', f, now));
    assert.deepEqual(f, before);
  }
  const staged = through(...hold, 'stage');
  assert.throws(() => step(staged, 'activate'));
  staged.revisions.at(-1).containers[0].image = staged.base.webImage;
  assert.throws(() => step(staged, 'pair'), /candidate readback/);
  const paired = through(...hold, 'stage', 'pair');
  paired.analysis.template.template.containers[0].image = paired.base.analysisImage;
  assert.throws(() => step(paired, 'activate'));
});

test('actual maintenance command listens only on test loopback, returns no-store 503 except its startup probe', async t => {
  const f = through('pause', 'prepare');
  const [app] = f.web.template.containers;
  assert.equal(f.web.template.containers.length, 1);
  assert.equal(app.env, undefined);
  assert.equal(app.dependsOn, undefined);
  assert.equal(f.web.template.vpcAccess, undefined);
  const require = createRequire(import.meta.url);
  let server;
  const restricted = name => {
    assert.equal(name, 'node:http');
    return { createServer(fn) { server = require(name).createServer(fn);
      return { listen() { server.listen(0, '127.0.0.1'); } }; } };
  };
  const { runInNewContext } = await import('node:vm');
  runInNewContext(app.command[2], { require: restricted, process: { env: { PORT: '8080' } } });
  t.after(() => server.close());
  await once(server, 'listening');
  const { probeHolding } = await import('../../../scripts/lib/dev139-maintenance.mjs');
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal(await probeHolding(origin), true);
  const page = await fetch(origin + '/', {headers:{accept:'text/html'}})
  const script = (await page.text()).split('<script>')[1].split('</script>')[0]
  const { createHash: hashScript } = await import('node:crypto')
  assert.ok(page.headers.get('content-security-policy').includes('sha256-' + hashScript('sha256').update(script).digest('base64')))
  const vm = await import('node:vm')
  const now = Date.now()
  class Clock extends Date { static now() { return now; } }
  const ready = { version:1,eventId:'projet-serving',state:'ready',scope:'all',
    updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+90000).toISOString() }
  function browser(read, pathname = '/quick-task/') {
    const handlers = {}, button = {}, message = {}, destinations = [], navigator = {onLine:true}
    const addEventListener = (event, fn) => { handlers[event] = fn }
    const document = { hidden:false, addEventListener, querySelector:sel=>sel==='button'?button:message }
    const requests = []
    vm.runInNewContext(script, { Date:Clock, AbortSignal, AbortController, document, window:{addEventListener},navigator,
      location:{pathname,replace:target=>destinations.push(target)},clearTimeout(){},setTimeout(){},
      fetch:(url,options)=>{ requests.push({url,options}); return read(requests.length) } })
    return {handlers,button,message,destinations,document,navigator,requests}
  }
  for (const mode of ['hidden','offline','bfcache']) {
    let release
    const stale = new Promise(resolve => { release = resolve })
    const tab = browser(n => n === 1 ? stale : n === 2 ? new Response('ProJED maintenance',{status:503}) : Response.json(ready))
    const pending = tab.button.onclick()
    if (mode === 'offline') {
      tab.navigator.onLine = false
      tab.handlers.offline?.()
      await tab.button.onclick()
      assert.equal(tab.requests.length,1)
      tab.navigator.onLine = true
      await tab.handlers.online?.()
    } else if (mode === 'hidden') {
      tab.document.hidden = true
      tab.handlers.visibilitychange()
      tab.document.hidden = false
      await tab.handlers.visibilitychange()
    } else {
      tab.handlers.pagehide?.()
      await tab.handlers.pageshow?.({persisted:true})
    }
    release(Response.json(ready))
    await pending
    assert.deepEqual(tab.destinations,[])
    assert.equal(tab.requests.length,2)
    assert.equal(tab.requests[0].options.signal.aborted,true)
    await tab.button.onclick()
    await tab.button.onclick()
    assert.deepEqual(tab.destinations,['/quick-task/'])
    assert.equal(tab.requests.length,3)
    for (const {url,options} of tab.requests) {
      assert.equal(url,'/api/service-status')
      assert.equal(options.credentials,'omit')
      assert.equal(options.redirect,'error')
      assert.equal(options.cache,'no-store')
    }
  }
  for (const response of [new Response('bad'),new Response(null,{status:404}),Response.json(ready,{status:202}),
    Response.json({...ready,eventId:[]}),Response.json({...ready,eventId:'  '}),Response.json({...ready,updatedAt:[ready.updatedAt]}),
    Response.json({...ready,updatedAt:'2020'}),Response.json({...ready,scope:'writes'}),Response.json({...ready,state:'scheduled'}),
    new Response(JSON.stringify(ready),{headers:{'content-type':'text/html'}})]) {
    const tab = browser(() => response)
    await tab.button.onclick()
    assert.deepEqual(tab.destinations,[])
  }
  let resolveBody, started
  const reading = new Promise(resolve => { started = resolve })
  const body = new Promise(resolve => { resolveBody = resolve })
  const slow = browser(n => n === 1
    ? {status:200,headers:new Headers({'content-type':'application/json'}),json(){started(); return body}}
    : new Response('ProJED maintenance',{status:503,headers:{'Retry-After':'60'}}))
  const pending = slow.button.onclick()
  await reading
  slow.document.hidden = true
  slow.handlers.visibilitychange()
  slow.document.hidden = false
  await slow.handlers.visibilitychange()
  resolveBody(ready)
  await pending
  await slow.button.onclick()
  assert.equal(slow.requests.length,2)
  assert.deepEqual(slow.destinations,[])
  const offline = browser(() => Response.json(ready), '/untrusted')
  offline.navigator.onLine = false
  offline.handlers.offline()
  assert.match(offline.message.textContent,/離線/)
  offline.document.hidden = true
  offline.navigator.onLine = true
  await offline.handlers.online()
  assert.equal(offline.requests.length,0)
  offline.document.hidden = false
  await offline.handlers.visibilitychange()
  assert.deepEqual(offline.destinations,['/'])
  for (const [offset,expiry,accepted] of [[40,90000,true],[2000,90000,true],[2001,90000,false],[40,40,false],[40,39,false],[-1,0,false]]) {
    const destinations = [], button = {}
    const data = {version:1,eventId:'qa',state:'ready',scope:'all',updatedAt:new Date(now+offset),expiresAt:new Date(now+expiry)}
    vm.runInNewContext(script, {Date: Clock, AbortSignal, AbortController, navigator:{onLine:true},window:{addEventListener(){}},
      document:{querySelector:sel=>sel==='button'?button:{},addEventListener(){}},
      location:{pathname:'/quick-task/',replace:target=>destinations.push(target)},
      clearTimeout(){},setTimeout(){},fetch:async()=>Response.json(data)})
    await button.onclick()
    assert.deepEqual(destinations,accepted?['/quick-task/']:[])
  }
  const legacy = () => new Response('ProJED maintenance', { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '60' } });
  assert.equal(await probeHolding(origin, legacy), true);
  assert.equal(await probeHolding(origin, url => url.endsWith('/') ? legacy() : Response.json({code:'OTHER'}, {
    status:503, headers:{'cache-control':'no-store','retry-after':'60'} })), false);
  for (const [path, method, status] of [['/_projed_hold', 'GET', 200], ['/', 'GET', 503],
    ['/health/ready', 'GET', 503], ['/api/v1/meeting', 'POST', 503], ['/_projed_hold', 'POST', 503]]) {
    await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: server.address().port, path, method }, res => {
        try { assert.equal(res.statusCode, status); assert.equal(res.headers['cache-control'], 'no-store'); }
        catch (error) { reject(error); }
        res.resume(); res.on('end', resolve);
      });
      req.on('error', reject); req.end();
    });
  }
});

test('reader examines every page, rejects new executions or altered etag and emits read-only SQL', async () => {
  const f = through('pause');
  let jobReads = 0;
  const get = async url => {
    if (url.endsWith(job)) { jobReads++; return f.analysis; }
    if (url.endsWith(migration)) return { name: migration, etag: 'unchanged' };
    if (url.endsWith(scheduler)) return f.schedule;
    if (url.endsWith(service)) return f.web;
    if (url.endsWith(f.oldRevision.name)) return f.oldRevision;
    if (url.includes('/revisions?')) return { revisions: f.revisions };
    if (url.includes(job + '/executions?')) return url.includes('pageToken=')
      ? { executions: [{ name: job + '/executions/still-running' }] } : { executions: [], nextPageToken: 'next' };
    if (url.includes(migration + '/executions?')) return { executions: [] };
    if (url.startsWith('https://storage.googleapis.com/')) return null;
    throw Error('unexpected endpoint');
  };
  const result = await collectMaintenance('verify-paused', f, get);
  assert.throws(() => planMaintenance('verify-paused', result), /unfinished execution/);
  assert.match(countQuery(f), /FROM pg_catalog.pg_stat_activity/);
  jobReads = 0;
  await assert.rejects(collectMaintenance('verify-paused', f, async url => {
    const r = await get(url);
    return url.endsWith(job) && jobReads === 2 ? { ...r, etag: 'changed' } : r;
  }));
});

test('pinned Job command exits before any pool, storage or network call even on an unexpected argument', () => {
  const f = through('pause');
  const [node, file, flag] = f.analysis.template.template.containers[0].command;
  assert.equal(node, 'node');
  assert.equal(file, 'dist-server/server/meetingAsrJob.js');
  assert.equal(flag, '--check-only');
  const script = `
    import net from 'node:net';
    import pg from 'pg';
    import assert from 'node:assert/strict';
    const blocked = () => { process.exitCode=2; throw Error('unexpected access'); };
    globalThis.fetch = net.Socket.prototype.connect = pg.Pool.prototype.connect =
      pg.Client.prototype.connect = pg.Client.prototype.query = blocked;
    process.env.PROJED_DATABASE_URL = 'forbidden-fixture';
    const { meetingAsrJobMain } = await import('./server/meetingAsrJob.ts');
    await meetingAsrJobMain(['--check-only']);
    await assert.rejects(meetingAsrJobMain(['--check-only','override']), {code:'CONFIG_INVALID'});
  `;
  const r = spawnSync(execPath, ['--import', 'tsx', '--input-type=module', '-e', script],
    { windowsHide: true, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).runtime, 'NOT_CONNECTED');
  assert.equal(JSON.parse(r.stdout).provider, 'NOT_RUN');
});

test('pinned serving pointer requires independent Ready retired revision evidence', () => {
  for (const action of ['hold', 'pair', 'activate']) {
    const f = action === 'hold' ? through('pause', 'prepare')
      : action === 'pair' ? through(...hold, 'stage') : through(...hold, 'stage', 'pair');
    f.web.latestReadyRevision = service + '/revisions/' + f.web.traffic[0].revision;
    assert.throws(() => step(f, action));
    f.createdRevision = { ...clone(f.revisions.at(-1)), uid: 'fixture', generation: '1', observedGeneration: '1' };
    f.createdRevision.conditions.push(...['Ready', 'ContainerReady'].map(type => ({ type, state: 'CONDITION_SUCCEEDED' })));
    for (const mutate of [
      r => { r.conditions.pop(); }, r => { r.name += '-other'; }, r => { r.reconciling = true; },
      r => { r.observedGeneration = '0'; }, r => { r.containers[0].image += 'x'; },
      r => { r.conditions[0].revisionReason = 'UNKNOWN'; }, r => { r.scaling.maxInstanceCount = 2; },
    ]) {
      const bad = clone(f);
      mutate(bad.createdRevision);
      assert.throws(() => step(bad, action));
    }
    step(f, action);
  }
});

test('second deployment pins the paired Job and restores both exact origin aliases', () => {
  const f = through(...forward, 'verify-live');
  f.oldRevision = clone(f.revisions.find(r => r.name === f.web.latestCreatedRevision));
  f.base = { ...f.base, ...f.release, revision: f.web.template.revision };
  f.release = fixture().release;
  Object.assign(f.release, { releaseId: 'second', sourceRevision: '7'.repeat(40),
    webImage: image('', '8'), analysisImage: image('-asr-job', '9'), staticFixtureSha256: 'd'.repeat(64) });
  assert.throws(() => step(clone(f), 'pause'), /analysis template drift/);
  f.base.analysisEntryStage = 'direct';
  const original = clone(f.analysis.template);
  for (const edit of [
    x => { x.base.analysisEntryStage = 'unknown'; },
    x => { x.analysis.template.template.containers[0].env.pop(); },
    x => { x.analysis.template.template.containers[0].env.at(-1).value = '[]'; },
    x => { x.analysis.template.template.containers[0].env.find(e => e.name === 'PROJED_MAIN_PUBLIC_ORIGIN').value = LEGACY_ENTRY_ORIGINS.main; },
  ]) {
    const bad = clone(f);
    edit(bad);
    assert.throws(() => step(bad, 'pause'), /analysis/);
  }
  for (const a of [...forward, 'verify-live', 'pause', 'hold', 'rollback-job', 'restore', 'verify-paused']) step(f, a);
  original.template.containers[0].command = ['node', 'dist-server/server/meetingAsrJob.js', '--check-only'];
  assert.deepEqual(f.analysis.template, original);
});

test('formal AI flags stay Web-only and maintenance rollback preserves the original disabled binary',()=>{
  const f=through(...forward,'verify-live');
  f.oldRevision=clone(f.revisions.find(r=>r.name===f.web.latestCreatedRevision));
  f.base={...f.base,...f.release,revision:f.web.template.revision,analysisEntryStage:'direct'};
  f.release={...fixture().release,releaseId:'ai',sourceRevision:'7'.repeat(40),webImage:image('','8'),analysisImage:image('-asr-job','9'),
    staticFixtureSha256:'d'.repeat(64),aiConnection:'enabled'};
  const oldBinding=JSON.parse(f.oldRevision.containers[0].env.find(e=>e.name==='PROJED_RUNTIME_BINDING_JSON').value);
  f.release.binding={...oldBinding,staticFixtureSha256:f.release.staticFixtureSha256};
  const changed=clone(f);changed.release.binding.databaseName='another';
  assert.throws(()=>step(changed,'pause'));
  const bad=clone(f);bad.release.aiConnection='local';assert.throws(()=>step(bad,'pause'));
  for(const action of [...forward,'verify-live'])step(f,action);
  const flags=Object.fromEntries(f.web.template.containers[0].env.map(e=>[e.name,e.value]));
  assert.equal(flags.PROJED_AI_ENABLED,'1');assert.equal(flags.PORTAL_AI_ENVIRONMENT,'production');
  assert.equal(flags.PROJED_AI_PLATFORM_SERVICE_SUBJECT,'101029748006912113815');
  assert.equal(f.analysis.template.template.containers[0].env.some(e=>/AI_ENABLED|AI_PLATFORM|LOCAL_WORKLOAD/.test(e.name)),false);
  for(const action of ['pause','hold','rollback-job','restore','verify-paused'])step(f,action);
  assert.equal(f.web.traffic[0].revision,f.base.revision);
  assert.equal(f.oldRevision.containers[0].env.some(e=>e.name==='PROJED_AI_ENABLED'),false);
});

test('renderer accepts only an explicit complete pre-AI prefix with AI disabled',()=>{
  const f=fixture();
  const binding=JSON.parse(f.web.template.containers[0].env.find(e=>e.name==='PROJED_RUNTIME_BINDING_JSON').value);
  binding.migrationSha256=Object.fromEntries(Object.entries(binding.migrationSha256).slice(0,61));
  const input={deploymentScope:'candidate',entryStage:'direct',migrationStage:'pre-ai',aiConnection:'disabled',
    sourceRevision:f.base.sourceRevision,releaseId:f.base.releaseId,binding,runtimeImage:f.base.webImage,
    analysisImage:f.base.analysisImage,jobsImage:image('-jobs','6'),audioBucket:MANAGED_MEETING_AUDIO_BUCKET};
  const plan=renderProjedCloudRun(input);
  assert.equal(plan.service.template.containers[0].env.find(e=>e.name==='PROJED_AI_ENABLED').value,'0');
  assert.throws(()=>renderProjedCloudRun({...input,aiConnection:'enabled'}));
  assert.throws(()=>renderProjedCloudRun({...input,migrationStage:'current'}));
});

test('65-row installed worker requires complete predecessor profile and cannot replace a current pair',()=>{
  const f=fixture();
  const binding=JSON.parse(f.web.template.containers[0].env.find(e=>e.name==='PROJED_RUNTIME_BINDING_JSON').value);
  binding.migrationSha256=Object.fromEntries(Object.entries(binding.migrationSha256).slice(0,65));
  binding.profileSha256='c0786f1aad997b27248fc19c65b8f07b04cdccebc23a50ef102bbf1e9b6649c9';
  const input={deploymentScope:'candidate',entryStage:'direct',migrationStage:'pre-board-scope',
    sourceRevision:f.base.sourceRevision,releaseId:f.base.releaseId,binding,runtimeImage:f.base.webImage,
    analysisImage:f.base.analysisImage,jobsImage:image('-jobs','6'),audioBucket:MANAGED_MEETING_AUDIO_BUCKET};
  assert.ok(renderProjedCloudRun(input).jobs.analysis);
  assert.throws(()=>renderProjedCloudRun({...input,migrationStage:'current'}));
  assert.throws(()=>renderProjedCloudRun({...input,binding:{...binding,profileSha256:'0'.repeat(64)}}));
  delete binding.migrationSha256[S3_MIGRATION_PATHS[64]];
  assert.throws(()=>renderProjedCloudRun(input));
});

for (const [count,stage,hash] of [
  [66,'pre-inbox','77fa27856821bc4592a8360753ce7cc161b4fedfa7e87c297a458748abdd4369'],
  [72,'pre-privacy','88146a6c570a98a2b519058b82b60b6be4d1a92096f5479253e916d128484fee'],
  [70,'pre-admission','87bf41ce1ca5a244d3af0f9ffc00beba80349a4ef5bd8e8c29ea131e0db663b9'],
  [68,'pre-notice','289b28676fcbcab9ea2b1e77be03e9323cd4e1c3b5ba052fbcdced3a255ae30a'],
]) test(count+'-row installed worker requires complete predecessor profile and cannot replace a current pair',()=>{
  const f=fixture();
  const binding=JSON.parse(f.web.template.containers[0].env.find(e=>e.name==='PROJED_RUNTIME_BINDING_JSON').value);
  binding.migrationSha256=Object.fromEntries(Object.entries(binding.migrationSha256).slice(0,count));
  binding.profileSha256=hash;
  const input={deploymentScope:'candidate',entryStage:'direct',migrationStage:stage,
    sourceRevision:f.base.sourceRevision,releaseId:f.base.releaseId,binding,runtimeImage:f.base.webImage,
    analysisImage:f.base.analysisImage,jobsImage:image('-jobs','6'),audioBucket:MANAGED_MEETING_AUDIO_BUCKET};
  assert.ok(renderProjedCloudRun(input).jobs.analysis);
  assert.throws(()=>renderProjedCloudRun({...input,migrationStage:'current'}));
  assert.throws(()=>renderProjedCloudRun({...input,binding:{...binding,profileSha256:'0'.repeat(64)}}));
  delete binding.migrationSha256[S3_MIGRATION_PATHS[count-1]];
  assert.throws(()=>renderProjedCloudRun(input));
});

test('release notice owner validates before writing and refuses stale generations', async () => {
  const { changeNotice } = await import('../../../scripts/lib/release-notice-owner.mjs');
  const release = 'a'.repeat(64);
  const schedule = { action:'schedule', generation:0, eventId:'9aec7363-62c8-4b04-bca8-bcf31a2436e0',
    scope:'writes', startsAt:'2030-01-01T03:00:00Z', expiresAt:'2030-01-01T03:10:00Z' };
  let calls = 0;
  const client = { async query(sql, args) {
    calls++;
    assert.match(sql,/generation = \$4/);
    assert.equal(args[1],release);
    return { rowCount:0 };
  } };
  for (const invalid of [{scope:'other'},{generation:-1},{action:'replace'},{eventId:release},{startsAt:'2030-02-30T03:00:00Z'}]) {
    await assert.rejects(changeNotice(client,release,{...schedule,...invalid}),/INPUT_INVALID/);
  }
  assert.equal(calls,0);
  await assert.rejects(changeNotice(client,release,schedule),/NOTICE_CONFLICT/);
  assert.equal(calls,1);
});

import {maintenanceReader} from '../../../scripts/plan-dev139-maintenance.mjs';
test('read failures stop planning without leaking credentials or replaying', async () => {
  for(const status of [401,403,404,503]) {
    let calls=0;
    const read=maintenanceReader('hidden',async()=>{ calls++; return new Response('hidden',{status}); });
    await assert.rejects(read('/jobs/hidden'),e=>e.message.includes('job GET HTTP '+status)&&!e.message.includes('hidden'));
    assert.equal(calls,1);
    if(status===404) assert.equal(await read('/jobs/hidden',true),null);
  }
  await assert.rejects(maintenanceReader('hidden',async()=>{throw new Error('hidden')})('/'),/transport failure/);
});

test('DEV151 checks both Web sources before maintenance and the actual traffic target on recovery', () => {
  const good = { sourceRevision: '59a1aac7d4e69b2b62348499956c1e5038e2f6aa' };
  const old = { sourceRevision: 'ec31a1098825479b1d506a2d690a517128b3d654' };
  const upgrade = { base: old, release: good };
  const downgrade = { base: good, release: old };
  const ancestry = sha => sha === good.sourceRevision;
  for (const pair of [upgrade, downgrade]) assert.throws(() => checkLoginSources('prepare', pair, ancestry), /DEV151/);
  assert.throws(() => checkLoginSources('restore', upgrade, ancestry), /DEV151/);
  assert.throws(() => checkLoginSources('activate', downgrade, ancestry), /DEV151/);
  checkLoginSources('restore', downgrade);
  checkLoginSources('activate', upgrade);
  checkLoginSources('hold', upgrade, () => false);
  checkLoginSources('prepare', { base: good, release: good });
});
