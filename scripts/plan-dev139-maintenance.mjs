import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { verifyPairedEvidence, verifyInstalledBaseline } from './lib/dev144-paired-proof.mjs';
import { MANAGED_DATABASE } from '../shared/dev139ManagedDatabase.mjs';
import { MANAGED_MEETING_AUDIO_BUCKET } from '../shared/dev139MeetingAudio.mjs';
import { CLOUD_RUN_TARGET } from './lib/dev139-cloud-run-plan.mjs';
import { probeHolding, planMaintenance, job, migration, scheduler, service } from './lib/dev139-maintenance.mjs';

function check(condition) {
  if (!condition) throw new Error('Incomplete or changing provider evidence');
}
const api = 'https://run.googleapis.com/v2/';
const cron = 'https://cloudscheduler.googleapis.com/v1/' + scheduler;
const json = path => JSON.parse(readFileSync(path, 'utf8'));

function artifact(pinPath, evidencePath) {
  const pin = json(pinPath);
  const bytes = readFileSync(evidencePath);
  check(createHash('sha256').update(bytes).digest('hex') === pin.evidenceSha256);
  const evidence = JSON.parse(bytes);
  const p = evidence.provider;
  check(p.status === 'SUCCESS' && pin.buildId === p.build && pin.sourceRevision === evidence.sourceRevision
    && pin.imageDigest === evidence.imageDigest && pin.bucket === p.storage.bucket
    && pin.object === p.storage.object && pin.generation === p.storage.generation);
  const images = p.buildImages.map(r => r.name.split(':')[0] + '@' + r.digest);
  const analysisImage = images.find(i => i.startsWith(CLOUD_RUN_TARGET.repository + '/projed-prod-asr-job@'));
  check(images.includes(pin.imageDigest) && analysisImage);
  return { evidence, images: { webImage: pin.imageDigest, analysisImage, sourceRevision: pin.sourceRevision } };
}

export function verifiedBaseline(web, worker) {
  const binding = verifyInstalledBaseline(worker);
  const webBinding = verifyInstalledBaseline(web);
  for (const evidence of [web, worker]) {
    check(/^[a-f0-9]{40}$/.test(evidence.sourceRevision) && evidence.provider.status === 'SUCCESS' && evidence.buildProof.every(proof =>
      proof.sourceRevision === evidence.sourceRevision && proof.releaseId === evidence.buildProof[0].releaseId
      && proof.web === 4 && proof.analysis === 1));
  }
  check(isDeepStrictEqual(binding, { ...webBinding, staticFixtureSha256: binding.staticFixtureSha256 }));
  return {
    sourceRevision: web.sourceRevision, releaseId: web.buildProof[0].releaseId,
    webImage: web.imageDigest, webBinding, analysisImage: worker.projectedPair.job,
    analysisBaseline: { sourceRevision: worker.sourceRevision, releaseId: worker.buildProof[0].releaseId, binding },
  };
}

