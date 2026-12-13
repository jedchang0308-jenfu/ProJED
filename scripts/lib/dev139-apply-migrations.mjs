// The caller has already checked the source profile, file hashes, target login
// and database, and holds the existing session migration advisory lock.
const expansionStart = 55;
const PRINCIPAL_TAIL = Object.freeze([
  ['0056_application_administrator_v1', '1b4cd093cef0971e77bee80012bee9e1eb0b4e97cc1479014ac56fbec5dff534'],
  ['0057_principal_session_fence_v1', '2581e5ad9de42441b7a58032e04ef1cbfcb10601c7bf1f68af7fa06686c7dec5'],
  ['0058_principal_session_fence_acl_v1', '13836bbb8d8930d07b45ef42c3096c3d9934e18ced89102ebc14cba68efe73e7'],
  ['0059_session_admission_principal_fence_v1', '5962d4b71145002fc8f0a06a40b4b68fe710a143bf93bf150c690ddef4f62c0f'],
]);
const expansionEnd = expansionStart + PRINCIPAL_TAIL.length;
const LOCAL_SESSION_POLICY = Object.freeze(['0060_local_persistent_session_policy_v1','39ffa347f0133f7bd9a38525e9c91b68d8b5a6a885b09ed6be71d4f7b0a2a510']);

export async function applySourceMigrations(client, migrations, ownerRole) {
  if (ownerRole !== 'projed_owner_disposable') throw new Error('Unexpected migration owner');
  // The caller validates the target against the source allowlist. A new
  // allowed suffix must not change the atomicity of an earlier prefix.
  if (migrations.length > expansionStart && !PRINCIPAL_TAIL.every(([version, checksum], i) =>
    migrations[expansionStart + i]?.version === version && migrations[expansionStart + i]?.checksum === checksum)) {
    throw new Error('Principal expansion requires the exact source-owned migration checksums');
  }
  if (migrations.length >= 60 && (migrations[59]?.version !== LOCAL_SESSION_POLICY[0]
      || migrations[59]?.checksum !== LOCAL_SESSION_POLICY[1])) {
    throw new Error('Local session policy requires the exact source-owned migration checksum');
  }
  if (migrations.length >= 61 && (migrations[60]?.version !== '0061_remembered_device_continuity_v1'
      || migrations[60]?.checksum !== 'bf0587b0d43491f9485a5424816b025d339aa16026c44058cba4b198b194ddf0')) {
    throw new Error('Remembered device continuity requires the exact source-owned migration checksum');
  }
  for (let index = 0; index < migrations.length;) {
    // A failed expansion remains the original 55 schema. Never leave a
    // partially enabled administrator policy/fence or alter old ledger rows.
    const end = index === expansionStart ? expansionEnd : index + 1;
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE projed_owner_disposable');
      if (index === expansionStart) {
        await client.query("SET LOCAL lock_timeout='5s'");
        await client.query("SET LOCAL statement_timeout='30s'");
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
      }
      const exists = await client.query("SELECT to_regclass('projed_core.schema_migrations') AS ledger");
      const ledger = exists.rows[0]?.ledger
        ? (await client.query('SELECT version, checksum FROM projed_core.schema_migrations ORDER BY version')).rows : [];
      if (!exists.rows[0]?.ledger && index !== 0) throw new Error('Migration ledger is missing');
      if (ledger.length < index || ledger.length > migrations.length
          || (ledger.length > expansionStart && ledger.length < expansionEnd)
          || ledger.some((row, i) =>
        row.version !== migrations[i]?.version || row.checksum !== migrations[i]?.checksum)) {
        throw new Error(`Migration ledger prefix mismatch before ${migrations[index].version}`);
      }
      for (let i = index; i < end; i++) {
        if (i < ledger.length) continue;
        const migration = migrations[i];
        await client.query(migration.sql);
        await client.query('INSERT INTO projed_core.schema_migrations(version, checksum) VALUES ($1, $2)',
          [migration.version, migration.checksum]);
      }
      await client.query('COMMIT');
      index = end;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
}
