import { isDeepStrictEqual } from 'node:util';

import { MANAGED_DATABASE, assertManagedIamLogins } from '../../shared/dev139ManagedDatabase.mjs';
import { MANAGED_MEETING_AUDIO_BUCKET } from '../../shared/dev139MeetingAudio.mjs';
import { CLOUD_RUN_TARGET, renderProjedCloudRun } from './dev139-cloud-run-plan.mjs';
import { LEGACY_ENTRY_ORIGINS, LEGACY_ENTRY_TARGET } from './dev139-legacy-entry-plan.mjs';
import { S3_MIGRATION_PATHS } from './dev139-migration-paths.mjs';

const SHA256 = /^[a-f0-9]{64}$/;
const SOURCE_REVISION = /^[a-f0-9]{40}$/;
const RELEASE_ID = /^[a-z][a-z0-9-]{0,40}$/;
const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const INPUT_KEYS = ['analysisImage', 'baseline', 'binding', 'releaseId', 'sourceRevision'];
const BINDING_KEYS = ['cloudSqlInstance', 'connectionMode', 'databaseName', 'databasePort', 'iamLogins',
  'migrationSha256', 'profileSha256', 'runtimeRole', 'staticFixtureSha256'];
const JOB_NAME = `projects/${CLOUD_RUN_TARGET.project}/locations/${CLOUD_RUN_TARGET.region}/jobs/${CLOUD_RUN_TARGET.analysisJob}`;
const JOB_URL = `https://run.googleapis.com/v2/${JOB_NAME}?allowMissing=false&validateOnly=false`;

function invalid(message = 'Analysis Job update input is outside the ProJED contract') {
  throw Object.assign(new Error(message), { code: 'ANALYSIS_JOB_UPDATE_INVALID' });
}

function exactKeys(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join('|') !== [...keys].sort().join('|')) invalid();
}

function immutableAnalysisImage(image) {
  const prefix = `${CLOUD_RUN_TARGET.repository}/projed-prod-asr-job@sha256:`;
  if (typeof image !== 'string' || !image.startsWith(prefix) || !SHA256.test(image.slice(prefix.length))) invalid();
}

function parseBinding(value) {
  if (typeof value !== 'string' || value.length > 262_144) invalid();
  try { return JSON.parse(value); } catch { invalid(); }
}

function assertBaselineBinding(binding) {
  exactKeys(binding, BINDING_KEYS);
  try { assertManagedIamLogins(binding.iamLogins); } catch { invalid(); }
  if (binding.databaseName !== MANAGED_DATABASE.databaseName
      || binding.databasePort !== MANAGED_DATABASE.databasePort
      || binding.runtimeRole !== MANAGED_DATABASE.roles.runtime
      || binding.connectionMode !== MANAGED_DATABASE.host
      || binding.cloudSqlInstance !== MANAGED_DATABASE.cloudSqlInstance
      || !SHA256.test(binding.profileSha256 ?? '')
      || !SHA256.test(binding.staticFixtureSha256 ?? '')
      || !binding.migrationSha256 || typeof binding.migrationSha256 !== 'object'
      || Array.isArray(binding.migrationSha256)) invalid();
  const paths = Object.keys(binding.migrationSha256);
  if (paths.length === 0 || paths.length > S3_MIGRATION_PATHS.length
      || paths.some((path, index) => path !== S3_MIGRATION_PATHS[index])
      || Object.values(binding.migrationSha256).some(digest => !SHA256.test(digest ?? ''))) invalid();
  return paths.length;
}

function envMap(container) {
  if (!container || !Array.isArray(container.env)) invalid();
  const result = {};
  for (const item of container.env) {
    exactKeys(item, ['name', 'value']);
    if (typeof item.name !== 'string' || typeof item.value !== 'string' || Object.hasOwn(result, item.name)) invalid();
    result[item.name] = item.value;
  }
  return result;
}

function renderDesired({ analysisImage, binding, releaseId, sourceRevision }) {
  const placeholderDigest = '0'.repeat(64);
  try {
    return renderProjedCloudRun({
      deploymentScope: 'candidate', releaseId, sourceRevision, binding,
      runtimeImage: `${CLOUD_RUN_TARGET.repository}/projed-prod@sha256:${placeholderDigest}`,
      jobsImage: `${CLOUD_RUN_TARGET.repository}/projed-prod-jobs@sha256:${placeholderDigest}`,
      analysisImage, audioBucket: MANAGED_MEETING_AUDIO_BUCKET,
    }).jobs.analysis;
  } catch { invalid(); }
}