export async function collectMaintenance(action, approved, get, probe) {
  const { base, release } = approved;
  const web = await get(api + service);
  const analysis = await get(api + job);
  const schedule = await get(cron);
  const oldRevision = await get(api + service + '/revisions/' + base.revision);
  const input = { base, release, web, analysis, schedule, oldRevision };
  if (web.latestCreatedRevision !== web.latestReadyRevision) {
    check(web.latestCreatedRevision === service + '/revisions/' + web.template.revision
      && /^projed-prod-[a-z0-9-]+$/.test(web.template.revision));
    input.createdRevision = await get(api + web.latestCreatedRevision);
  }
  const list = async (resource, key, fields) => {
    const rows = [], seen = new Set();
    let token = '';
    do {
      check(typeof token === 'string' && !seen.has(token) && seen.size < 100);
      seen.add(token);
      const url = new URL(api + resource + '/' + key);
      url.searchParams.set('fields', `nextPageToken,${key}(${fields})`);
      if (key === 'executions') url.searchParams.set('showDeleted', 'true');
      if (token) url.searchParams.set('pageToken', token);
      const page = await get(url.href);
      check(Array.isArray(page[key]));
      rows.push(...page[key]);
      token = page.nextPageToken ?? '';
    } while (token);
    return rows;
  };
  if (action !== 'pause') {
    const fields = 'name,completionTime,runningCount,reconciling,conditions(type,state)';
    input.executions = await list(job, 'executions', fields);
    const migrator = await get(api + migration);
    input.migrations = await list(migration, 'executions', fields);
    for (const [resource, rows] of [[analysis, input.executions], [migrator, input.migrations]]) {
      const latest = resource.latestCreatedExecution?.name;
      if (resource.executionCount || latest) check(latest && rows.some(r => r.name === resource.name + '/executions/' + latest));
    }
    const after = await get(api + migration);
    check(migrator.etag && after.etag === migrator.etag && after.executionCount === migrator.executionCount
      && after.latestCreatedExecution?.name === migrator.latestCreatedExecution?.name);
    input.revisions = await list(service, 'revisions', 'name,scaling,containers,reconciling,conditions(type,state,revisionReason)');
    input.slotAbsent = await get(`https://storage.googleapis.com/storage/v1/b/${MANAGED_MEETING_AUDIO_BUCKET}/o/_runtime%2Fmeeting-analysis-slot-v1?fields=generation`, true) === null;
    input.complete = true;
    if (['stage', 'pair', 'activate', 'rollback-job', 'restore'].includes(action)) {
      input.maintenanceObserved = await probe(CLOUD_RUN_TARGET.publicOrigin);
    }
  }
  const fresh = await get(api + job);
  check(analysis.etag && fresh.etag === analysis.etag && fresh.executionCount === analysis.executionCount
    && fresh.latestCreatedExecution?.name === analysis.latestCreatedExecution?.name
    && (await get(api + service)).etag === web.etag && (await get(cron)).state === 'PAUSED');
  return input;
}

// Run through the existing independent, authorized SQL observer, never the app
// pool. Count only runtime sessions, no session text or business records.
export function countQuery({ web, analysis }) {
  const values = [web.uid, web.generation, analysis.uid, analysis.generation];
  check(values.every(v => typeof v === 'string' && /^[0-9a-f-]+$/.test(v)));
  return `SELECT json_build_object('observedAt',clock_timestamp(),
'database',current_database(),'serviceUid','${web.uid}','serviceGeneration','${web.generation}',
'jobUid','${analysis.uid}','jobGeneration','${analysis.generation}','runtimeConnections',count(*))
FROM pg_catalog.pg_stat_activity WHERE usename='${MANAGED_DATABASE.iamLogins.runtime}';`;
}

export function maintenanceReader(token, request = fetch) {
  return async (url, allowMissing = false) => {
    const target = url.startsWith('https://storage.googleapis.com/') ? 'storage' : url === cron ? 'schedule' : url.includes('/revisions') ? 'revision'
      : url.includes('/executions') ? 'execution' : url.includes('/jobs/') ? 'job' : 'service';
    const stop = reason => { throw new Error('ProJED maintenance blocked: '+target+' GET '+reason); };
    let response;
    try {
      response = await request(url, { method:'GET', redirect:'error', signal:AbortSignal.timeout(15000),
        headers:{ Authorization:'Bearer '+token, 'Cache-Control':'no-cache' } });
    } catch (error) { stop(error?.name === 'TimeoutError' ? 'timeout, check connectivity' : 'transport failure, check connectivity'); }
    if (allowMissing && response.status === 404) return null;
    if (response.status !== 200) {
      const hint = response.status === 401 ? 'refresh login' : response.status === 403 ? 'check IAM'
        : response.status === 404 ? 'check target' : 'check provider status';
      stop('HTTP '+response.status+' '+hint);
    }
    try { return await response.json(); } catch { stop('invalid JSON, verify provider response'); }
  };
}

// Earliest protected main containing the verified login-source and generation checks.
const loginFloor = '59a1aac7d4e69b2b62348499956c1e5038e2f6aa';
function includesLoginFloor(sha) {
  return sha === loginFloor || spawnSync('git', ['--no-replace-objects', 'merge-base', '--is-ancestor', loginFloor, sha],
    { cwd: new URL('../', import.meta.url), stdio: 'ignore' }).status === 0;
}

