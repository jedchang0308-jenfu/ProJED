import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sha256, type RuntimeConfig, type SourceProfile } from '../../../server/config.js';
import { RuntimeDatabase, type DatabaseLease, type ExpectedMigration } from '../../../server/db.js';
import { createKernelHttpServer } from '../../../server/http.js';
import { acceptedMigrationLedgers, migrationLedgerMatches, runtimeMigrationPolicy } from '../../../server/migrationCompatibility.js';

const currentProfile = JSON.parse(readFileSync('config/dev-139/s3-read-disposable.profile.json', 'utf8')) as SourceProfile;
// Keep the exact 0052 -> 0053 bridge fixture. New device runtimes require 0054.
const profile = { ...currentProfile, migrations: currentProfile.migrations.slice(0, 53) };
const expected = profile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) }));
const config: RuntimeConfig = {
  env: 'disposable', entry: 'main', host: '127.0.0.1', port: 0,
  databaseUrl: 'postgres://unused@127.0.0.1:1/unused', profilePath: 'fixture-profile', profile,
  bindingPath: 'fixture-binding', staticRoot: 'fixture-static',
  binding: { databaseName: 'unused', databasePort: 1, runtimeRole: 'projed_runtime_disposable',
    profileSha256: 'a'.repeat(64), staticFixtureSha256: 'b'.repeat(64),
    migrationSha256: Object.fromEntries(profile.migrations.map(({ path }, index) => [path, expected[index]!.checksum])) },
};
const campaign = { campaign: 'fixture', routes: [] };
const clone = () => expected.map(value => ({ ...value }));

test('ASR budget lookup adds only the run primary key constraint before the existing authorization checks', () => {
  const original = readFileSync('db/migrations/0035_meeting_cloud_speech_reservation_v1.sql', 'utf8').replaceAll('\r','');
  const body = original.slice(original.indexOf('CREATE FUNCTION projed_core.meeting_asr_prepare_budget_scope_v1')).split('$$;')[0]!;
  const next = readFileSync('db/migrations/0068_meeting_asr_budget_lookup_v1.sql', 'utf8').replaceAll('\r','');
  assert.ok(next.includes("WHERE run.id=CASE WHEN current_setting('projed.meeting_asr_run_id',true)"));
  assert.ok(next.includes("THEN current_setting('projed.meeting_asr_run_id',true)::uuid END"));
  assert.equal(next.slice(next.indexOf('CREATE OR REPLACE')).trim().replace('CREATE OR REPLACE','CREATE')
    .replace(/WHERE run\.id=CASE[^;]+?END\s+AND /u, 'WHERE '), body + '$$;');
});

test('the current runtime accepts only its supported complete ledgers', () => {
  const currentExpected = currentProfile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) }));
  const currentConfig = { ...config, profile: currentProfile, binding: { ...config.binding,
    migrationSha256: Object.fromEntries(currentProfile.migrations.map(({ path }, index) => [path, currentExpected[index]!.checksum])) } };
  for (const policy of [undefined, 'strict', 'origin-switch-disabled'] as const) {
    const accepted = acceptedMigrationLedgers(currentExpected, currentConfig, policy);
    assert.equal(currentExpected.at(-1)?.version, '0068_meeting_asr_budget_lookup_v1');
    assert.deepEqual(accepted.map(value => value.length), [70,71,68]);
    assert.equal(migrationLedgerMatches(currentExpected, accepted), true);
    assert.equal(migrationLedgerMatches(currentExpected.slice(0,-1), accepted), false);
    const extension = {version:'0069_ai_admission_fence_v1',
      checksum:'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3'};
    assert.equal(migrationLedgerMatches([...currentExpected,extension],accepted),true);
    for (const suffix of [[{...extension,checksum:'f'.repeat(64)}],[{...extension,version:'0069_other'}],[extension,extension]]) {
      assert.equal(migrationLedgerMatches([...currentExpected,...suffix],accepted),false);
    }
    const prior = currentExpected.slice(0,68);
    assert.equal(migrationLedgerMatches(prior, accepted), true);
    assert.equal(migrationLedgerMatches(prior.slice(0,-1), accepted), false);
    const drift = structuredClone(prior);
    drift[67]!.checksum = '0'.repeat(64);
    assert.equal(migrationLedgerMatches(drift, accepted), false);
    assert.equal(migrationLedgerMatches([...prior, prior[67]!], accepted), false);
    assert.equal(migrationLedgerMatches(currentExpected.slice(0, 53), accepted), false);
    assert.equal(migrationLedgerMatches(currentExpected.slice(0, 52), accepted), false);
  }
});

