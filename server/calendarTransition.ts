import type { ActorQueryPort } from './actorTransaction.js';
import { KernelError } from './errors.js';
import { proJetSetting } from './proJetSetting.js';

const key = 'calendarTransitionV1';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const isList = (value: unknown): value is string[] => Array.isArray(value)
  && value.every(id => typeof id === 'string' && uuid.test(id));

// Only verified affected IDs and their exact row revisions are supplied by the operator.
// Never infer use of the old feed from its age, filters, or last access.
function affectedRows() {
  const raw = proJetSetting(process.env, 'CALENDAR_TRANSITION_V1');
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const entries = Object.entries(data);
      if (entries.every(([id, revision]) => uuid.test(id) && typeof revision === 'string'
          && /^[0-9]{16}$/.test(revision))) return entries;
    }
  } catch { /* no configuration contents in diagnostics */ }
  throw new KernelError('CONFIG_INVALID', 'Invalid calendar transition manifest');
}

export async function calendarTransition(port: ActorQueryPort, input?: unknown) {
  const confirmed = input === undefined ? [] : (input as {confirmed?: unknown} | null)?.confirmed;
  if (!isList(confirmed) || (input !== undefined && (!confirmed.length || Object.keys(input as object).length !== 1))) {
    throw new KernelError('DOMAIN_DATA_INVALID', 'Invalid calendar confirmation', 400);
  }
  const candidates = affectedRows();
  if (!candidates.length) return [];
  const profile = await port.query<{seen: unknown}>(`
    SELECT ui_preferences->'calendarTransitionV1' AS seen FROM projed_core.profiles
     WHERE id=projed_core.current_actor_user_id_v1() ${confirmed.length ? 'FOR UPDATE' : ''}
  `);
  if (!profile.rows.length) throw new KernelError('ACTOR_INVALID', 'Profile unavailable', 401);
  const seen = profile.rows[0]!.seen;
  const saved = new Set(isList(seen) ? seen : []);
  const result = await port.query<{id: string}>(`
    SELECT s.id::text FROM projed_core.calendar_subscriptions s
    JOIN unnest($1::uuid[], $2::bigint[]) AS manifest(id, revision)
      ON s.id=manifest.id AND (extract(epoch FROM s.updated_at)*1000000)::bigint=manifest.revision
    WHERE s.owner_user_id=projed_core.current_actor_user_id_v1()
      AND s.is_active AND (s.expires_at IS NULL OR s.expires_at > clock_timestamp())
    ORDER BY s.id
  `, [candidates.map(([id]) => id), candidates.map(([, revision]) => revision)]);
  const pending = result.rows.map(row => row.id).filter(id => !saved.has(id));
  const accepted = pending.filter(id => confirmed.includes(id));
  if (!accepted.length) return pending;
  const updated = await port.query(`
    UPDATE projed_core.profiles
       SET ui_preferences=jsonb_set(ui_preferences, ARRAY[$1::text], $2::jsonb), updated_at=now()
     WHERE id=projed_core.current_actor_user_id_v1()
  `, [key, JSON.stringify([...saved, ...accepted])]);
  if (updated.rowCount !== 1) throw new KernelError('ACTOR_INVALID', 'Profile unavailable', 401);
  return pending.filter(id => !accepted.includes(id));
}
