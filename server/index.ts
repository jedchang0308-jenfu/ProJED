import { proJetSetting } from './proJetSetting.js';
import { readFileSync } from 'node:fs';

import { loadRuntimeConfig, sha256 } from './config.js';
import { RuntimeDatabase, type ExpectedMigration } from './db.js';
import { createKernelHttpServer } from './http.js';
import { createRuntimeSessionAuth } from './runtimeSessionAuth.js';
import { runtimeMigrationPolicy } from './migrationCompatibility.js';
import { awaitDatabaseStartup } from './startup.js';
import {createQualifiedCloudRagProvider} from './geminiRagProvider.js';
import {CURRENT_RAG_BINDING} from './ragRuntimeBinding.js';
import {createManagedMeetingAudioStorage} from './meetingAudioStorage.js';
import {createServiceAccessTokenProvider} from './serviceAccessToken.js';
import {CURRENT_MEETING_LLM_BINDING} from './meetingLlmRuntimeBinding.js';
import {createQualifiedMeetingSynthesisProvider} from './meetingSynthesisCloudProvider.js';
import {CURRENT_MEETING_ASR_BINDING} from './meetingAsrRuntimeBinding.js';
import {createQualifiedMeetingUploadRepository} from './meetingUpload.js';
import {CURRENT_MEETING_JOB_BINDING} from './meetingJobRuntimeBinding.js';
import {createMeetingJobDispatcher} from './meetingJobDispatch.js';
import { CURRENT_LEGACY_ENTRY_BINDING } from './legacyEntryBinding.js';
import { createLegacyEntryRequestPreparer } from './legacyEntryOrigin.js';

async function main(): Promise<void> {
  const config = loadRuntimeConfig();
  const expectedMigrations: ExpectedMigration[] = config.profile.migrations.map(({ version, path }) => {
    const checksum = sha256(readFileSync(path));
    if (config.binding.migrationSha256[path] !== checksum) throw new Error(`Migration source changed: ${version}`);
    return { version, checksum };
  });
  const database = new RuntimeDatabase(config);
  const auth = createRuntimeSessionAuth(config, database);
  const migrationPolicy = runtimeMigrationPolicy(auth.originSwitchCampaign,auth.ai!==undefined);
  await awaitDatabaseStartup(() => database.assertRuntimeBoundary(expectedMigrations, migrationPolicy), {
    onWait: info => console.log(JSON.stringify({ event: 'projed_kernel_database_startup_wait', ...info })),
  });
  const meetingSynthesisProvider = CURRENT_MEETING_LLM_BINDING === null ? undefined
    : createQualifiedMeetingSynthesisProvider({binding:CURRENT_MEETING_LLM_BINDING,
      getAccessToken:createServiceAccessTokenProvider()});
  const http = createKernelHttpServer(config, database, expectedMigrations, {
    prepareLegacyEntry: createLegacyEntryRequestPreparer(CURRENT_LEGACY_ENTRY_BINDING),
    ...auth,
    ragProvider:CURRENT_RAG_BINDING===null?undefined:createQualifiedCloudRagProvider({binding:CURRENT_RAG_BINDING,
      getAccessToken:createServiceAccessTokenProvider()}),
    meetingSynthesisProvider,
    meetingSynthesisModel:'gemini-3.5-flash',
    meetingUploads:createQualifiedMeetingUploadRepository(CURRENT_MEETING_ASR_BINDING,proJetSetting(process.env, 'MEETING_AUDIO_BUCKET')),
    meetingJobDispatcher:CURRENT_MEETING_JOB_BINDING===null?undefined
      :createMeetingJobDispatcher(CURRENT_MEETING_JOB_BINDING,{getAccessToken:createServiceAccessTokenProvider()}),
    meetingAudioStorage:createManagedMeetingAudioStorage(proJetSetting(process.env, 'MEETING_AUDIO_BUCKET'),createServiceAccessTokenProvider()),
  });
  const address = await http.listen();
  console.log(JSON.stringify({ event: 'projed_kernel_ready', entry: config.entry, host: address.host, port: address.port }));

  let stopping = false;
  const stop = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    const forced = setTimeout(() => process.exit(1), config.profile.runtime.timeouts.shutdownMillis);
    forced.unref();
    try {
      await http.shutdown();
      console.log(JSON.stringify({ event: 'projed_kernel_stopped', signal }));
      clearTimeout(forced);
    } catch (error) {
      console.error(JSON.stringify({ event: 'projed_kernel_shutdown_failed', signal, code: (error as NodeJS.ErrnoException).code ?? 'UNKNOWN' }));
      process.exitCode = 1;
    }
  };
  process.once('SIGTERM', () => void stop('SIGTERM'));
  process.once('SIGINT', () => void stop('SIGINT'));
}

void main().catch((error: unknown) => {
  console.error(JSON.stringify({ event: 'projed_kernel_start_failed', code: (error as { code?: string }).code ?? 'UNKNOWN' }));
  process.exitCode = 1;
});