test('device predecessor accepts exactly the additive schedule receipt migration', () => {
  const deviceProfile = { ...currentProfile, migrations: currentProfile.migrations.slice(0, 54) };
  const ledger = deviceProfile.migrations.map(({ version, path }) => ({ version, checksum: sha256(readFileSync(path)) }));
  const deviceConfig = { ...config, profile: deviceProfile, binding: { ...config.binding,
    migrationSha256: Object.fromEntries(deviceProfile.migrations.map(({ path }, i) => [path, ledger[i]!.checksum])) } };
  const accepted = acceptedMigrationLedgers(ledger, deviceConfig);
  assert.deepEqual(accepted.map(items => items.length), [54, 55]);
  assert.equal(migrationLedgerMatches([...ledger, { version: '0055_dependency_schedule_operations_v1', checksum: 'f'.repeat(64) }], accepted), false);
  const next = currentProfile.migrations[54];
  if (next) assert.equal(migrationLedgerMatches([...ledger, { version: next.version, checksum: sha256(readFileSync(next.path)) }], accepted), true);
});

test('only disabled campaign permits the pinned full 52 or 53 snapshots; default remains strict', () => {
  const accepted = acceptedMigrationLedgers(expected, config, runtimeMigrationPolicy(null));
  assert.deepEqual(accepted.map(value => value.length), [53, 52, 54]);
  assert.equal(migrationLedgerMatches(expected, accepted), true);
  assert.equal(migrationLedgerMatches(expected.slice(0, 52), accepted), true);
  for (const policy of [undefined, runtimeMigrationPolicy(campaign)] as const) {
    assert.equal(migrationLedgerMatches(expected.slice(0, 52), acceptedMigrationLedgers(expected, config, policy)), false);
    assert.equal(migrationLedgerMatches(expected, acceptedMigrationLedgers(expected, config, policy)), true);
  }
});

test('v1 bridge accepts only the exact additive device migration after its complete ledger', () => {
  const device = { version: '0054_remembered_device_session_v1', checksum: 'e8c1701f7feedd55f23237fcfad8ac50feee379af262b0265288b8eefa8d9d73' };
  for (const policy of ['strict', 'origin-switch-disabled'] as const) {
    const accepted = acceptedMigrationLedgers(expected, config, policy);
    assert.equal(migrationLedgerMatches([...expected, device], accepted), true);
    assert.equal(migrationLedgerMatches([...expected, { ...device, checksum: '0'.repeat(64) }], accepted), false);
    assert.equal(migrationLedgerMatches([...expected.slice(1), device], accepted), false);
  }
});

test('bridge rejects damaged, shorter, reordered and unknown-extra ledgers', () => {
  const accepted = acceptedMigrationLedgers(expected, config, 'origin-switch-disabled');
  const wrongChecksum = clone(); wrongChecksum[0]!.checksum = 'f'.repeat(64);
  const wrongLastChecksum = clone(); wrongLastChecksum[52]!.checksum = 'f'.repeat(64);
  const missingMiddle = clone(); missingMiddle.splice(20, 1);
  const reordered = clone(); [reordered[0], reordered[1]] = [reordered[1]!, reordered[0]!];
  for (const ledger of [wrongChecksum, wrongLastChecksum, missingMiddle, reordered, expected.slice(0, 51),
    [...expected, { version: '0054_unknown_v1', checksum: 'a'.repeat(64) }]]) {
    assert.equal(migrationLedgerMatches(ledger, accepted), false);
  }
});

test('compatibility cannot be generalized to another tail, future source or unbound checksums', () => {
  const otherTail = clone(); otherTail[52]!.version = '0053_other_v1';
  const unbound = clone(); unbound[0]!.checksum = 'f'.repeat(64);
  for (const source of [otherTail, unbound, expected.slice(0, 52),
    [...expected, { version: '0054_unknown_v1', checksum: 'a'.repeat(64) }]]) {
    assert.equal(acceptedMigrationLedgers(source, config, 'origin-switch-disabled').length, 1);
  }
  const accepted = acceptedMigrationLedgers(expected, config, 'origin-switch-disabled');
  assert.ok(Object.isFrozen(accepted) && Object.isFrozen(accepted[0]) && Object.isFrozen(accepted[0]![0]));
});

function fixture(ledger: readonly ExpectedMigration[], invalidIdentity = false) {
  const database = new RuntimeDatabase(config);
  const releases: boolean[] = [];
  Object.defineProperty(database, 'checkout', { value: async (): Promise<DatabaseLease> => ({
    client: { async query(sql: string, values: unknown[] = []) {
      if (sql.includes('jsonb_array_elements')) {
        const snapshots = JSON.parse(String(values[2])) as [string, string][][];
        const actual = ledger.map(item => [item.version, item.checksum]);
        return { rows: [{ ok: !invalidIdentity && snapshots.some(value => JSON.stringify(value) === JSON.stringify(actual)) }] };
      }
      if (sql.includes('pg_catalog.pg_roles')) return { rows: [{ database_name: 'unused',
        role_name: invalidIdentity ? 'wrong' : config.binding.runtimeRole, is_superuser: false, bypass_rls: false }] };
      if (sql.includes('runtime_metadata')) return { rows: [{ app_key: 'projed', kernel_contract_version: 1, database_name: 'unused' }] };
      return { rows: ledger };
    } } as unknown as DatabaseLease['client'], release: (destroy = false) => { releases.push(destroy); },
  }) });
  return { database, releases };
}

