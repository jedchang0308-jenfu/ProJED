import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

import type { RuntimeConfig } from './config.js';
import type { ExpectedMigration, RuntimeDatabase } from './db.js';
import { createBackupHttpDispatcher } from './backupHttp.js';
import { createCalendarHttpDispatcher } from './calendarHttp.js';
import { createPreferencesHttpDispatcher } from './preferencesHttp.js';
import { createCollaborationWriteHttpDispatcher } from './collaborationWriteHttp.js';
import {
  createDomainReadHttpDispatcher,
  isPrivateApiRequest,
  type TrustedSessionActorResolver,
} from './domainReadHttp.js';
import { createDomainWriteHttpDispatcher } from './domainWriteHttp.js';
import { createRecordActivityHttpDispatcher } from './recordActivityHttp.js';
import { createQuickTaskHttpDispatcher } from './quickTaskHttp.js';
import { createQuickTaskReceiptHttpDispatcher } from './quickTaskReceiptHttp.js';
import { createOriginSwitchHttpDispatcher } from './originSwitchHttp.js';
import type { OriginSwitchConfig } from './originSwitchConfig.js';
import { runtimeMigrationPolicy } from './migrationCompatibility.js';
import {
  createSessionHttpDispatcher,
  type TrustedSessionDestroyer,
  type TrustedSessionLogoutIdentityResolver,
  type TrustedSessionInfoResolver,
} from './sessionHttp.js';
import { createTaskWorkbenchHttpDispatcher } from './taskWorkbenchHttp.js';
import { createTaskTrackingHttpDispatcher } from './taskTrackingHttp.js';
import {createRagHttpDispatcher} from './ragHttp.js';
import type {RagProvider} from './geminiRagProvider.js';
import {createMeetingSynthesisHttpDispatcher,type MeetingSynthesisModel,type MeetingSynthesisProvider} from './meetingSynthesisHttp.js';
import { createLegacyEntryRequestPreparer, type PrepareLegacyEntryRequest } from './legacyEntryOrigin.js';
import { createMeetingCaptureHttpDispatcher } from './meetingCaptureHttp.js';
import type {MeetingUploadRepository} from './meetingUpload.js';
import type {createMeetingJobDispatcher} from './meetingJobDispatch.js';
import { createMeetingAudioHttpDispatcher } from './meetingAudioHttp.js';
import type { MeetingAudioStorage } from './meetingAudioStorage.js';
import {createAiHttpDispatcher, type AiHttpOptions} from './aiHttp.js';

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

function idFor(request: IncomingMessage): string {
  const value = request.headers['x-request-id'];
  return typeof value === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(value) ? value : randomUUID();
}

function safeResponseHeaders(headers?: Readonly<Record<string, string>>): Record<string, string> {
  const safeHeaders: Record<string, string> = {};
  const allowed = new Set(['set-cookie', 'location', 'referrer-policy']);
  const seen = new Set<string>();
  for (const [rawName, value] of Object.entries(headers ?? {})) {
    const name = rawName.toLowerCase();
    if (!allowed.has(name)) continue;
    if (seen.has(name) || typeof value !== 'string' || value.length > 8192
        || Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
      throw new Error('Invalid response header');
    }
    if (name === 'location' && /[\r\n]/.test(value)) throw new Error('Invalid redirect');
    seen.add(name);
    safeHeaders[name] = value;
  }
  return safeHeaders;
}

function json(
  response: ServerResponse,
  status: number,
  value: unknown,
  requestId: string,
  headers?: Readonly<Record<string, string>>,
): void {
  if(response.destroyed||response.writableEnded)return;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-request-id': requestId,
    ...safeResponseHeaders(headers),
  });
  response.end(JSON.stringify(value));
}

function text(response: ServerResponse, status: number, value: string, contentType: string, requestId: string): void {
  response.writeHead(status, {
    'content-type': contentType,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-request-id': requestId,
  });
  response.end(value);
}

function inside(root: string, candidate: string): boolean {
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  return candidate === root || candidate.startsWith(prefix);
}

