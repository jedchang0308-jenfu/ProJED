import { logoutPaused } from '../logoutHold'
import { writesPaused, noticeMaintenance } from './serviceAvailability';
import { trackWait } from '../../utils/trackWait';

export type HttpApiFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type HttpExpectedActor = {
  readonly accountId: string;
  readonly contextId: string;
};

export interface HttpApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly expectedActor?: HttpExpectedActor;
  readonly includeWorkspaces?: boolean;
}

export class HttpApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly requestId: string | null,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'HttpApiError';
  }
}

const API_ORIGIN = 'https://projed.invalid';
const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{1,127}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MEETING_AUDIO_PATH_RE = /^\/api\/v1\/meeting-audio\/([0-9a-f-]{36})$/u;
const AUDIO_MIME_TYPES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']);
const MAX_MEETING_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_ACTIVE_JSON_REQUESTS = 2;
const SHARED_READ_PATH = /^\/api\/v1\/(?:scope-revisions$|calendar-subscriptions\/references$|workspaces(?:$|\/)|preferences\/task-filters\/)/u;

function rateLimitDelay(response: Response): number {
  const retryAfter = response.headers.get('retry-after');
  const serverDelay = !retryAfter ? 0 : /^\d+$/u.test(retryAfter)
    ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
  return Math.max(serverDelay || 0, 200 + Math.random() * 200);
}

function waitForRateLimit(delay: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, delay);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function checkedApiPath(path: string): string {
  let parsed: URL;
  try {
    parsed = new URL(path, API_ORIGIN);
  } catch (error) {
    void error;
    throw new HttpApiError('INVALID_API_PATH', 0, null, false);
  }
  const hasControlCharacter = Array.from(path).some(character => character.charCodeAt(0) < 32);
  const rawPathname = path.split('?', 1)[0];
  if (!path.startsWith('/') || path.startsWith('//') || parsed.origin !== API_ORIGIN
      || !parsed.pathname.startsWith('/api/v1/') || rawPathname !== parsed.pathname
      || parsed.hash || path.includes('\\') || hasControlCharacter) {
    throw new HttpApiError('INVALID_API_PATH', 0, null, false);
  }
  return `${parsed.pathname}${parsed.search}`;
}

function checkedMeetingAudioPath(path: string): string {
  if (typeof path !== 'string') throw new HttpApiError('INVALID_API_PATH', 0, null, false);
  const match = MEETING_AUDIO_PATH_RE.exec(path);
  if (!match || !UUID_RE.test(match[1] ?? '')) throw new HttpApiError('INVALID_API_PATH', 0, null, false);
  return path;
}

function meetingAudioMime(value: string | null): string {
  const mime = (value ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!AUDIO_MIME_TYPES.has(mime)) throw new HttpApiError('INVALID_RESPONSE', 502, null, false);
  return mime;
}

function meetingAudioResponseError(response: Response, payload: unknown): HttpApiError {
  const error = errorFromResponse(response, payload);
  // Audio endpoints never surface arbitrary error details, which could carry a URL or token.
  return new HttpApiError(error.code, error.status, error.requestId, error.retryable, error.retryAfterMs);
}

async function throwMeetingAudioResponseError(response: Response): Promise<never> {
  throw meetingAudioResponseError(response, await parseJson(response));
}

function requestFailure(error: unknown): never {
  if (error instanceof HttpApiError) throw error;
  if (error instanceof DOMException && error.name === 'AbortError') throw error;
  void error;
  throw new HttpApiError('DEPENDENCY_UNAVAILABLE', 503, null, true);
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Preserve the response validation error.
  }
}

async function readBoundedAudio(response: Response, mime: string): Promise<Blob> {
  const rawLength = response.headers.get('content-length');
  if (rawLength !== null && (!/^\d+$/u.test(rawLength) || Number(rawLength) > MAX_MEETING_AUDIO_BYTES)) {
    await cancelResponseBody(response);
    throw invalidResponse(response);
  }
  if (!response.body) throw invalidResponse(response);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > MAX_MEETING_AUDIO_BYTES) {
        await reader.cancel();
        throw invalidResponse(response);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof HttpApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    void error;
    throw new HttpApiError('INVALID_RESPONSE', 502, response.headers.get('x-request-id'), false);
  } finally {
    reader.releaseLock();
  }
  if (size === 0 || (rawLength !== null && Number(rawLength) !== size)) throw invalidResponse(response);
  const buffer = new ArrayBuffer(size);
  const combined = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Blob([buffer], { type: mime });
}