test('startup and readiness use the same snapshots and retain identity rejection', async () => {
  for (const [ledger, invalidIdentity] of [[expected.slice(0, 52), false], [expected, false],
    [expected.slice(0, 51), false], [expected, true]] as const) {
    const { database, releases } = fixture(ledger, invalidIdentity);
    try {
      for (const policy of ['strict', 'origin-switch-disabled'] as const) {
        const valid = !invalidIdentity && (ledger.length === 53 || policy === 'origin-switch-disabled' && ledger.length === 52);
        if (valid) await database.assertRuntimeBoundary(expected, policy);
        else await assert.rejects(database.assertRuntimeBoundary(expected, policy), { code: 'DB_BOUNDARY_INVALID' });
        assert.equal(await database.readiness(expected, policy), valid);
      }
      assert.equal(releases.length, 4);
    } finally { await database.end(); }
  }
});

test('HTTP readiness remains strict while the origin-switch campaign is enabled', async () => {
  for (const originSwitchCampaign of [null, campaign]) {
    const { database } = fixture(expected.slice(0, 52));
    const http = createKernelHttpServer({ ...config, host: '127.0.0.1', port: 0 }, database, expected, { originSwitchCampaign });
    try {
      const address = await http.listen();
      const response = await fetch(`http://${address.host}:${address.port}/health/ready`);
      assert.equal(response.status, originSwitchCampaign ? 503 : 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    } finally { await http.shutdown(); }
  }
});

test('board recovery accepts only the pinned additive extension of the full 65-entry source', () => {
  const source = currentProfile.migrations.slice(0,65);
  const rows = source.map(({version,path}) => ({version,checksum:sha256(readFileSync(path))}));
  const runtime = {...config, profile:{...currentProfile,migrations:source}, binding:{...config.binding,
    migrationSha256:Object.fromEntries(source.map(({path},i)=>[path,rows[i]!.checksum]))}};
  const next = {version:'0064_board_scope_and_invite_rotation_v1',
    checksum:'fd5f8401993f58d165ab73abdf6904bdf256248e6e97bba15e1a3311ef073fb9'};
  const ordered = [...rows,next].sort((a,b)=>a.version.localeCompare(b.version));
  const accepted = acceptedMigrationLedgers(rows,runtime).map(list=>[...list].sort((a,b)=>a.version.localeCompare(b.version)));
  assert.equal(migrationLedgerMatches(ordered,accepted),true);
  assert.equal(migrationLedgerMatches([...ordered.slice(0,-1), {...next,checksum:'0'.repeat(64)}],accepted),false);
  assert.equal(migrationLedgerMatches([...ordered,next],accepted),false);
  assert.equal(migrationLedgerMatches(ordered.slice(1),accepted),false);
  assert.equal(acceptedMigrationLedgers([{...rows[0]!,checksum:'0'.repeat(64)},...rows.slice(1)],runtime).length,1);
});

test('inbox recovery accepts only the pinned additive extension of the full 66-entry source', () => {
  const source = currentProfile.migrations.slice(0,66);
  const rows = source.map(({version,path}) => ({version,checksum:sha256(readFileSync(path))}));
  const runtime = {...config, profile:{...currentProfile,migrations:source}, binding:{...config.binding,
    migrationSha256:Object.fromEntries(source.map(({path},i)=>[path,rows[i]!.checksum]))}};
  const next = {version:'0065_recipient_inbox_v1',
    checksum:'b576299723ce44be3ce0b3a12ef28ae7bd418dc3ef003e717dc13309c187a052'};
  const ordered = [...rows,next].sort((a,b)=>a.version.localeCompare(b.version));
  const accepted = acceptedMigrationLedgers(rows,runtime).map(list=>[...list].sort((a,b)=>a.version.localeCompare(b.version)));
  const note={version:'0066_invitation_letter_v1',checksum:'b3cc84c27e6e88bf67897ba4c27a293fbbd6a0f666fe54ff0c6479fa50c3da3d'};
  assert.equal(migrationLedgerMatches([...ordered,note],accepted),true);
  assert.equal(migrationLedgerMatches([...ordered,{...note,checksum:'0'.repeat(64)}],accepted),false);
  assert.equal(migrationLedgerMatches([...ordered.slice(0,-1),note],accepted),false);
  assert.equal(migrationLedgerMatches(ordered,accepted),true);
  assert.equal(migrationLedgerMatches([...ordered.slice(0,-1), {...next,checksum:'0'.repeat(64)}],accepted),false);
  assert.equal(migrationLedgerMatches([...ordered,next],accepted),false);
  assert.equal(migrationLedgerMatches(ordered.slice(1),accepted),false);
  assert.equal(acceptedMigrationLedgers([{...rows[0]!,checksum:'0'.repeat(64)},...rows.slice(1)],runtime).length,1);
});