async function resolveStaticFile(root: string, relative: string): Promise<string | null> {
  try {
    const path = await realpath(resolve(root, relative));
    return inside(root, path) && (await stat(path)).isFile() ? path : null;
  } catch {
    return null;
  }
}

async function serveStatic(config: RuntimeConfig, request: IncomingMessage, response: ServerResponse): Promise<boolean> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  let relative: string;
  try {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    relative = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return false;
  }
  if (relative.includes('\0') || relative.includes('\\') || relative.split('/').includes('..')) return false;
  const exactCandidates = relative.length === 0
    ? [config.entry === 'quick' ? 'quick-task/index.html' : 'index.html']
    : [relative, ...(relative.endsWith('/') ? [`${relative}index.html`] : [])];
  let path: string | null = null;
  for (const candidate of exactCandidates) {
    path = await resolveStaticFile(config.staticRoot, candidate);
    if (path) break;
  }
  if (!path && extname(relative) === '' && !relative.startsWith('assets/')) {
    const fallback = config.entry === 'quick' || relative === 'quick-task' || relative.startsWith('quick-task/')
      ? 'quick-task/index.html'
      : 'index.html';
    path = await resolveStaticFile(config.staticRoot, fallback);
  }
  if (!path) return false;
  const extension = extname(path).toLowerCase();
  const immutable = /[.-][a-f0-9]{8,}[.-]/i.test(path);
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (request.method === 'HEAD') response.end();
  else {
    try {
      await pipeline(createReadStream(path), response);
    } catch {
      // Headers are committed. A disconnected client or failed read ends this response.
      response.destroy();
    }
  }
  return true;
}

export interface KernelHttpServer {
  server: Server;
  listen(): Promise<{ host: string; port: number }>;
  shutdown(): Promise<void>;
}

export interface KernelHttpOptions {
  readonly ai?: AiHttpOptions;
  readonly readLocalCalendarAdministration?: import('./calendarFeedTransaction.js').LocalCalendarAdministrationReader;
  readonly originSwitchCampaign?: OriginSwitchConfig | null;
  readonly prepareLegacyEntry?: PrepareLegacyEntryRequest;
  readonly publishExternalInvitation?: import('./externalBoardInvites.js').ExternalInvitationPublisher;
  readonly readExternalInvitationPublication?: import('./aiInvitations.js').InvitationPublicationReader;
  readonly meetingUploads?:MeetingUploadRepository|null;
  readonly meetingJobDispatcher?:ReturnType<typeof createMeetingJobDispatcher>;
  readonly meetingAudioStorage?:MeetingAudioStorage;
  readonly ragProvider?:RagProvider;
  readonly meetingSynthesisProvider?:MeetingSynthesisProvider;
  readonly meetingSynthesisModel?:MeetingSynthesisModel;
  readonly resolveActor?: TrustedSessionActorResolver;
  readonly destroySession?: TrustedSessionDestroyer;
  readonly resolveSessionInfo?: TrustedSessionInfoResolver;
  readonly resolveLogoutIdentity?: TrustedSessionLogoutIdentityResolver;
  readonly dispatchAuth?: (
    request: IncomingMessage,
    requestId: string,
  ) => Promise<{
    matched: boolean;
    status?: number;
    body?: unknown;
    headers?: Readonly<Record<string, string>>;
  }>;
}