async function parseJson(response: Response, signal?: AbortSignal, assertCurrent?: () => void): Promise<unknown> {
  if (response.status === 503) {
    const body = await response.clone().text();
    let maintenance = body === 'ProJED maintenance';
    if (!maintenance) {
      try { maintenance = JSON.parse(body)?.code === 'SERVICE_MAINTENANCE'; } catch { /* unknown gateway failure */ }
    }
    if (maintenance) {
      const seconds = Number(response.headers.get('retry-after'));
      const retry = Number.isSafeInteger(seconds) && seconds > 0 ? seconds * 1000 : 60000;
      signal?.throwIfAborted();
      assertCurrent?.();
      noticeMaintenance(retry);
      throw new HttpApiError('SERVICE_MAINTENANCE', 503, null, true, retry);
    }
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw invalidResponse(response);
  }
  try {
    return await response.json();
  } catch (error) {
    void error;
    throw invalidResponse(response);
  }
}

function invalidResponse(response: Response): HttpApiError {
  const status = response.ok ? 502 : response.status;
  return new HttpApiError(
    'INVALID_RESPONSE',
    status,
    response.headers.get('x-request-id'),
    status === 429 || status >= 500,
  );
}

function errorFromResponse(response: Response, payload: unknown): HttpApiError {
  const candidate = payload && typeof payload === 'object'
    ? (payload as { error?: unknown }).error
    : null;
  const errorDetails = candidate && typeof candidate === 'object'
    ? candidate as Record<string, unknown>
    : {};
  const code = typeof errorDetails.code === 'string' && ERROR_CODE_RE.test(errorDetails.code)
    ? errorDetails.code
    : 'HTTP_REQUEST_FAILED';
  const requestId = typeof errorDetails.requestId === 'string' && errorDetails.requestId.length <= 128
    ? errorDetails.requestId
    : response.headers.get('x-request-id');
  const retryable = typeof errorDetails.retryable === 'boolean'
    ? errorDetails.retryable
    : response.status === 429 || response.status >= 500;
  const retryAfterMs = Number.isSafeInteger(errorDetails.retryAfterMs) && Number(errorDetails.retryAfterMs) >= 0
    ? Number(errorDetails.retryAfterMs)
    : undefined;
  return new HttpApiError(code, response.status, requestId, retryable, retryAfterMs, errorDetails.details);
}

export class HttpApiClient {
  private expectedActor: HttpExpectedActor | null = null;
  private bindingRevision = 0;
  private readonly actorListeners = new Set<() => void>();
  private readonly sessionFailureListeners = new Set<(actor: Readonly<HttpExpectedActor>) => void>();
  private activeJsonRequests = 0;
  private readonly queuedJsonRequests: Array<{ start: () => void; secondary: boolean }> = [];
  private readonly sharedReads = new Map<string, Promise<unknown>>();

  constructor(private readonly fetcher: HttpApiFetch = globalThis.fetch.bind(globalThis)) {}

  getExpectedActor = (): Readonly<HttpExpectedActor> | null => this.expectedActor;
  subscribeSessionFailure = (listener: (actor: Readonly<HttpExpectedActor>) => void): (() => void) => {
    this.sessionFailureListeners.add(listener);
    return () => { this.sessionFailureListeners.delete(listener); };
  };
  subscribeExpectedActor = (listener: () => void): (() => void) => {
    this.actorListeners.add(listener);
    return () => { this.actorListeners.delete(listener); };
  };
  private notifyActorChange(): void {
    for (const listener of this.actorListeners) { try { listener(); } catch { /* Observers do not alter auth results. */ } }
  }