// Only the fixed, already deployed direct + legacy pair may be carried to the
// background Session resolver. Never copy arbitrary origins or Web-only flags.
export function readyTemplateRevision(web, revision) {
  if (web.latestReadyRevision === web.latestCreatedRevision) return web.latestReadyRevision;
  // A zero-traffic revision can be Ready but RETIRED. Keep the actual serving
  // pointer and independently bind the created revision to its provider GET.
  const prefix = web.name + '/revisions/';
  const only = web.traffic?.filter(t => t.percent === 100);
  const ready = type => revision?.conditions?.some(c => c.type === type && c.state === 'CONDITION_SUCCEEDED');
  if (only?.length !== 1 || web.latestReadyRevision !== prefix + only[0].revision
      || web.traffic.some(t => t.revision !== only[0].revision)
      || !web.trafficStatuses?.some(t => t.percent === 100 && prefix + t.revision === web.latestReadyRevision)
      || web.trafficStatuses.some(t => prefix + t.revision !== web.latestReadyRevision)
      || revision?.name !== web.latestCreatedRevision || revision.name !== prefix + web.template.revision
      || !revision.uid || !revision.generation || revision.generation !== revision.observedGeneration
      || revision.reconciling || revision.deleteTime || !ready('Ready') || !ready('ContainerReady')
      || !revision.conditions.some(c => c.type === 'Active' && c.state === 'CONDITION_FAILED' && c.revisionReason === 'RETIRED')
      || revision.scaling?.maxInstanceCount !== 1 || revision.scaling.minInstanceCount
      || revision.serviceAccount !== web.template.serviceAccount
      || !isDeepStrictEqual(revision.containers, web.template.containers)) return null;
  return revision.name;
}

function pairWithWeb(web, desired, binding, revision) {
  const service = `projects/${CLOUD_RUN_TARGET.project}/locations/${CLOUD_RUN_TARGET.region}/services/${CLOUD_RUN_TARGET.service}`;
  const template = web?.template;
  const container = template?.containers?.[0];
  const prefix = `${CLOUD_RUN_TARGET.repository}/projed-prod@sha256:`;
  if (web?.name !== service || web.reconciling || !web.generation || web.observedGeneration !== web.generation
      || web.terminalCondition?.type !== 'Ready' || web.terminalCondition?.state !== 'CONDITION_SUCCEEDED'
      || !web.latestReadyRevision?.startsWith(service + '/revisions/' + CLOUD_RUN_TARGET.service + '-')
      || !readyTemplateRevision(web, revision) || template?.scaling?.maxInstanceCount !== 1
      || template.labels?.['projed-source'] !== desired.labels['projed-source']
      || template.labels?.['projed-release'] !== desired.labels['projed-release']
      || template.serviceAccount !== desired.template.template.serviceAccount
      || container?.name !== 'projed' || !container.image?.startsWith(prefix)
      || !SHA256.test(container.image.slice(prefix.length))) invalid();
  const env = envMap(container);
  const worker = desired.template.template.containers[0];
  const common = envMap(worker);
  if (!isDeepStrictEqual(parseBinding(env.PROJED_RUNTIME_BINDING_JSON), binding)
      || env.PROJED_MEETING_AUDIO_BUCKET !== common.PROJED_MEETING_AUDIO_BUCKET
      || env.PROJED_SSO_BROKER_ORIGIN !== common.PROJED_SSO_BROKER_ORIGIN
      || env.PROJED_PUBLIC_APP_URL !== CLOUD_RUN_TARGET.publicOrigin) invalid();
  for (const [entry, direct] of [['main', CLOUD_RUN_TARGET.publicOrigin], ['quick', LEGACY_ENTRY_TARGET.upstream]]) {
    const primary = `PROJED_${entry.toUpperCase()}_PUBLIC_ORIGIN`;
    const secondary = `PROJED_${entry.toUpperCase()}_ADDITIONAL_PUBLIC_ORIGINS`;
    const alias = JSON.stringify([LEGACY_ENTRY_ORIGINS[entry]]);
    if (env[primary] !== direct || env[secondary] !== alias) invalid();
    worker.env.find(row => row.name === primary).value = direct;
    worker.env.push({ name: secondary, value: alias });
  }
  return { revision: web.latestCreatedRevision, image: container.image };
}