export function checkLoginSources(action, { base, release }, includes = includesLoginFloor) {
  const sources = action === 'restore' ? [base] : action === 'prepare' ? [base, release]
    : action === 'activate' ? [release] : [];
  for (const { sourceRevision } of sources) {
    if (!/^[a-f0-9]{40}$/.test(sourceRevision) || !includes(sourceRevision))
      throw new Error('DEV151: verify Web source ancestry from 59a1aac7 before routing traffic');
  }
}

if (import.meta.main) {
  try {
    const [action, configPath, output, counts] = process.argv.slice(2);
    check(configPath && output && !process.stdin.isTTY);
    const cfg = json(configPath);
    const old = artifact(cfg.active, cfg.activeEvidence);
    const next = artifact(cfg.candidate, cfg.candidateEvidence);
    const p = old.evidence.provider;
    const proofs = next.evidence.buildProof;
    check(proofs.length === 2 && proofs.every(x => x.web === 4 && x.analysis === 1
      && x.sourceRevision === next.images.sourceRevision && x.releaseId === proofs[0].releaseId
      && x.staticFixtureSha256 === proofs[0].staticFixtureSha256));
    const approved = {
      base: { ...old.images, analysisEntryStage: cfg.analysisEntryStage, revision: p.traffic.revision, releaseId: p.traffic.revision.slice(CLOUD_RUN_TARGET.service.length + 1),
        serviceUid: cfg.serviceUid, jobUid: cfg.jobUid },
      release: { ...next.images, releaseId: proofs[0].releaseId, staticFixtureSha256: proofs[0].staticFixtureSha256 },
    };
    if (cfg.activeAnalysis || cfg.activeAnalysisEvidence) {
      const worker = artifact(cfg.activeAnalysis, cfg.activeAnalysisEvidence);
      Object.assign(approved.base, verifiedBaseline(old.evidence, worker.evidence));
    }
    if(cfg.aiConnection!==undefined||cfg.candidateBinding!==undefined){
      // A schema-changing package must carry the exact binding extracted by
      // both immutable image checks; a local config/hash cannot invent it.
      check(proofs.every(x=>x.binding&&isDeepStrictEqual(x.binding,proofs[0].binding)));
      const binding=verifyPairedEvidence(next.evidence);
      check(binding.staticFixtureSha256===proofs[0].staticFixtureSha256);
      if(cfg.candidateBinding!==undefined)check(isDeepStrictEqual(json(cfg.candidateBinding),binding));
      approved.release.binding=binding;
      if(cfg.aiConnection!==undefined){
        check(['enabled','disabled'].includes(cfg.aiConnection));
        approved.release.aiConnection=cfg.aiConnection;
      }
    }
    checkLoginSources(action, approved);
    const token = readFileSync(0, 'utf8').trim();
    if (!token || token.length >= 8192 || /\s/.test(token)) throw new Error('ProJED maintenance blocked: refresh login');
    const get = maintenanceReader(token);
    const probe = probeHolding;
    const input = await collectMaintenance(action, approved, get, probe);
    if (counts) {
      const receipt = json(counts);
      // The instance identity must come from the independent observer's
      // connection target, not a SQL literal or an assumed server GUC.
      check(receipt.instance === MANAGED_DATABASE.cloudSqlInstance);
      input.connections = { ...receipt.result, instance: receipt.instance };
    }
    const result = action === 'count-query' ? { renderOnly: true, target: MANAGED_DATABASE.cloudSqlInstance, sql: countQuery(input) } : planMaintenance(action, input);
    writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ action, renderOnly: true, serviceGeneration: input.web.generation,
      jobGeneration: input.analysis.generation, revision: input.web.latestReadyRevision, scheduler: input.schedule.state,
      executionCount: input.executions?.length, revisionCount: input.revisions?.length, mutationSent: false }));
  } catch (error) {
    console.error(error?.message?.startsWith('ProJED maintenance blocked:') ? error.message : 'Cannot verify ProJED maintenance inputs');
    process.exitCode = 1;
  }
}
