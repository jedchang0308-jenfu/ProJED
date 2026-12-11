// Opt-in observer for the task-owned local host. Never records parameters or credentials.
import { createRequire } from 'node:module';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';

const file = process.env.PROJED_LOCAL_UPSTREAM_TRACE_FILE;
if (file) {
  const own = new URL(process.env.PROJED_LOCAL_UPSTREAM_TRACE_ORIGIN);
  if (process.env.K_SERVICE || process.env.K_REVISION || process.env.NODE_ENV === 'production'
    || !isAbsolute(file) || own.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(own.hostname)
    || !own.port || own.username || own.password || own.pathname !== '/' || own.search || own.hash) {
    throw Error('Upstream trace is restricted to an explicitly bound local host.');
  }
  const sha = text => createHash('sha256').update(text).digest('hex');
  const record = value => appendFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now(), ...value }) + '\n', { mode: 0o600 });
  const pg = createRequire(import.meta.url)('pg');
  const query = pg.Client.prototype.query;
  pg.Client.prototype.query = function (...args) {
    const sql = typeof args[0] === 'string' ? args[0] : args[0]?.text;
    if (typeof sql === 'string' && /(?:orgmaster|platform)_contract\s*\./i.test(sql)) {
      record({ kind: /orgmaster_contract\s*\.\s*read_projed_application_administrators_v1\b/i.test(sql)
        ? 'effective-authority' : 'upstream-sql', sqlSha256: sha(sql) });
    }
    return query.apply(this, args);
  };
  const fetch = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== own.origin) record({ kind: 'upstream-http', origin: url.origin, pathSha256: sha(url.pathname) });
    return fetch.call(this, input, init);
  };
  record({ kind: 'trace-start', origin: own.origin });
}