function validateBaseline(baseline, desired, paired) {
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)
      || baseline.name !== JOB_NAME || !UUID_V4.test(baseline.uid ?? '')
      || !/^[1-9][0-9]*$/.test(baseline.generation ?? '')
      || baseline.observedGeneration !== baseline.generation
      || baseline.reconciling === true
      || baseline.terminalCondition?.type !== 'Ready'
      || baseline.terminalCondition?.state !== 'CONDITION_SUCCEEDED'
      || (baseline.launchStage !== undefined && baseline.launchStage !== 'GA')
      || (baseline.annotations !== undefined
        && (!baseline.annotations || typeof baseline.annotations !== 'object'
          || Array.isArray(baseline.annotations) || Object.keys(baseline.annotations).length !== 0))
      || baseline.binaryAuthorization !== undefined
      || baseline.startExecutionToken !== undefined
      || baseline.runExecutionToken !== undefined
      || typeof baseline.etag !== 'string' || baseline.etag.length < 8 || baseline.etag.length > 2048
      || /[\r\n\p{Cc}]/u.test(baseline.etag)) invalid();

  exactKeys(baseline.labels, ['projed-release', 'projed-source', 'projed-task']);
  if (baseline.labels['projed-task'] !== 'dev-139'
      || !RELEASE_ID.test(baseline.labels['projed-release'] ?? '')
      || !SOURCE_REVISION.test(baseline.labels['projed-source'] ?? '')) invalid();

  if (!baseline.template || typeof baseline.template !== 'object' || Array.isArray(baseline.template)) invalid();
  const { client, clientVersion, ...baselineTemplate } = baseline.template;
  if ((client !== undefined && typeof client !== 'string')
      || (clientVersion !== undefined && typeof clientVersion !== 'string')) invalid();
  const containers = baselineTemplate.template?.containers;
  if (!Array.isArray(containers) || containers.length !== 1 || containers[0]?.name !== 'projed-analysis') invalid();
  const baselineContainer = containers[0];
  immutableAnalysisImage(baselineContainer.image);
  const environment = envMap(baselineContainer);
  const baselineBinding = parseBinding(environment.PROJED_RUNTIME_BINDING_JSON);
  const migrationCount = assertBaselineBinding(baselineBinding);

  const expectedTemplate = structuredClone(desired.template);
  expectedTemplate.template.containers[0].image = baselineContainer.image;
  const bindingVariable = expectedTemplate.template.containers[0].env.find(({ name }) => name === 'PROJED_RUNTIME_BINDING_JSON');
  if (!bindingVariable) invalid();
  bindingVariable.value = JSON.stringify(baselineBinding);
  if (paired && !isDeepStrictEqual(baselineTemplate, expectedTemplate)) {
    // First transition from the original Job. Validate the entire legacy
    // template too, so a partial transition or an extra origin cannot pass.
    const container = expectedTemplate.template.containers[0];
    container.env = container.env.filter(row => !row.name.endsWith('_ADDITIONAL_PUBLIC_ORIGINS'));
    for (const entry of ['main', 'quick']) {
      container.env.find(row => row.name === `PROJED_${entry.toUpperCase()}_PUBLIC_ORIGIN`).value = LEGACY_ENTRY_ORIGINS[entry];
    }
  }
  if (!isDeepStrictEqual(baselineTemplate, expectedTemplate)) invalid();
  return { baselineTemplate, baselineBinding, migrationCount, image: baselineContainer.image };
}

/**
 * Render a conditional Cloud Run v2 Job PATCH without making provider calls.
 * Cloud Run Jobs PATCH accepts a complete Job resource and an optional etag;
 * allowMissing=false prevents a stale plan from creating a replacement Job.
 */
export function renderAnalysisJobUpdate(input) {
  const paired = Object.hasOwn(input ?? {}, 'pairedWeb');
  exactKeys(input, paired ? [...INPUT_KEYS, 'pairedWeb', ...(Object.hasOwn(input, 'createdRevision') ? ['createdRevision'] : [])] : INPUT_KEYS);
  const { analysisImage, baseline, binding, releaseId, sourceRevision } = input;
  if (!RELEASE_ID.test(releaseId ?? '') || !SOURCE_REVISION.test(sourceRevision ?? '')) invalid();
  immutableAnalysisImage(analysisImage);
  const desired = renderDesired({ analysisImage, binding, releaseId, sourceRevision });
  const web = paired ? pairWithWeb(input.pairedWeb, desired, binding, input.createdRevision) : null;
  const validated = validateBaseline(baseline, desired, paired);

  const body = { name: JOB_NAME, labels: desired.labels, template: desired.template, etag: baseline.etag };
  return {
    renderOnly: true,
    action: 'update-existing-analysis-job',
    ...(web ? { pairedWeb: web } : {}),
    target: { name: JOB_NAME, uid: baseline.uid, generation: baseline.generation, etag: baseline.etag },
    baseline: {
      releaseId: baseline.labels['projed-release'], sourceRevision: baseline.labels['projed-source'],
      image: validated.image, migrationCount: validated.migrationCount,
    },
    candidate: { releaseId, sourceRevision, image: analysisImage, migrationCount: S3_MIGRATION_PATHS.length },
    request: { method: 'PATCH', url: JOB_URL, body },
    expectedReadback: {
      name: JOB_NAME, uid: baseline.uid, generationGreaterThan: baseline.generation,
      etagMustDifferFrom: baseline.etag, labels: desired.labels, template: desired.template,
      executeJob: false,
    },
    rollback: {
      requiresFreshReadbackAndEtag: true,
      bodyWithoutEtag: { name: JOB_NAME, labels: structuredClone(baseline.labels), template: validated.baselineTemplate },
    },
  };
}

