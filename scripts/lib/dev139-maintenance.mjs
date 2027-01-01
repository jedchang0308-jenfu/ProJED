import { createHash } from 'node:crypto';
import { LEGACY_ENTRY_ORIGINS } from './dev139-legacy-entry-plan.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import { CLOUD_RUN_TARGET as c, renderProjedCloudRun } from './dev139-cloud-run-plan.mjs';
import { MANAGED_DATABASE } from '../../shared/dev139ManagedDatabase.mjs';
import { MANAGED_MEETING_AUDIO_BUCKET } from '../../shared/dev139MeetingAudio.mjs';
import { readyTemplateRevision, renderAnalysisJobUpdate } from './dev139-analysis-job-update.mjs';
import { productionAiEnvironment } from '../../shared/projedAiDeployment.mjs';

const root = `projects/${c.project}/locations/${c.region}`;
export const service = root + '/services/' + c.service;
export const job = root + '/jobs/' + c.analysisJob;
export const migration = root + '/jobs/projed-prod-migration';
export const scheduler = root + '/jobs/' + c.recoveryScheduler;
const prefix = service + '/revisions/';
const tag = 'dev139-origin-cutover';
const type = 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION';
const check = ['node', 'dist-server/server/meetingAsrJob.js', '--check-only'];
const copy = globalThis.structuredClone;
const traffic = (revision, tagged) => [{ type, revision, percent: 100 }, ...(tagged ? [{ type, revision, tag }] : [])];

// Serialize a fixed, self-contained browser script. Hash exactly the LF-normalized
// bytes served by the node -e command, independent of the operator checkout.
function holdingPage() {
  const button = document.querySelector('button');
  const message = document.querySelector('[role=status]');
  let timer, flight, leaving = false, after = 0;
  function suspend() {
    clearTimeout(timer);
    flight?.abort();
    flight = undefined;
    button.disabled = !navigator.onLine || leaving;
    if (!navigator.onLine) message.textContent = '目前離線，連線恢復後會再檢查。';
  }
  function timestamp(value) {
    if (typeof value !== 'string') return NaN;
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return NaN;
    const iso = new Date(ms).toISOString();
    return value === iso || value === iso.replace('.000Z', 'Z') ? ms : NaN;
  }
  async function verify() {
    if (flight || leaving) return;
    if (document.hidden || !navigator.onLine) return suspend();
    clearTimeout(timer);
    if (after > Date.now()) {
      message.textContent = '尚未確認服務恢復，稍後會再檢查。';
      timer = setTimeout(verify, after - Date.now());
      return;
    }
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    flight = request;
    button.disabled = true;
    message.textContent = '正在確認服務狀態…';
    try {
      const response = await fetch('/api/service-status', {
        cache:'no-store', credentials:'omit', redirect:'error',
        signal,
      });
      signal.throwIfAborted();
      const seconds = Number(response.headers.get('retry-after'));
      if (Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 2147483) after = Date.now() + seconds * 1000;
      if (response.status === 200 && response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json') {
        const data = await response.json();
        signal.throwIfAborted();
        if (document.hidden || !navigator.onLine) return suspend();
        const now = Date.now(), updated = timestamp(data.updatedAt), expires = timestamp(data.expiresAt);
        if (data.version === 1 && data.state === 'ready' && data.scope === 'all' &&
            typeof data.eventId === 'string' && data.eventId.trim() &&
            updated <= now + 2000 && updated < expires && expires > now) {
          leaving = true;
          location.replace(location.pathname === '/quick-task/' ? '/quick-task/' : '/');
          return;
        }
      }
    } catch { /* An unavailable or malformed status cannot confirm recovery. */ }
    if (request.signal.aborted) return;
    flight = undefined;
    message.textContent = '尚未確認服務恢復，稍後會再檢查。';
    button.disabled = false;
    timer = setTimeout(verify, after > Date.now() ? after - Date.now() : 60000);
  }
  button.onclick = verify;
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : verify());
  window.addEventListener('offline', suspend);
  window.addEventListener('online', verify);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', event => { if (event.persisted) return verify(); });
  if (!document.hidden && navigator.onLine) timer = setTimeout(verify, 60000);
  else suspend();
}

