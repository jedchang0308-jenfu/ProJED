import { createHash } from 'node:crypto';

// This entry runs after the managed job has verified its identity, source
// checksums, database and complete ledger under the migration advisory lock.
export async function runNoticeCommand(client, manifest, input) {
  const {sourceRevision, releaseId} = manifest;
  if (!/^[0-9a-f]{40}$/.test(sourceRevision ?? '') || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(releaseId ?? '') ||
      input?.sourceRevision !== sourceRevision || input.releaseId !== releaseId ||
      Object.keys(input).sort().join(',') !== 'change,releaseId,sourceRevision') throw Error('NOTICE_BINDING_INVALID');
  const digest = createHash('sha256').update(JSON.stringify([sourceRevision,releaseId])).digest('hex');
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE projed_owner_disposable');
    const generation = input.change === 'read' ? await noticeGeneration(client)
      : await changeNotice(client, digest, input.change);
    await client.query('COMMIT');
    return {releaseId, sourceRevision, generation};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

// Only the owner runner supplies its verified release digest and bound migrator connection.
// Never accept owner identity or SQL from a public request.
export async function noticeGeneration(client) {
  const row = await client.query('SELECT generation::text FROM projed_core.release_notice_v1 WHERE singleton');
  return Number(row.rows[0].generation);
}

export async function changeNotice(client, releaseDigest, change) {
  const { action, generation, eventId, scope, startsAt, expiresAt } = change;
  const cancel = action === 'cancel';
  const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === (value.includes('.') ? value : value.replace('Z', '.000Z'));
  if (typeof releaseDigest !== 'string' || !/^[0-9a-f]{64}$/.test(releaseDigest) ||
      !['schedule','reschedule','cancel'].includes(action) || !Number.isSafeInteger(generation) || generation < 0 ||
      typeof eventId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(eventId) ||
      Object.keys(change).some(key => !(cancel ? ['action','generation','eventId'] :
        ['action','generation','eventId','scope','startsAt','expiresAt']).includes(key)) ||
      (!cancel && (!['all','writes'].includes(scope) || !timestamp(startsAt) || !timestamp(expiresAt)
        || Date.parse(startsAt) >= Date.parse(expiresAt)))) throw Error('NOTICE_INPUT_INVALID');
  const result = await client.query(`UPDATE projed_core.release_notice_v1
    SET generation = generation + 1, updated_at = statement_timestamp(),
        owner_ref = CASE WHEN $1='cancel' THEN NULL ELSE $2 END,
        event_id = CASE WHEN $1='cancel' THEN NULL ELSE $3::uuid END,
        scope = $5, starts_at = $6::timestamptz, expires_at = $7::timestamptz
    WHERE singleton AND generation = $4::bigint AND
      (($1='schedule' AND (owner_ref IS NULL OR expires_at <= statement_timestamp()) AND event_id IS DISTINCT FROM $3::uuid)
       OR ($1 IN ('reschedule','cancel') AND owner_ref = $2 AND event_id = $3::uuid AND expires_at > statement_timestamp()))
    RETURNING generation::text`, [action,releaseDigest,eventId,generation,scope ?? null,startsAt ?? null,expiresAt ?? null]);
  if (result.rowCount !== 1) throw Error('NOTICE_CONFLICT');
  return Number(result.rows[0].generation);
}
