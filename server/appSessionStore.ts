import type { AppEntry } from './config.js';
import type { ProducerVerifiedIdentity } from './identityConsumer.js';

export type LoginIntentStatus = 'pending' | 'processing' | 'consumed' | 'cancelled' | 'rejected';

export interface StoredLoginIntent {
  readonly tokenHash: string;
  readonly stateHash: string;
  readonly rememberDevice?: boolean;
  readonly entry: AppEntry;
  readonly publicOrigin: string;
  readonly returnPath: string;
  readonly oldSessionHash: string | null;
  readonly codeVerifier: string | null;
  readonly status: LoginIntentStatus;
  readonly claimHash: string | null;
  readonly completedSessionHash: string | null;
  readonly expiresAtMs: number;
}

export const REMEMBERED_DEVICE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

// Maximum browser cookie lifetime. The database stores only actual qualification deadlines.
export const DEVICE_COOKIE_LIFETIME_MS = 400 * 24 * 60 * 60 * 1000;

export interface StoredAppSession {
  /** Original proof remains immutable for both generations of remembered devices. */
  readonly continuousDevice?: true;
  readonly rememberedDevice?: true;
  readonly localSessionPolicy?: 'local-unbounded';
  readonly localSessionMode?: 'solo' | 'joint';
  readonly permissionSnapshot?: Readonly<Record<string, unknown>>;
  readonly tokenHash: string;
  readonly publicOrigin: string;
  readonly entry: AppEntry;
  readonly localUserId: string;
  readonly contextId: string;
  readonly accountGuardRevision: string;
  /** Original verified proof, retained for epoch/revision comparison, never re-exchanged. */
  readonly identity: ProducerVerifiedIdentity;
  readonly expiresAtMs: number;
  readonly revokedAtMs: number | null;
}

export interface CompleteLoginInput {
  readonly tokenHash: string;
  readonly stateHash: string;
  readonly claimHash: string;
  readonly sessionTokenHash: string;
  readonly entry: AppEntry;
  readonly contextId: string;
  readonly identity: ProducerVerifiedIdentity;
  readonly nowMs: number;
  readonly localSessionMode?: 'solo' | 'joint';
}

export interface AppSessionStore {
  begin(intent: StoredLoginIntent): Promise<void>;
  readLogin(tokenHash: string): Promise<StoredLoginIntent | null>;
  claim(tokenHash: string, stateHash: string, claimHash: string, nowMs: number): Promise<StoredLoginIntent>;
  cancel(tokenHash: string, publicOrigin: string, nowMs: number): Promise<StoredLoginIntent | null>;
  reject(tokenHash: string, claimHash: string): Promise<void>;
  complete(input: CompleteLoginInput): Promise<StoredAppSession>;
  readSession(tokenHash: string): Promise<StoredAppSession | null>;
  /** Optional until the ASR migration/host is present; server-only exact-run lookup. */
  readMeetingRunSession?(runId: string): Promise<StoredAppSession | null>;
  renewSession?(expected: StoredAppSession, nowMs: number): Promise<StoredAppSession>;
  revokeSession(tokenHash: string, publicOrigin: string, nowMs: number): Promise<boolean>;
}