function writeAuthResult(
  request: IncomingMessage,
  response: ServerResponse,
  result: { status?: number; body?: unknown; headers?: Readonly<Record<string, string>> },
  requestId: string,
): void {
  const status = result.status ?? 200;
  if (!Number.isInteger(status) || status < 200 || status > 599 || [204, 205, 304].includes(status)) {
    throw new Error('Invalid auth response status');
  }
  // An OAuth callback is a document navigation. Keep API failures machine-readable,
  // but give a failed navigation a way back without replaying its one-time code,
  // trusting a return URL, or clearing a newer Session shared by another tab.
  const browserCallback = request.method === 'GET'
    && request.url?.split('?', 1)[0] === '/api/auth/jenfu-sso/callback'
    && (request.headers['sec-fetch-mode'] === 'navigate'
      || request.headers.accept?.split(',').some(value => value.trim().split(';', 1)[0] === 'text/html'));
  if (browserCallback && status >= 400) {
    response.writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-request-id': requestId,
      ...safeResponseHeaders(result.headers),
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
    response.end(`<!doctype html><html lang="zh-Hant"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ProJet 登入</title><style>body{margin:0;background:#f8fafc;color:#0f172a;font:16px/1.6 system-ui,sans-serif}main{max-width:28rem;margin:15vh auto;padding:2rem}h1{font-size:1.5rem}a{display:inline-block;padding:.7rem 1rem;color:#fff;background:#0f766e;border-radius:.5rem;text-decoration:none}a:focus-visible{outline:3px solid #2563eb;outline-offset:3px}.quick{display:block;width:fit-content;margin-top:1rem;padding:0;color:#0f766e;background:none}</style></head><body><main><h1>${status >= 500 ? '暫時無法完成登入' : '這次登入未完成'}</h1><p>${status >= 500 ? '請稍後返回登入，再試一次。' : '登入連結可能已失效，請返回登入重試。'}</p><a href="/">返回登入</a><a class="quick" href="/quick-task/">開啟快記</a></main></body></html>`);
    return;
  }
  const body = JSON.stringify(result.body ?? null);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-request-id': requestId,
    ...safeResponseHeaders(result.headers),
  });
  response.end(body);
}

function authUnavailable(response: ServerResponse, requestId: string): void {
  json(response, 503, { error: { code: 'AUTH_UNAVAILABLE', requestId, retryable: true } }, requestId);
}

