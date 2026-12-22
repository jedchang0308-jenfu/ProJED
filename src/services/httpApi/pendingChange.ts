import { HttpApiClient, HttpApiError } from './httpApiClient';

const active = new Set<string>();

async function hash(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Only changes with a stable native resource ID use this path. A matching GET
// establishes current state, never delivery of a related job or notification.
export async function verifyChange<T>(client: HttpApiClient, target: string, body: unknown,
  send: () => Promise<T>, read: () => Promise<T>): Promise<T> {
  const actor = client.getExpectedActor();
  if (!actor || typeof sessionStorage === 'undefined') return send();
  const key = 'projet.pending.' + await hash([actor.accountId, target]);
  const digest = await hash(body);
  const current = () => {
    if (client.getExpectedActor() !== actor) throw new HttpApiError('ACTOR_CHANGED',409,null,false);
  };
  current();
  const previous = sessionStorage.getItem(key);
  const pending = () => new HttpApiError('SAVE_PENDING', 503, (previous || digest).slice(0,12), false);
  if (active.has(key)) throw pending();
  active.add(key);
  try {
    if (!previous) {
      sessionStorage.setItem(key, digest);
      try {
        const saved = await send();
        current();
        sessionStorage.removeItem(key);
        return saved;
      } catch (error) {
        // DEV-147 owns explicit mismatches: retain the editor draft and its request ID.
        // Its retry reads the canonical task before another edit can be submitted.
        // A legacy 503 or a failure after dispatch still requires canonical readback.
        const refused = error instanceof HttpApiError && error.status === 503 && error.code === 'IDENTITY_STATE_UNAVAILABLE'
          && (error.details as {notDispatched?: unknown} | undefined)?.notDispatched === true;
        if (error instanceof HttpApiError && (refused || error.code === 'TASK_SAVE_MISMATCH' || error.code === 'SERVICE_MAINTENANCE' ||
            (error.status >= 400 && error.status < 500 && error.status !== 408 && error.code !== 'ACTOR_CHANGED'))) {
          sessionStorage.removeItem(key);
          throw error;
        }
      }
    }
    current();
    if (previous && previous !== digest) throw pending();
    try {
      const saved = await read();
      current();
      sessionStorage.removeItem(key);
      return saved;
    } catch (error) {
      if (error instanceof HttpApiError && [401,403,409].includes(error.status)) throw error;
      throw pending();
    }
  } finally { active.delete(key); }
}
