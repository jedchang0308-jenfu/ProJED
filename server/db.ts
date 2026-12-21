import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

import type { RuntimeConfig } from './config.js';
import { KernelError } from './errors.js';
import { acceptedMigrationLedgers, migrationLedgerMatches, type RuntimeMigrationPolicy } from './migrationCompatibility.js';
import { managedRuntimeJobConnectionOptions, prepareManagedDatabaseSession } from '../shared/dev139ManagedDatabase.mjs';

export interface RuntimeDatabaseOptions {
  /** Test seam for the managed Job's per-connection metadata token callback. */
  readonly managedJobTokenProvider?: () => Promise<string>;
}

export interface DatabaseLease {
  readonly client: PoolClient;
  release(destroy?: boolean): void;
}

export interface ExpectedMigration {
  version: string;
  checksum: string;
}

export type ScopedQuery = <R extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: readonly unknown[],
) => Promise<QueryResult<R>>;

// One serving revision (main and Quick share its pool) and one admitted
// meeting Job share the site's five runtime connections. The managed profile
// and its signed checksum describe the site ceiling, not a per-process grant.
export const SITE_CONNECTION_LIMIT = 5;
export const MEETING_CONNECTION_LIMIT = 1;
export const WEB_CONNECTION_LIMIT = SITE_CONNECTION_LIMIT - MEETING_CONNECTION_LIMIT;

export class RuntimeDatabase {
  readonly #pool: Pool;
  readonly #config: RuntimeConfig;
  readonly #jobConnections = new Set<Promise<void>>();
  #closed = false;