export function createKernelHttpServer(
  config: RuntimeConfig,
  database: RuntimeDatabase,
  expectedMigrations: readonly ExpectedMigration[],
  options: KernelHttpOptions = {},
): KernelHttpServer {
  const migrationPolicy = runtimeMigrationPolicy(options.originSwitchCampaign,options.ai!==undefined);
  const dispatchAi = createAiHttpDispatcher(config,database,options.ai,options.meetingAudioStorage,
    {publisher:options.publishExternalInvitation,readPublication:options.readExternalInvitationPublication,uploads:options.meetingUploads});
  let shuttingDown = false;
  const prepareLegacyEntry = options.prepareLegacyEntry ?? createLegacyEntryRequestPreparer(null);
  const dispatchSession = createSessionHttpDispatcher(
    config, database, options.resolveActor, options.destroySession, options.resolveSessionInfo,
    options.resolveLogoutIdentity,
  );
  const dispatchCollaborationWrite = createCollaborationWriteHttpDispatcher(config, database, options.resolveActor, undefined, options.publishExternalInvitation);
  const dispatchRecordActivity = createRecordActivityHttpDispatcher(config, database, options.resolveActor);
  const dispatchQuickTask = createQuickTaskHttpDispatcher(config, database, options.resolveActor);
  const dispatchQuickTaskReceipt = createQuickTaskReceiptHttpDispatcher(config, database, options.resolveActor);
  const dispatchOriginSwitch = createOriginSwitchHttpDispatcher(config, database, options.originSwitchCampaign ?? null, options.resolveActor);
  const dispatchTaskWorkbench = createTaskWorkbenchHttpDispatcher(config, database, options.resolveActor);
  const dispatchTaskTracking = createTaskTrackingHttpDispatcher(config, database, options.resolveActor);
  const dispatchBackup = createBackupHttpDispatcher(config, database, options.resolveActor);
  const dispatchPreferences = createPreferencesHttpDispatcher(config, database, options.resolveActor);
  const dispatchCalendar = createCalendarHttpDispatcher(config, database, options.resolveActor,options.readLocalCalendarAdministration);
  const dispatchDomainRead = createDomainReadHttpDispatcher(config, database, options.resolveActor);
  const dispatchDomainWrite = createDomainWriteHttpDispatcher(config, database, options.resolveActor);
  const dispatchRag = createRagHttpDispatcher(config,database,options.resolveActor,options.ragProvider);
  const dispatchMeetingSynthesis=createMeetingSynthesisHttpDispatcher(config,database,options.resolveActor,
    options.meetingSynthesisProvider,options.meetingSynthesisModel??'gemini-3.5-flash');
  const dispatchMeetingCapture = createMeetingCaptureHttpDispatcher(config, database, options.resolveActor,
    options.meetingAudioStorage,options.meetingUploads,options.meetingJobDispatcher);
  const dispatchMeetingAudio = createMeetingAudioHttpDispatcher(config,database,options.resolveActor,options.meetingAudioStorage);
  const server = createServer({
    maxHeaderSize: 16 * 1024,
    requestTimeout: config.profile.runtime.timeouts.requestMillis,
  }, async (request, response) => {
    const requestId = idFor(request);
    if (shuttingDown) {
      response.setHeader('Retry-After', '60');
      json(response, 503, { code: 'SERVICE_MAINTENANCE', version: 1, state: 'maintenance', scope: 'all',
        eventId: 'projet-drain', updatedAt: new Date().toISOString(), expiresAt: new Date(Date.now()+90000).toISOString(),
        retryAfterSeconds: 60, error: { code: 'SERVICE_MAINTENANCE', retryable: true, requestId } }, requestId);
      return;
    }
    try {
      await prepareLegacyEntry(request);
    } catch {
      json(response, 403, { error: { code: 'ACCESS_DENIED', requestId, retryable: false } }, requestId);
      return;
    }
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/api/service-status' && request.method === 'GET') {
      const now = Date.now();
      try {
        const notice = await database.readReleaseNotice();
        json(response, 200, notice ? { version: 1, state: 'scheduled', ...notice } :
          { version: 1, state: 'ready', scope: 'all', eventId: 'projet-serving',
            updatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 90000).toISOString() }, requestId);
      } catch {
        json(response, 503, {error:{code:'STATUS_UNAVAILABLE',retryable:true}},requestId);
      }
      return;
    }
    const ai = await dispatchAi(request,requestId);
    if(ai.matched){json(response,ai.status ?? 500,ai.body,requestId);return;}
    if (url.pathname === '/health/live') {
      if (request.method !== 'GET') json(response, 405, { code: 'METHOD_NOT_ALLOWED', requestId }, requestId);
      else json(response, 200, { status: 'ok' }, requestId);
      return;
    }
    if (url.pathname === '/health/ready') {
      if (request.method !== 'GET') {
        json(response, 405, { code: 'METHOD_NOT_ALLOWED', requestId }, requestId);
        return;
      }
      const ready = await database.readiness(expectedMigrations, migrationPolicy);
      json(response, ready ? 200 : 503, ready ? { status: 'ok' } : { status: 'unavailable', requestId }, requestId);
      return;
    }
    const calendar = await dispatchCalendar(request, requestId);
    if (calendar.matched) {
      if (calendar.text !== undefined) {
        text(response, calendar.status ?? 500, calendar.text, calendar.contentType ?? 'text/plain; charset=utf-8', requestId);
      } else {
        json(response, calendar.status ?? 500, calendar.body ?? {
          error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
        }, requestId);
      }
      return;
    }
    if (options.dispatchAuth) {
      try {
        const auth = await options.dispatchAuth(request, requestId);
        if (!auth || typeof auth.matched !== 'boolean') throw new Error('Invalid auth dispatcher result');
        if (auth.matched) {
          try {
            writeAuthResult(request, response, auth, requestId);
          } catch {
            authUnavailable(response, requestId);
          }
          return;
        }
      } catch {
        authUnavailable(response, requestId);
        return;
      }
    }
    const session = await dispatchSession(request, requestId);
    if (session.matched) {
      try {
        json(response, session.status ?? 500, session.body ?? {
          error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
        }, requestId, session.headers);
      } catch {
        authUnavailable(response, requestId);
      }
      return;
    }
    const originSwitch = await dispatchOriginSwitch(request, requestId);
    if (originSwitch.matched) { json(response, originSwitch.status ?? 500, originSwitch.body, requestId); return; }
    const preferences = await dispatchPreferences(request, requestId);
    if (preferences.matched) {
      json(response, preferences.status ?? 500, preferences.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const rag=await dispatchRag(request,requestId);
    if(rag.matched){json(response,rag.status??500,rag.body,requestId);return;}
    const synthesis=await dispatchMeetingSynthesis(request,requestId);
    if(synthesis.matched){json(response,synthesis.status??500,synthesis.body,requestId);return;}
    const capture = await dispatchMeetingCapture(request, requestId);
    if(capture.matched){json(response,capture.status??500,capture.body,requestId);return;}
    const audio = await dispatchMeetingAudio(request,requestId);
    if(audio.matched){
      if(audio.audio){
        if(response.destroyed||response.writableEnded)return;
        response.writeHead(audio.status??200,{'content-type':audio.audio.mime,'cache-control':'no-store',
          'content-length':String(audio.audio.bytes.byteLength),'x-content-type-options':'nosniff',
          'x-projed-expires-at':String(audio.audio.expiresAt),'x-request-id':requestId});
        response.end(Buffer.from(audio.audio.bytes));
      }else json(response,audio.status??500,audio.body,requestId);
      return;
    }
    const collaborationWrite = await dispatchCollaborationWrite(request, requestId);
    if (collaborationWrite.matched) {
      json(response, collaborationWrite.status ?? 500, collaborationWrite.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const quickTaskReceipt = await dispatchQuickTaskReceipt(request, requestId);
    if (quickTaskReceipt.matched) {
      json(response, quickTaskReceipt.status ?? 500, quickTaskReceipt.body, requestId);
      return;
    }
    const quickTask = await dispatchQuickTask(request, requestId);
    if (quickTask.matched) {
      json(response, quickTask.status ?? 500, quickTask.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const taskWorkbench = await dispatchTaskWorkbench(request, requestId);
    if (taskWorkbench.matched) {
      json(response, taskWorkbench.status ?? 500, taskWorkbench.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const taskTracking = await dispatchTaskTracking(request, requestId);
    if (taskTracking.matched) {
      json(response, taskTracking.status ?? 500, taskTracking.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const backup = await dispatchBackup(request, requestId);
    if (backup.matched) {
      json(response, backup.status ?? 500, backup.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const recordActivity = await dispatchRecordActivity(request, requestId);
    if (recordActivity.matched) {
      json(response, recordActivity.status ?? 500, recordActivity.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const domainWrite = await dispatchDomainWrite(request, requestId);
    if (domainWrite.matched) {
      json(response, domainWrite.status ?? 500, domainWrite.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    const domainRead = await dispatchDomainRead(request, requestId);
    if (domainRead.matched) {
      json(response, domainRead.status ?? 500, domainRead.body ?? {
        error: { code: 'DB_UNAVAILABLE', requestId, retryable: true },
      }, requestId);
      return;
    }
    if (isPrivateApiRequest(request.url)) {
      json(response, 404, { error: { code: 'ENDPOINT_UNAVAILABLE', requestId, retryable: false } }, requestId);
      return;
    }
    if (await serveStatic(config, request, response)) return;
    json(response, 404, { code: 'ENDPOINT_UNAVAILABLE', requestId }, requestId);
  });

  return {
    server,
    listen: () => new Promise((resolveListen, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        server.off('error', reject);
        const address = server.address();
        if (!address || typeof address === 'string') {
          reject(new Error('HTTP server did not return an IP address'));
          return;
        }
        resolveListen({ host: config.host, port: address.port });
      });
    }),
    shutdown: async () => {
      shuttingDown = true;
      await new Promise<void>((resolveClose, reject) => {
        server.close((error) => error ? reject(error) : resolveClose());
        server.closeIdleConnections();
      });
      await database.end();
    },
  };
}