const pageScript = '(' + holdingPage.toString().replaceAll('\r\n', '\n') + ')()';
const scriptHash = createHash('sha256').update(pageScript).digest('base64');
const holdingHtml = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ProJet 維護中</title><main><h1>ProJet 維護中</h1><p>請保留原本的編輯頁面，已送出的內容請勿重複送出。</p><p role="status">每 60 秒自動檢查一次。</p><button type="button">立即檢查</button><noscript><a href="/">回首頁</a></noscript></main><script>${pageScript}</script></html>`;

// This entrypoint never imports the app, a driver, or an upstream relay.
// Keep the startup probe separate from public readiness.
export const responder = `require("node:http").createServer((req,res)=>{
  const probe=req.url==="/_projed_hold" && req.method==="GET";
  const path=req.url.split("?")[0];
  const headers={"Cache-Control":"no-store","Retry-After":"60"};
  if(path.startsWith("/api/")){
    const now=Date.now();
    const code="SERVICE_MAINTENANCE";
    res.writeHead(503,{...headers,"Content-Type":"application/json"});
    return res.end(JSON.stringify({code,retryAfterSeconds:60,error:{code,retryable:true,retryAfterMs:60000},
      ...(path==="/api/service-status" && {version:1,state:"maintenance",scope:"all",eventId:"projet-hold",
        updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+90000).toISOString()})}));
  }
  if(!probe && req.headers.accept?.includes("text/html")){
    res.writeHead(503, { ...headers, 'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; connect-src 'self'; script-src 'sha256-${scriptHash}'; base-uri 'none'; frame-ancestors 'none'" })
    return res.end(${JSON.stringify(holdingHtml)})
  }
  res.writeHead(probe?200:503,{"Cache-Control":"no-store","Retry-After":"60","Content-Type":"text/plain"});
  res.end("ProJED maintenance");
}).listen(Number(process.env.PORT),"0.0.0.0")`;

function guard(ok, reason) {
  if (!ok) throw new Error('ProJED maintenance blocked: ' + reason);
}
function ready(r, name) {
  guard(r?.name === name && r.uid && r.etag && r.generation && r.generation === r.observedGeneration
    && !r.reconciling && !r.deleteTime && r.terminalCondition?.type === 'Ready'
    && r.terminalCondition.state === 'CONDITION_SUCCEEDED', 'unsettled resource');
}
function normalized(template) {
  const result = copy(template);
  delete result.client;
  delete result.clientVersion;
  return result;
}
function env(container, name) {
  const found = container.env.filter(row => row.name === name);
  guard(found.length === 1 && typeof found[0].value === 'string', 'environment drift');
  return found[0];
}
function parked(template) {
  const value = copy(template);
  // Pin the flag in command. RunJob overrides can replace args, not command.
  value.template.containers[0].command = [...check];
  return value;
}

function buildPair(input) {
  const { base, release } = input;
  const { sourceRevision, releaseId, webImage, analysisImage, staticFixtureSha256 } = release;
  guard(/^projed-prod-[a-z0-9-]+$/.test(base.revision) && base.revision.length <= 63
    && /^[a-z][a-z0-9-]{0,33}$/.test(releaseId) && /^[a-f0-9]{64}$/.test(staticFixtureSha256)
    && base.webImage !== webImage && base.analysisImage !== analysisImage
    && webImage.startsWith(c.repository + '/projed-prod@sha256:') && /^[a-f0-9]{64}$/.test(webImage.split(':').at(-1))
    && analysisImage.startsWith(c.repository + '/projed-prod-asr-job@sha256:') && /^[a-f0-9]{64}$/.test(analysisImage.split(':').at(-1)), 'release identity');
  const old = input.oldRevision;
  guard(old.name === prefix + base.revision && old.labels['projed-source'] === base.sourceRevision
    && old.labels['projed-release'] === base.releaseId && old.containers.length === 2
    && old.containers[0].image === base.webImage && old.scaling.maxInstanceCount === 1
    && !old.scaling.minInstanceCount && old.containers[1].name === 'cloud-sql-proxy'
    && old.containers[1].args.includes('--max-connections=5'), 'original revision');
  const original = Object.fromEntries(['labels', 'scaling', 'vpcAccess', 'timeout', 'serviceAccount',
    'containers', 'executionEnvironment', 'maxInstanceRequestConcurrency'].map(k => [k, copy(old[k])]));
  original.revision = base.revision;
  const next = copy(original);
  next.revision = c.service + '-' + releaseId;
  next.labels = { ...next.labels, 'projed-source': sourceRevision, 'projed-release': releaseId };
  const app = next.containers[0];
  app.image = webImage;
  const row = env(app, 'PROJED_RUNTIME_BINDING_JSON');
  const oldBinding = JSON.parse(row.value);
  if (base.webBinding !== undefined) guard(equal(base.webBinding, oldBinding), 'original Web binding drift');
  if(Object.keys(oldBinding.migrationSha256).length===61){
    guard(release.aiConnection==='disabled'&&release.binding!==undefined,'stage compatible disabled binary first');
  }
  const binding = release.binding === undefined ? { ...oldBinding, staticFixtureSha256 } : copy(release.binding);
  guard(binding.staticFixtureSha256===staticFixtureSha256,'candidate static binding');
  if(release.binding!==undefined) {
    // Validate using the same source-owned formal renderer, then permit only a
    // forward migration suffix on the same database, roles and IAM logins.
    renderProjedCloudRun({deploymentScope:'candidate',entryStage:'direct',
      sourceRevision,releaseId,binding,runtimeImage:webImage,analysisImage,
      audioBucket:MANAGED_MEETING_AUDIO_BUCKET,jobsImage:c.repository+'/projed-prod-jobs@sha256:'+'0'.repeat(64)});
    const withoutSchema=value=>Object.fromEntries(Object.entries(value).filter(([key])=>!['profileSha256','migrationSha256','staticFixtureSha256'].includes(key)));
    guard(equal(withoutSchema(binding),withoutSchema(oldBinding))
      &&Object.entries(oldBinding.migrationSha256).every(([path,hash])=>binding.migrationSha256[path]===hash),'schema binding drift');
  }
  row.value = JSON.stringify(binding);
  if(release.aiConnection!==undefined) {
    guard(base.analysisEntryStage==='direct','AI requires canonical direct origins');
    const flags=productionAiEnvironment(release.aiConnection);
    app.env=app.env.filter(item=>!flags.some(flag=>flag.name===item.name));
    app.env.push(...flags);
  }
  // Pin the previous Job shape before the first change and retain it for rollback.
  const entryStage = base.analysisEntryStage === undefined ? 'legacy' : base.analysisEntryStage;
  guard(entryStage === 'legacy' || entryStage === 'direct', 'analysis baseline');
  // A previous Web-only rollout can leave the worker on an older static tree.
  // Only its verified source, release and static hash may differ, never its DB contract.
  const worker = base.analysisBaseline ?? { sourceRevision: base.sourceRevision, releaseId: base.releaseId, binding: oldBinding };
  guard(equal(worker.binding, { ...oldBinding, staticFixtureSha256: worker.binding.staticFixtureSha256 }), 'analysis binding drift');
  const originalJob = renderProjedCloudRun({ deploymentScope: 'candidate', entryStage,
    ...(Object.keys(oldBinding.migrationSha256).length===61?{migrationStage:'pre-ai'}:
      Object.keys(oldBinding.migrationSha256).length===65?{migrationStage:'pre-board-scope'}:
      Object.keys(oldBinding.migrationSha256).length===66?{migrationStage:'pre-inbox'}:
      Object.keys(oldBinding.migrationSha256).length===68?{migrationStage:'pre-notice'}:
      Object.keys(oldBinding.migrationSha256).length===70?{migrationStage:'pre-admission'}:
      Object.keys(oldBinding.migrationSha256).length===72?{migrationStage:'pre-privacy'}:{}),
    sourceRevision: worker.sourceRevision, releaseId: worker.releaseId, binding: worker.binding,
    runtimeImage: base.webImage, analysisImage: base.analysisImage, audioBucket: MANAGED_MEETING_AUDIO_BUCKET,
    jobsImage: c.repository + '/projed-prod-jobs@sha256:' + '0'.repeat(64) }).jobs.analysis;
  if (entryStage === 'direct') {
    for (const entry of ['main', 'quick']) {
      originalJob.template.template.containers[0].env.push({
        name: 'PROJED_' + entry.toUpperCase() + '_ADDITIONAL_PUBLIC_ORIGINS',
        value: JSON.stringify([LEGACY_ENTRY_ORIGINS[entry]]),
      });
    }
  }
  guard(originalJob.template.template.serviceAccount === old.serviceAccount, 'service account');
  const hold = { revision: c.service + '-hold-' + releaseId, serviceAccount: old.serviceAccount,
    executionEnvironment: old.executionEnvironment, scaling: { maxInstanceCount: 1 },
    timeout: old.timeout, maxInstanceRequestConcurrency: old.maxInstanceRequestConcurrency,
    containers: [{ name: 'projed', image: base.webImage, command: ['node', '-e', responder],
      ports: app.ports, resources: app.resources,
      startupProbe: { ...app.startupProbe, httpGet: { path: '/_projed_hold', port: 8080 } } }] };
  return { original, next, hold, originalJob, binding };
}

function routes(web, revision, tagged) {
  const wanted = traffic(revision, tagged);
  const actual = web.trafficStatuses?.map(t => {
    const r = { ...t };
    delete r.uri;
    return r;
  });
  const merged = [{ ...wanted[0], ...(tagged ? { tag } : {}) }];
  return equal(web.traffic, wanted) && (equal(actual, wanted) || equal(actual, merged));
}

function executions(rows, parent) {
  guard(Array.isArray(rows) && rows.every(r => r.name.startsWith(parent + '/executions/')
    && Number.isFinite(Date.parse(r.completionTime)) && !r.runningCount && !r.reconciling
    && r.conditions.some(x => x.type === 'Completed' && ['CONDITION_SUCCEEDED', 'CONDITION_FAILED'].includes(x.state))),
  'unfinished execution');
}

// The DB observer is separate from both app pools. Require a fresh observation
// made after the control-plane transition, not a historical or missing count.
function zeroConnections(input, now) {
  const z = input.connections;
  const { web, analysis } = input;
  const time = Date.parse(z?.observedAt);
  guard(z?.instance === MANAGED_DATABASE.cloudSqlInstance && z.database === MANAGED_DATABASE.databaseName
    && z.runtimeConnections === 0 && z.serviceUid === web.uid && z.serviceGeneration === web.generation
    && z.jobUid === analysis.uid && z.jobGeneration === analysis.generation
    && time >= Date.parse(web.updateTime) && time >= Date.parse(analysis.updateTime)
    && time <= now && now - time <= 60_000, 'fresh zero runtime connections required');
}

export function planMaintenance(action, input, now = Date.now()) {
  const { web, analysis, revisions, release, base } = input;
  ready(web, service);
  ready(analysis, job);
  const target = readyTemplateRevision(web, input.createdRevision);
  guard(web.uid === base.serviceUid && analysis.uid === base.jobUid && target
    && input.schedule?.name === scheduler && input.schedule.state === 'PAUSED', 'identity or scheduler drift');
  const { original, next, hold, originalJob, binding } = buildPair(input);
  const current = normalized(web.template);
  const oldServing = routes(web, original.revision, true);
  const nextServing = routes(web, next.revision, true);
  const holding = routes(web, hold.revision, false);
  guard(oldServing || nextServing || holding, 'unexpected tag or traffic');
  const latest = value => target === prefix + value.revision && equal(current, value);
  guard(latest(original) || latest(next) || latest(hold), 'template drift');
  const jobTemplate = normalized(analysis.template);
  const oldJob = equal(analysis.labels, originalJob.labels) && equal(jobTemplate, originalJob.template);
  const oldParked = equal(analysis.labels, originalJob.labels) && equal(jobTemplate, parked(originalJob.template));
  const desired = latest(next) ? renderAnalysisJobUpdate({
    baseline: { ...analysis, labels: originalJob.labels, template: originalJob.template },
    binding, sourceRevision: release.sourceRevision, releaseId: release.releaseId,
    analysisImage: release.analysisImage, pairedWeb: web, createdRevision: input.createdRevision,
  }).request.body : null;
  const newJob = desired && equal(analysis.labels, desired.labels) && equal(jobTemplate, desired.template);
  const newParked = desired && equal(analysis.labels, desired.labels) && equal(jobTemplate, parked(desired.template));
  guard((oldJob || oldParked || newJob || newParked) && !analysis.startExecutionToken
    && !analysis.runExecutionToken && !analysis.binaryAuthorization, 'analysis template drift');
  const result = { action, renderOnly: true, executeJob: false, serviceEtag: web.etag, jobEtag: analysis.etag };
  const patch = (resource, changes) => ({ ...result, request: { method: 'PATCH',
    url: 'https://run.googleapis.com/v2/' + resource.name + '?allowMissing=false'
      + (resource === web ? '&updateMask=' + Object.keys(changes).join(',') : ''),
    body: { name: resource.name, etag: resource.etag, ...changes } } });
  if (action === 'pause') {
    guard((oldJob && oldServing && latest(original)) || (newJob && (holding || nextServing)), 'pause order');
    return patch(analysis, { labels: analysis.labels, template: parked(jobTemplate) });
  }
  executions(input.executions, job);
  executions(input.migrations, migration);
  guard(input.slotAbsent === true && input.complete === true && revisions.length > 0, 'incomplete drain');
  const allowed = [oldServing ? original : nextServing ? next : hold];
  if (latest(hold)) allowed.push(hold);
  if (latest(next) && holding && !['restore', 'rollback-job'].includes(action)) allowed.push(next);
  const active = new Set();
  for (const r of revisions) {
    const condition = r.conditions.find(x => x.type === 'Active');
    guard(r.name.startsWith(prefix) && !r.reconciling && condition, 'revision state');
    if (condition.state === 'CONDITION_FAILED' && condition.revisionReason === 'RETIRED') continue;
    const known = allowed.find(t => r.name === prefix + t.revision);
    guard(condition.state === 'CONDITION_SUCCEEDED' && known && r.scaling?.maxInstanceCount === 1
      && equal(r.containers, known.containers), 'other connectable revision');
    active.add(r.name);
  }
  guard(active.has(prefix + allowed[0].revision)
    && revisions.some(r => r.name === input.oldRevision.name), 'missing serving or previous revision');
  if (action === 'verify-paused') {
    guard(oldParked && oldServing, 'old worker is not parked');
    return result;
  }
  if (action === 'prepare') {
    guard(oldServing && oldParked && latest(original), 'prepare order');
    return patch(web, { template: hold, traffic: web.traffic });
  }
  if (action === 'hold') {
    guard((latest(hold) && oldServing && oldParked) || (latest(next) && nextServing && newParked), 'hold order');
    guard(revisions.some(r => r.name === prefix + hold.revision && equal(r.containers, hold.containers)),
      'unverified holding revision');
    return patch(web, { traffic: traffic(hold.revision, false) });
  }
  if (action === 'verify-live') {
    guard(nextServing && latest(next) && newJob, 'pair not live');
    return result;
  }
  guard(holding && input.maintenanceObserved === true, 'maintenance required');
  if (action === 'stage') {
    guard(latest(hold) && oldParked, 'stage order');
    zeroConnections(input, now);
    return patch(web, { template: next, labels: next.labels, traffic: web.traffic });
  }
  if (action === 'pair' || action === 'activate') {
    guard(revisions.some(r => r.name === prefix + next.revision && equal(r.containers, next.containers)
      && r.scaling?.maxInstanceCount === 1), 'candidate readback drift');
  }
  if (action === 'pair') {
    guard(latest(next) && oldParked, 'pair order');
    return patch(analysis, { labels: desired.labels, template: desired.template });
  }
  if (action === 'activate') {
    guard(latest(next) && newJob, 'pair required');
    return patch(web, { traffic: traffic(next.revision, true) });
  }
  if (action === 'rollback-job') {
    guard(newParked, 'park new worker first');
    zeroConnections(input, now);
    return patch(analysis, { labels: originalJob.labels, template: parked(originalJob.template) });
  }
  guard(action === 'restore' && oldParked, 'restore requires parked old worker');
  zeroConnections(input, now);
  return patch(web, { traffic: traffic(original.revision, true) });
}

export async function probeHolding(origin, read = fetch) {
  let legacy;
  for (const [path, accept] of [['/', 'text/plain'], ['/api/service-status', 'application/json'], ['/api/v1/session', 'application/json'], ['/', 'text/html']]) {
    const response = await read(origin + path, { redirect: 'error', signal: AbortSignal.timeout(10000), cache: 'no-store', headers: { accept } });
    if (response.status !== 503 || response.headers.has('set-cookie') || response.headers.get('cache-control') !== 'no-store'
      || response.headers.get('retry-after') !== '60') return false;
    const body = await response.text();
    const type = response.headers.get('content-type')?.split(';')[0];
    const old = type === 'text/plain' && body === 'ProJED maintenance';
    if (accept === 'text/plain') { if (!old) return false; continue; }
    legacy ??= old;
    if (legacy !== old) return false;
    if (old) continue;
    if (type !== accept) return false;
    if (type === 'text/html') {
      if (!body.includes('<h1>ProJet 維護中</h1>') || !body.includes('60 秒')) return false;
    } else {
      let data;
      try { data = JSON.parse(body); } catch { return false; }
      const now = Date.now();
      if (data?.code !== 'SERVICE_MAINTENANCE' || data.error?.code !== data.code || data.retryAfterSeconds !== 60) return false;
      if (path === '/api/service-status' && !(data.version === 1 && data.state === 'maintenance' && data.scope === 'all'
        && data.eventId === 'projet-hold' && Date.parse(data.updatedAt) <= now + 2000 && Date.parse(data.updatedAt) < Date.parse(data.expiresAt) && Date.parse(data.expiresAt) > now)) return false;
    }
  }
  return true;
}
