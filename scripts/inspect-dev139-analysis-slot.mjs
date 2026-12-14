import { readFileSync } from 'node:fs';
import { MANAGED_MEETING_AUDIO_BUCKET } from '../shared/dev139MeetingAudio.mjs';
import { CLOUD_RUN_TARGET as target } from './lib/dev139-cloud-run-plan.mjs';

const key = '_runtime/meeting-analysis-slot-v1';
const object = `https://storage.googleapis.com/storage/v1/b/${MANAGED_MEETING_AUDIO_BUCKET}/o/${encodeURIComponent(key)}`;
const job = `projects/${target.project}/locations/${target.region}/jobs/${target.analysisJob}`;
const executions = `${job}/executions/`;
const fields = 'name,job,completionTime,runningCount,reconciling,conditions(type,state)';
const metadata = 'fields=name,generation,timeCreated,size';

function requireProof(valid) {
  if (!valid) throw new Error('Analysis slot recovery evidence incomplete or changed');
}

async function read(response) {
  requireProof(response.status === 200);
  return response.json();
}

function requireTerminal(row) {
  const completed = row?.conditions?.filter(c => c.type === 'Completed');
  requireProof(row?.job === target.analysisJob && row.name?.startsWith(executions)
    && typeof row.completionTime === 'string' && Number.isFinite(Date.parse(row.completionTime))
    && (row.runningCount === undefined || row.runningCount === 0)
    && (row.reconciling === undefined || row.reconciling === false)
    && completed?.length === 1 && ['CONDITION_SUCCEEDED', 'CONDITION_FAILED'].includes(completed[0].state));
}

// A purged record alone is not proof. Only a maintenance operator who stopped
// both triggers may request this second path. Check every page, including
// unexpired deletions, bounded by the same Ready Job and latest execution.
async function confirmDrain(get, created) {
  const url = `https://run.googleapis.com/v2/${job}`;
  const snapshot = async () => {
    const value = await read(await get(url + '?fields=name,uid,etag,generation,observedGeneration,reconciling,terminalCondition,latestCreatedExecution'));
    const latest = value.latestCreatedExecution;
    requireProof(value.name === job && value.uid && value.etag && value.generation
      && value.observedGeneration === value.generation && !value.reconciling
      && value.terminalCondition?.type === 'Ready' && value.terminalCondition.state === 'CONDITION_SUCCEEDED'
      && /^projed-meeting-analysis-[a-z0-9-]{1,40}$/.test(latest?.name)
      && typeof latest.completionTime === 'string' && Date.parse(latest.completionTime) >= created);
    return { uid: value.uid, etag: value.etag, name: executions + latest.name };
  };
  const before = await snapshot();
  let foundLatest = false;
  const seen = new Set();
  let token = '';
  do {
    requireProof(typeof token === 'string' && !seen.has(token) && seen.size < 100);
    seen.add(token);
    const page = new URL(url + '/executions');
    page.searchParams.set('showDeleted', 'true');
    page.searchParams.set('fields', `nextPageToken,executions(${fields})`);
    if (token) page.searchParams.set('pageToken', token);
    const result = await read(await get(page.href));
    requireProof(Array.isArray(result.executions));
    for (const row of result.executions) {
      requireTerminal(row);
      if (row.name === before.name) foundLatest = true;
    }
    token = result.nextPageToken === undefined ? '' : result.nextPageToken;
  } while (token !== '');
  const after = await snapshot();
  requireProof(foundLatest && before.uid === after.uid && before.etag === after.etag && before.name === after.name);
}

// The operator's only network capability here is GET. A separately authorized
// operator must review the evidence and apply the conditional request, if needed.
export async function inspectAnalysisSlot(get, drainedMaintenance = false) {
  const first = await get(`${object}?${metadata}`);
  if (first.status === 404) return { renderOnly: true, status: 'absent' };
  const { name, generation, timeCreated, size } = await read(first);
  requireProof(name === key && typeof generation === 'string' && /^[1-9]\d{0,18}$/.test(generation)
    && BigInt(generation) <= 9_223_372_036_854_775_807n
    && typeof timeCreated === 'string' && Number(size) > 0 && Number(size) <= 256);
  const age = Date.parse(first.headers.get('date')) - Date.parse(timeCreated);
  requireProof(Number.isFinite(age));
  if (age < 720_000) return { renderOnly: true, status: 'recent' };
  const pinned = `${object}?ifGenerationMatch=${generation}`;
  const marker = await read(await get(pinned + '&alt=media'));
  requireProof(Object.keys(marker).length === 1 && typeof marker.execution === 'string'
    && /^projed-meeting-analysis-[a-z0-9-]{1,40}$/.test(marker.execution));
  const owner = executions + marker.execution;
  const response = await get(`https://run.googleapis.com/v2/${owner}?fields=${fields}`);
  if (response.status === 404 && drainedMaintenance === true) {
    await confirmDrain(get, Date.parse(timeCreated));
  } else {
    const execution = await read(response);
    requireProof(execution.name === owner);
    requireTerminal(execution);
    requireProof(Date.parse(execution.completionTime) >= Date.parse(timeCreated));
  }
  const current = await read(await get(`${pinned}&${metadata}`));
  requireProof(current.name === key && current.generation === generation && current.timeCreated === timeCreated);
  return { renderOnly: true, status: 'review-required', owner, generation,
    proof: response.status === 404 ? 'maintenance-drain' : 'terminal-owner',
    request: { method: 'DELETE', url: pinned } };
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    requireProof(!process.stdin.isTTY && (args.length === 0 || (args.length === 1 && args[0] === '--drained-maintenance')));
    const token = readFileSync(0, 'utf8').trim();
    requireProof(token.length > 0 && token.length < 8192 && !/\s/.test(token));
    const get = url => fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${token}`, 'Cache-Control': 'no-cache' } });
    console.log(JSON.stringify(await inspectAnalysisSlot(get, args.length === 1)));
  } catch {
    console.error('Cannot establish safe recovery. Leave the slot untouched.');
    process.exitCode = 1;
  }
}
