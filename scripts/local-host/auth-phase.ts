import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { PoolClient } from 'pg';

function phase(sql: unknown) {
  if (typeof sql !== 'string') return 'query';
  const text = sql.trim().toUpperCase();
  if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(text)) return text.toLowerCase();
  if (text.includes('PG_ADVISORY_XACT_LOCK')) return 'transaction-lock';
  if (text.includes('INSERT INTO PROJED_CORE.APP_SESSIONS')) return 'session-insert';
  if (text.includes('ACCOUNT_AUTHORIZATION_GUARDS')) return 'guard-read';
  if (text.includes('PROJED_LOCAL.PEOPLE')) return 'person-read';
  if (text.includes('SET_CONFIG')) return 'context';
  return 'permission-or-session-query';
}

/** Local-only diagnostics: no SQL text, parameters, account IDs, tokens or hashes. */
export function localAuthPhaseTrace(client: PoolClient): { client: PoolClient; finish(outcome: 'committed' | 'failed'): void } {
  if (process.env.PROJED_LOCAL_TRACE_PHASES !== '1') return { client, finish() {} };
  const started = performance.now();
  let lastFinished = started;
  let finished = false;
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  const queries: Array<{ phase: string; startedMs: number; gapMs: number; elapsedMs?: number; code?: string }> = [];
  const traced = new Proxy(client, {
    get(target, key) {
      if (key !== 'query') return Reflect.get(target, key, target);
      return async (...args: unknown[]) => {
        const now = performance.now();
        const item: (typeof queries)[number] = { phase: phase(args[0]), startedMs: Math.round(now - started), gapMs: Math.round(now - lastFinished) };
        queries.push(item);
        try { return await Reflect.apply(target.query, target, args); }
        catch (error) {
          item.code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
          throw error;
        } finally { lastFinished = performance.now(); item.elapsedMs = Math.round(lastFinished - now); }
      };
    },
  });
  return {
    client: traced,
    finish(outcome: 'committed' | 'failed') {
      if (finished) return;
      finished = true;
      loop.disable();
      console.log(JSON.stringify({
        event: 'local-auth-transaction-phases', outcome, elapsedMs: Math.round(performance.now() - started),
        backendPid: (client as PoolClient & { processID?: number }).processID ?? null,
        eventLoopLagMaxMs: Math.round(loop.max / 1e6), queries,
      }));
    },
  };
}