  constructor(config: RuntimeConfig, options: RuntimeDatabaseOptions = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)
        || Object.keys(options).some(key => key !== 'managedJobTokenProvider')
        || (Object.hasOwn(options, 'managedJobTokenProvider')
          && typeof options.managedJobTokenProvider !== 'function')) {
      throw new KernelError('CONFIG_INVALID', 'Runtime database options are invalid');
    }
    if (options.managedJobTokenProvider !== undefined && config.managedJobTransport !== true) {
      throw new KernelError('CONFIG_INVALID', 'Managed Job token provider requires the managed Job transport');
    }
    if (config.managedJobTransport === true && (config.env !== 'managed' || config.entry !== 'main')) {
      throw new KernelError('CONFIG_INVALID', 'Managed Job transport requires the managed main entry');
    }
    this.#config = config;
    const connectionOptions = config.managedJobTransport === true
      ? managedRuntimeJobConnectionOptions(config.databaseUrl, config.binding, options.managedJobTokenProvider)
      : { connectionString: config.databaseUrl };
    const { max, min } = config.profile.runtime.pool;
    const limit = config.managedJobTransport ? MEETING_CONNECTION_LIMIT : WEB_CONNECTION_LIMIT;
    if (!Number.isSafeInteger(max) || max < 1 || max > SITE_CONNECTION_LIMIT
        || !Number.isSafeInteger(min) || min < 0 || min > Math.min(max, limit)) {
      throw new KernelError('CONFIG_INVALID', 'Database pool exceeds the site allocation');
    }
    this.#pool = new Pool({
      ...connectionOptions,
      max: Math.min(max, limit),
      min,
      idleTimeoutMillis: config.profile.runtime.pool.idleTimeoutMillis,
      connectionTimeoutMillis: config.profile.runtime.pool.connectionTimeoutMillis,
      statement_timeout: config.profile.runtime.timeouts.statementMillis,
      lock_timeout: config.profile.runtime.timeouts.lockMillis,
      idle_in_transaction_session_timeout: config.profile.runtime.timeouts.idleInTransactionMillis,
      application_name: `projed-dev139-s1-${config.entry}`,
    });
    if (config.managedJobTransport) {
      // pg-pool can resolve end() while removed clients are still closing.
      // Keep the Job slot until every established socket has actually ended.
      this.#pool.on('connect', client => {
        const ended = new Promise<void>(resolve => client.once('end', resolve));
        this.#jobConnections.add(ended);
        void ended.then(() => this.#jobConnections.delete(ended));
      });
    }
    this.#pool.on('error', (error) => {
      console.error(JSON.stringify({ event: 'db_idle_client_error', code: (error as NodeJS.ErrnoException).code ?? 'UNKNOWN' }));
    });
  }

  async checkout(): Promise<DatabaseLease> {
    if (this.#closed) throw new KernelError('DB_UNAVAILABLE', 'Database is shutting down', 503);
    if (this.#pool.waitingCount >= this.#config.profile.runtime.pool.maxWaiting) {
      throw new KernelError('DB_BUSY', 'Database pool queue is full', 503);
    }
    let client: PoolClient;
    try {
      client = await this.#pool.connect();
    } catch (error) {
      if (this.#config.managedJobTransport === true
          && typeof error === 'object' && error !== null
          && 'code' in error && error.code === 'DB_AUTH_UNAVAILABLE') throw error;
      throw new KernelError('DB_UNAVAILABLE', 'Database checkout failed', 503, { cause: error });
    }
    // pg-pool only owns the idle Client error listener. Once checked out, this
    // lease must contain transport errors without treating the request as successful.
    let failed = false;
    let released = false;
    const onClientError = (error: NodeJS.ErrnoException) => {
      failed = true;
      console.error(JSON.stringify({ event: 'db_leased_client_error', code: error.code ?? 'UNKNOWN' }));
    };
    client.on('error', onClientError);
    const release = (destroy = false) => {
      if (released) return;
      released = true;
      try { client.release(destroy || failed); }
      finally { client.removeListener('error', onClientError); }
    };
    if (this.#closed) {
      release(true);
      throw new KernelError('DB_UNAVAILABLE', 'Database is shutting down', 503);
    }
    if (this.#config.env === 'managed') {
      try { await prepareManagedDatabaseSession(client, this.#config.binding, 'runtime'); }
      catch {
        release(true);
        throw new KernelError('DB_BOUNDARY_INVALID', 'Managed database session was rejected', 503);
      }
      if (this.#closed) {
        release(true);
        throw new KernelError('DB_UNAVAILABLE', 'Database is shutting down', 503);
      }
    }
    if (this.#config.binding.localRuntimeLogin !== undefined) {
      try {
        if (this.#config.env !== 'disposable' || !['jenfu_local_shared_daily','jenfu_local_dev023'].includes(this.#config.binding.databaseName)
          || this.#config.binding.localRuntimeLogin !== 'projed_local_runtime_login') throw new Error('Wrong local binding');
        const identity = (await client.query(`SELECT session_user::text AS login,
          login.rolcanlogin AND NOT(login.rolsuper OR login.rolbypassrls OR login.rolcreatedb OR login.rolcreaterole) AS safe_login,
          NOT runtime.rolcanlogin AND NOT(runtime.rolsuper OR runtime.rolbypassrls) AS safe_runtime,
          pg_has_role(session_user,'projed_runtime_disposable','MEMBER') AS runtime_member,
          pg_has_role(session_user,'projed_owner_disposable','MEMBER') AS owner_member,
          (SELECT count(*) FROM pg_auth_members WHERE member=login.oid) AS memberships
          FROM pg_roles login CROSS JOIN pg_roles runtime
          WHERE login.rolname=session_user AND runtime.rolname='projed_runtime_disposable'`)).rows[0];
        if (!identity || identity.login !== 'projed_local_runtime_login' || !identity.safe_login || !identity.safe_runtime
          || !identity.runtime_member || identity.owner_member || Number(identity.memberships) !== 1) throw new Error('Unsafe local login');
        await client.query('SET ROLE projed_runtime_disposable');
      } catch {
        release(true);
        throw new KernelError('DB_BOUNDARY_INVALID','Shared disposable connection role was rejected',503);
      }
    }
    if (failed) {
      release(true);
      throw new KernelError('DB_UNAVAILABLE', 'Database connection failed', 503);
    }
    return { client, release };
  }

  async assertRuntimeBoundary(expected: readonly ExpectedMigration[], policy: RuntimeMigrationPolicy = 'strict'): Promise<void> {
    const accepted = acceptedMigrationLedgers(expected, this.#config, policy);
    const lease = await this.checkout();
    try {
      const identity = await lease.client.query<{
        database_name: string; role_name: string; is_superuser: boolean; bypass_rls: boolean;
      }>(`
        SELECT current_database() AS database_name, current_user AS role_name,
               r.rolsuper AS is_superuser, r.rolbypassrls AS bypass_rls
          FROM pg_catalog.pg_roles AS r WHERE r.rolname = current_user
      `);
      const role = identity.rows[0];
      if (!role || role.database_name !== this.#config.binding.databaseName
          || role.role_name !== this.#config.binding.runtimeRole || role.is_superuser || role.bypass_rls) {
        throw new KernelError('DB_BOUNDARY_INVALID', 'Runtime database identity mismatch', 503);
      }
      const metadata = await lease.client.query<{
        app_key: string; kernel_contract_version: number; database_name: string;
      }>('SELECT app_key, kernel_contract_version, database_name FROM projed_core.runtime_metadata WHERE id = 1');
      const marker = metadata.rows[0];
      if (!marker || marker.app_key !== 'projed' || marker.kernel_contract_version !== 1
          || marker.database_name !== this.#config.binding.databaseName) {
        throw new KernelError('DB_BOUNDARY_INVALID', 'Runtime marker mismatch', 503);
      }
      const ledger = await lease.client.query<{ version: string; checksum: string }>(
        'SELECT version, checksum FROM projed_core.schema_migrations ORDER BY version',
      );
      if (!migrationLedgerMatches(ledger.rows, accepted.map(rows=>[...rows].sort((a,b)=>a.version<b.version?-1:a.version>b.version?1:0)))) {
        throw new KernelError('DB_BOUNDARY_INVALID', 'Migration ledger mismatch', 503);
      }
    } catch (error) {
      lease.release(!(error instanceof KernelError));
      if (error instanceof KernelError) throw error;
      throw new KernelError('DB_BOUNDARY_INVALID', 'Runtime database boundary check failed', 503, { cause: error });
    }
    lease.release();
  }

  async readReleaseNotice() {
    const lease = await this.checkout();
    try {
      const result = await lease.client.query(`SELECT event_id AS "eventId", scope, starts_at AS "startsAt", updated_at AS "updatedAt",
      least(expires_at, statement_timestamp()+interval '90 seconds') AS "expiresAt"
      FROM projed_core.release_notice_v1 WHERE expires_at > statement_timestamp()`);
      return result.rows[0] ?? null;
    } catch (error) {
      if ((error as {code?: string}).code === '42P01') return null; // Prior schema during rollout.
      throw error;
    } finally { lease.release(); }
  }

  async readiness(expected: readonly ExpectedMigration[], policy: RuntimeMigrationPolicy = 'strict'): Promise<boolean> {
    let lease: DatabaseLease | undefined;
    let releaseAttempted = false;
    try {
      const accepted = acceptedMigrationLedgers(expected, this.#config, policy);
      lease = await this.checkout();
      const result = await lease.client.query<{ ok: boolean }>(`
        SELECT current_database() = $1
          AND current_user = $2
          AND EXISTS (
            SELECT 1 FROM projed_core.runtime_metadata
             WHERE id = 1 AND app_key = 'projed' AND kernel_contract_version = 1 AND database_name = $1
          )
          AND (
            SELECT COALESCE(
              jsonb_agg(jsonb_build_array(version, checksum) ORDER BY version),
              '[]'::jsonb
            ) IN (SELECT value FROM jsonb_array_elements($3::jsonb))
            FROM projed_core.schema_migrations
          ) AS ok
      `, [
        this.#config.binding.databaseName,
        this.#config.binding.runtimeRole,
        JSON.stringify(accepted.map(ledger => [...ledger].sort((a,b)=>a.version<b.version?-1:a.version>b.version?1:0).map(({ version, checksum }) => [version, checksum]))),
      ]);
      releaseAttempted = true;
      lease.release();
      return result.rows[0]?.ok === true;
    } catch {
      if (lease && !releaseAttempted) {
        releaseAttempted = true;
        try {
          lease.release(true);
        } catch {
          // Readiness must remain a boolean even when lease cleanup fails.
        }
      }
      return false;
    }
  }

  async end(): Promise<void> {
    this.#closed = true;
    await this.#pool.end();
    if (this.#jobConnections.size) await Promise.all(this.#jobConnections);
  }
}
