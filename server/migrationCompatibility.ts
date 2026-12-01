import type { RuntimeConfig } from './config.js';
import type { ExpectedMigration } from './db.js';
import type { OriginSwitchConfig } from './originSwitchConfig.js';

export type RuntimeMigrationPolicy = 'strict' | 'origin-switch-disabled';

/** Derived from the parsed feature configuration, never an environment bypass. */
export function runtimeMigrationPolicy(campaign: OriginSwitchConfig | null | undefined): RuntimeMigrationPolicy {
  return campaign == null ? 'origin-switch-disabled' : 'strict';
}

/** Temporary 0052 -> 0053 bridge. The source profile/binding still contains all
 * 53 migrations. Only the named, disabled feature's final migration may be
 * absent; both accepted ledgers are complete checksum-pinned snapshots.
 * Remove this exception once all supported runtimes require 0053. */
export function acceptedMigrationLedgers(
  expected: readonly ExpectedMigration[], config: RuntimeConfig, policy: RuntimeMigrationPolicy = 'strict',
): readonly (readonly ExpectedMigration[])[] {
  const full = Object.freeze(expected.map(item => Object.freeze({ ...item })));
  const profile = config.profile.migrations;
  const bound = (full.length === 53 || full.length === 54) && profile?.length === full.length
    && full.every((item, index) => item.version.startsWith(`${String(index + 1).padStart(4, '0')}_`)
      && /^[a-f0-9]{64}$/u.test(item.checksum)
      && profile[index]?.version === item.version
      && profile[index]?.path === `db/migrations/${item.version}.sql`
      && config.binding.migrationSha256[profile[index]!.path] === item.checksum);
  if (!bound) return Object.freeze([full]);
  if (full.length === 54 && full[53]?.version === '0054_remembered_device_session_v1') {
    // This runtime uses the old task writer. 0055 adds an isolated receipt
    // table and preserves its existing writes and session contract.
    return Object.freeze([full, Object.freeze([...full, Object.freeze({
      version: '0055_dependency_schedule_operations_v1',
      checksum: 'd56119f9b9f9c020671547e1a271ff05ac669bdaf4f4c43b7eecec436039d33e',
    })])]);
  }
  if (full.length !== 53 || full[51]?.version !== '0052_orgmaster_user_directory_v1'
      || full[52]?.version !== '0053_origin_switch_intents_v1') return Object.freeze([full]);
  // This predecessor only issues v1 sessions. 0054 preserves their schema and
  // semantics. Accept the exact forward migration before enabling v2 issuance.
  const afterDeviceMigration = Object.freeze([...full, Object.freeze({
    version: '0054_remembered_device_session_v1',
    checksum: 'e8c1701f7feedd55f23237fcfad8ac50feee379af262b0265288b8eefa8d9d73',
  })]);
  return Object.freeze(policy === 'origin-switch-disabled'
    ? [full, Object.freeze(full.slice(0, 52)), afterDeviceMigration]
    : [full, afterDeviceMigration]);
}

export function migrationLedgerMatches(
  ledger: readonly ExpectedMigration[], accepted: readonly (readonly ExpectedMigration[])[],
): boolean {
  return accepted.some(expected => ledger.length === expected.length
    && expected.every((item, index) => ledger[index]?.version === item.version && ledger[index]?.checksum === item.checksum));
}