  private rejectForActor(error: HttpApiError, actor: Readonly<HttpExpectedActor> | null): never {
    const sessionFailed = (error.status === 401 && (error.code === 'IDENTITY_INVALID' || error.code === 'ACTOR_INVALID'))
      || (error.status === 409 && error.code === 'ACTOR_CHANGED' && error.requestId !== null);
    if (actor && sessionFailed && this.expectedActor?.accountId === actor.accountId
        && this.expectedActor.contextId === actor.contextId) {
      for (const listener of this.sessionFailureListeners) {
        try { listener(actor); } catch { /* Recovery observers must preserve the request result. */ }
      }
    }
    throw error;
  }

  private async rejectAudioResponse(response: Response, actor: Readonly<HttpExpectedActor>): Promise<never> {
    try { return await throwMeetingAudioResponseError(response); }
    catch (error) {
      this.assertExpectedActorUnchanged(actor);
      if (error instanceof HttpApiError) return this.rejectForActor(error, actor);
      throw error;
    }
  }

  private scheduleJsonRequest<T>(run: () => Promise<T>, priority: 'primary' | 'secondary' | 'normal', signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      signal?.throwIfAborted();
      const start = () => {
        signal?.removeEventListener('abort', abort);
        this.activeJsonRequests++;
        void run().then(resolve, reject).finally(() => {
          this.activeJsonRequests--;
          this.queuedJsonRequests.shift()?.start();
        });
      };
      const abort = () => {
        const index = this.queuedJsonRequests.findIndex(entry => entry.start === start);
        if (index >= 0) this.queuedJsonRequests.splice(index, 1);
        reject(signal?.reason);
      };
      if (this.activeJsonRequests < MAX_ACTIVE_JSON_REQUESTS) start();
      else {
        // Allow the board to render before optional configuration. A write
        // stays behind all earlier reads and is never overtaken by later ones.
        let index = this.queuedJsonRequests.length;
        if (priority === 'primary') {
          while (index && this.queuedJsonRequests[index - 1].secondary) index--;
        }
        this.queuedJsonRequests.splice(index, 0, { start, secondary: priority === 'secondary' });
        signal?.addEventListener('abort', abort, { once: true });
      }
    });
  }

  bindExpectedActor(expectedActor: HttpExpectedActor): void {
    if (this.expectedActor?.accountId === expectedActor.accountId && this.expectedActor.contextId === expectedActor.contextId) return;
    this.expectedActor = Object.freeze({ ...expectedActor });
    this.bindingRevision++;
    this.notifyActorChange();
  }

  clearExpectedActor(expected?: HttpExpectedActor): boolean {
    if (expected && this.expectedActor && (this.expectedActor.accountId !== expected.accountId
      || this.expectedActor.contextId !== expected.contextId)) return false;
    this.expectedActor = null;
    this.bindingRevision++;
    this.notifyActorChange();
    return true;
  }

  snapshotExpectedActor(accountId?: string): Readonly<HttpExpectedActor> {
    if (!this.expectedActor || !this.expectedActor.accountId || !this.expectedActor.contextId) {
      throw new HttpApiError('ACTOR_REQUIRED', 401, null, false);
    }
    if (accountId !== undefined && this.expectedActor.accountId !== accountId) {
      throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
    }
    return this.expectedActor;
  }

  private assertExpectedActorUnchanged(snapshot: Readonly<HttpExpectedActor>): void {
    if (this.expectedActor !== snapshot) {
      throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
    }
  }

  private async assertAudioResponseActor(snapshot:Readonly<HttpExpectedActor>,response:Response):Promise<void>{
    try{this.assertExpectedActorUnchanged(snapshot);}catch(error){await cancelResponseBody(response);throw error;}
  }

  putMeetingAudio<T>(path: string, blob: Blob, sourceVersion: number, signal?: AbortSignal): Promise<T> {
    return trackWait(this.putMeetingAudioRequest<T>(path, blob, sourceVersion, signal));
  }

  private async putMeetingAudioRequest<T>(path: string, blob: Blob, sourceVersion: number, signal?: AbortSignal): Promise<T> {
    const url = checkedMeetingAudioPath(path);
    const actor = this.snapshotExpectedActor();
    if (!(blob instanceof Blob) || !Number.isSafeInteger(blob.size) || blob.size < 1 || blob.size > MAX_MEETING_AUDIO_BYTES
        || !Number.isSafeInteger(sourceVersion) || sourceVersion < 1 || sourceVersion > 2_147_483_647) {
      throw new HttpApiError('INVALID_REQUEST', 400, null, false);
    }
    let mime: string;
    try {
      mime = meetingAudioMime(blob.type || 'audio/webm');
    } catch {
      throw new HttpApiError('INVALID_REQUEST', 400, null, false);
    }
    const headers = new Headers({
      accept: 'application/json',
      'content-type': mime,
      'x-projed-source-version': String(sourceVersion),
      'x-projed-expected-account-id': actor.accountId,
      'x-projed-expected-context-id': actor.contextId,
    });
    let response: Response;
    try {
      if (writesPaused()) throw new HttpApiError('SERVICE_MAINTENANCE', 503, null, true, 60000);
      if (logoutPaused()) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      response = await this.fetcher(url, {
        method: 'PUT',
        headers,
        body: blob,
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });
    } catch (error) {
      return requestFailure(error);
    }
    await this.assertAudioResponseActor(actor,response);
    if (!response.ok) return this.rejectAudioResponse(response, actor);
    if (response.status !== 200) {
      await cancelResponseBody(response);
      throw invalidResponse(response);
    }
    const payload=await parseJson(response);
    this.assertExpectedActorUnchanged(actor);
    return payload as T;
  }

  getMeetingAudio(path: string, recordId: string, signal?: AbortSignal): Promise<{ blob: Blob; expiresAt: number }> {
    return trackWait(this.getMeetingAudioRequest(path, recordId, signal));
  }

  private async getMeetingAudioRequest(path: string, recordId: string, signal?: AbortSignal): Promise<{ blob: Blob; expiresAt: number }> {
    const url = checkedMeetingAudioPath(path);
    const actor = this.snapshotExpectedActor();
    if (typeof recordId !== 'string' || recordId.length === 0 || recordId.length > 512
        || !recordId.trim() || /[\p{Cc}]/u.test(recordId)) {
      throw new HttpApiError('INVALID_REQUEST', 400, null, false);
    }
    const headers = new Headers({
      accept: 'audio/*',
      'x-projed-record-id': recordId,
      'x-projed-expected-account-id': actor.accountId,
      'x-projed-expected-context-id': actor.contextId,
    });
    let response: Response;
    try {
      if (logoutPaused()) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
      response = await this.fetcher(url, {
        method: 'GET',
        headers,
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });
    } catch (error) {
      return requestFailure(error);
    }
    await this.assertAudioResponseActor(actor,response);
    if (!response.ok) return this.rejectAudioResponse(response, actor);
    if (response.status !== 200) {
      await cancelResponseBody(response);
      throw invalidResponse(response);
    }

    let mime: string;
    try {
      mime = meetingAudioMime(response.headers.get('content-type'));
    } catch {
      await cancelResponseBody(response);
      throw invalidResponse(response);
    }
    const rawExpiry = response.headers.get('x-projed-expires-at');
    const expiresAt = rawExpiry !== null && /^\d{1,16}$/u.test(rawExpiry) ? Number(rawExpiry) : NaN;
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
      await cancelResponseBody(response);
      throw invalidResponse(response);
    }
    const blob = await readBoundedAudio(response, mime);
    this.assertExpectedActorUnchanged(actor);
    return { blob, expiresAt };
  }

  async request<T>(
    path: string,
    options: HttpApiRequestOptions = {},
    decode?: (payload: unknown, requestId: string | null) => T,
  ): Promise<T> {
    const url = checkedApiPath(path);
    const method = options.method ?? 'GET';
    if ((method === 'GET' || method === 'DELETE') && options.body !== undefined) {
      throw new HttpApiError('INVALID_REQUEST', 0, null, false);
    }
    const headers = new Headers({ accept: 'application/json' });
    const sessionLookup = method === 'GET' && url === '/api/v1/session';
    const initialIndex = method === 'GET' && url === '/api/v1/scope-revisions' && options.includeWorkspaces === true;
    if (initialIndex) headers.set('x-projed-include-workspaces', '1');
    const initialRevision = this.bindingRevision;
    const expectedActor = options.expectedActor ?? (sessionLookup ? null : this.expectedActor);
    // Bound recovery reads confirm an existing actor without refreshing local persistence.
    if (sessionLookup && (expectedActor || this.expectedActor)) headers.set('x-jenfu-session-probe', 'v1');
    // An unbound identity GET may not outlive a logout or a new actor either.
    const bindingChanged = () => this.bindingRevision !== initialRevision;
    if (expectedActor) {
      headers.set('x-projed-expected-account-id', expectedActor.accountId);
      headers.set('x-projed-expected-context-id', expectedActor.contextId);
    }
    let body: string | undefined;
    if (options.body !== undefined) {
      headers.set('content-type', 'application/json; charset=utf-8');
      body = JSON.stringify(options.body);
    }
    const assertBinding = () => {
      if (bindingChanged() || logoutPaused()) throw new HttpApiError('ACTOR_CHANGED', 409, null, false);
    };
    const execute = async (): Promise<T> => {
      const fetchResponse = async () => {
        assertBinding();
        options.signal?.throwIfAborted();
        if (method !== 'GET' && writesPaused() && !url.startsWith('/api/v1/session/logout')) {
          throw new HttpApiError('SERVICE_MAINTENANCE', 503, null, true, 60000);
        }
        try {
          return await this.fetcher(url, {
            method, headers, body, signal: options.signal,
            credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          });
        } catch (error) {
          assertBinding();
          return requestFailure(error);
        }
      };
      const readSignal = method === 'GET' ? options.signal : undefined;
      let response = await fetchResponse();
      readSignal?.throwIfAborted();
      if (!bindingChanged() && method === 'GET' && response.status === 429) {
        const delay = rateLimitDelay(response);
        if (delay <= 1500) {
          await cancelResponseBody(response);
          await waitForRateLimit(delay, options.signal);
          response = await fetchResponse();
        }
      }
      if (bindingChanged()) {
        await cancelResponseBody(response);
        assertBinding();
      }
      if (response.status === 429 && !response.headers.get('content-type')?.includes('application/json')) {
        await cancelResponseBody(response);
        throw new HttpApiError('REQUEST_THROTTLED', 429, response.headers.get('x-request-id'), true);
      }
      if (response.status === 204 && !decode) return undefined as T;
      const payload = response.status === 204 ? undefined : await parseJson(response, readSignal, assertBinding);
      readSignal?.throwIfAborted();
      assertBinding();
      if (!response.ok) return this.rejectForActor(errorFromResponse(response, payload), expectedActor);
      return decode ? decode(payload, response.headers.get('x-request-id')) : payload as T;
    };

    if (method !== 'GET') this.sharedReads.clear();
    const shareKey = method === 'GET' && expectedActor && !options.signal && !decode && SHARED_READ_PATH.test(url)
      ? JSON.stringify([initialRevision, expectedActor.accountId, expectedActor.contextId, url, initialIndex]) : null;
    if (shareKey !== null) {
      const existing = this.sharedReads.get(shareKey);
      if (existing) return existing as Promise<T>;
    }
    const secondary = method === 'GET' && (url === '/api/v1/preferences/layout'
      || url === '/api/v1/origin-switch/config' || url.startsWith('/api/v1/preferences/task-filters/'));
    const primary = method === 'GET' && (initialIndex || url === '/api/v1/workspaces'
      || /^\/api\/v1\/workspaces\/[^/]+\/boards\/[^/]+\/(?:tasks|dependencies|access)$/u.test(url));
    const result = this.scheduleJsonRequest(execute, primary ? 'primary' : secondary ? 'secondary' : 'normal', options.signal);
    // Background revision polling does not block the user.
    if (url !== '/api/v1/scope-revisions' || initialIndex) trackWait(result);
    if (shareKey !== null) {
      this.sharedReads.set(shareKey, result);
      const release = () => {
        if (this.sharedReads.get(shareKey) === result) this.sharedReads.delete(shareKey);
      };
      void result.then(release, release);
    }
    return result;
  }
}
