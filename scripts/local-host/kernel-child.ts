import { readFileSync } from 'node:fs';
import { loadRuntimeConfig, sha256 } from '../../server/config.js';
import { RuntimeDatabase } from '../../server/db.js';
import { createKernelHttpServer } from '../../server/http.js';
import { createLocalAuth } from './auth.js';
import {createLocalAiOptions} from './ai.js';
import {createDev023RuntimeStorage} from '../ai/local-storage.js';
import {createExternalInvitationServices} from '../../server/externalBoardInvites.js';
import type { CentralBinding } from './central-handoff.js';

if (!process.send || process.env.K_SERVICE || process.env.K_REVISION || process.env.NODE_ENV === 'production') {
  throw new Error('Local native kernel requires a development parent IPC channel.');
}
let started = false;
let closing: Promise<void> | undefined;
let cleanup: (() => Promise<void>) | undefined;
let starting: Promise<void> | undefined;
async function close() {
  if (closing) return closing;
  closing = (async () => { await starting?.catch(() => undefined); await cleanup?.(); })();
  return closing;
}
const stop = () => { void close().then(() => process.exit(0), () => process.exit(1)); };
process.on('disconnect', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('message', value => {
  const message = value as { type?: string; origin?: string; central?: CentralBinding };
  if (message.type === 'shutdown') { stop(); return; }
  if (message.type !== 'start' || started || closing) return;
  started = true;
  starting = (async () => {
    const origin = new URL(message.origin!);
    if (origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('Invalid local kernel origin.');
    const config = { ...loadRuntimeConfig(process.env), jointLogin: !!message.central };
    if (config.host !== '127.0.0.1' || config.profile.environment !== 'disposable') throw new Error('Local kernel must remain disposable loopback.');
    const expected = config.profile.migrations.map(item => ({ version: item.version, checksum: sha256(readFileSync(item.path)) }));
    const database = new RuntimeDatabase(config);
    cleanup = () => database.end();
    await database.assertRuntimeBoundary(expected);
    const http = createKernelHttpServer(config, database, expected, {...createLocalAuth(config, database, message.origin!, message.central),
      ai:createLocalAiOptions(database,message.origin!),meetingAudioStorage:await createDev023RuntimeStorage(config),
      ...(process.env.PROJED_EXTERNAL_INVITATION_ORIGIN?createExternalInvitationServices(process.env):{})});
    const address = await http.listen();
    cleanup = http.shutdown;
    if (!closing && process.connected) process.send!({ type: 'ready', ...address });
  })();
  void starting.catch(async () => {
    console.error('Local native kernel startup failed.');
    await close().catch(() => undefined);
    process.exit(1);
  });
});
