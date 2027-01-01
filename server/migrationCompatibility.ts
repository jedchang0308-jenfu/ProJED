import type { RuntimeConfig } from './config.js';
import type { ExpectedMigration } from './db.js';
import type { OriginSwitchConfig } from './originSwitchConfig.js';

export type RuntimeMigrationPolicy = 'strict' | 'origin-switch-disabled' | 'ai-disabled' | 'origin-switch-and-ai-disabled';

/** Derived from the parsed feature configuration, never an environment bypass. */
export function runtimeMigrationPolicy(campaign: OriginSwitchConfig | null | undefined, aiEnabled?: boolean): RuntimeMigrationPolicy {
  if (aiEnabled === false) return campaign==null?'origin-switch-and-ai-disabled':'ai-disabled';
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
  // Forward recovery for this exact additive schema only. Older writers
  // omit link_version (default 0); the DB owns pruning in both versions.
  if (full.length === 65 && profile.length === 65
      && full[64]?.version === '0063_ai_session_continuity_compat_v1'
      && (policy === 'strict' || policy === 'origin-switch-disabled')
      && full.every(({version,checksum},i) => /^[a-f0-9]{64}$/u.test(checksum)
        && profile[i]?.version === version && profile[i]?.path === `db/migrations/${version}.sql`
        && config.binding.migrationSha256[profile[i]!.path] === checksum)) {
    return Object.freeze([full, Object.freeze([...full, Object.freeze({
      version:'0064_board_scope_and_invite_rotation_v1',
      checksum:'fd5f8401993f58d165ab73abdf6904bdf256248e6e97bba15e1a3311ef073fb9',
    })])]);
  }
  // Only the pinned inbox extension is compatible with the 66-row recovery image.
  if (full.length === 66 && profile.length === 66
      && full[65]?.version === '0064_board_scope_and_invite_rotation_v1'
      && (policy === 'strict' || policy === 'origin-switch-disabled')
      && full.every(({version,checksum},i) => /^[a-f0-9]{64}$/u.test(checksum)
        && profile[i]?.version === version && profile[i]?.path === `db/migrations/${version}.sql`
        && config.binding.migrationSha256[profile[i]!.path] === checksum)) {
    const inbox = Object.freeze([...full, Object.freeze({
      version:'0065_recipient_inbox_v1',
      checksum:'b576299723ce44be3ce0b3a12ef28ae7bd418dc3ef003e717dc13309c187a052',
    })]);
    return Object.freeze([full, inbox, Object.freeze([...inbox, Object.freeze({
      version:'0066_invitation_letter_v1',
      checksum:'b3cc84c27e6e88bf67897ba4c27a293fbbd6a0f666fe54ff0c6479fa50c3da3d',
    })])]);
  }
  // Stage this binary with AI disabled before the forward schema expansion.
  // It remains the rollback binary afterwards; a pre-AI immutable image is not
  // a supported rollback target for the expanded ledger.
  // The announcement is optional until the owner appends it. An absent table
  // never authorizes missing business migrations or an unknown checksum.
  if(full.length===74&&profile?.length===74
    &&['0060_local_persistent_session_policy_v1','0061_remembered_device_continuity_v1',
      '0060_ai_connections_v1','0061_session_control_empty_context_v1','0062_ai_effect_receipts_v1',
      '0063_ai_session_continuity_compat_v1','0064_board_scope_and_invite_rotation_v1','0065_recipient_inbox_v1','0066_invitation_letter_v1','0067_release_notice_v1','0068_meeting_asr_budget_lookup_v1','0069_ai_admission_fence_v1','0070_external_withdrawal_receipt_v1','0071_direct_board_authority_v1','0072_board_ownership_transfer_v1'].every((version,i)=>full[59+i]?.version===version)
    &&full.every((item,i)=>/^[a-f0-9]{64}$/.test(item.checksum)&&profile[i]?.version===item.version
      &&profile[i]?.path===`db/migrations/${item.version}.sql`
      &&config.binding.migrationSha256[profile[i]!.path]===item.checksum)) {
    // This binary can be staged before the trigger change. On both older
    // ledgers the admission transaction still takes the exclusive mutex.
    const beforeHandoff = Object.freeze(full.slice(0,73));
    const beforePrivacy = Object.freeze(full.slice(0,72));
    const beforeReceipt = Object.freeze(full.slice(0,71));
    const beforeAdmission = Object.freeze(full.slice(0,70));
    const withoutNotice = Object.freeze(full.slice(0,68));
    return Object.freeze(['ai-disabled','origin-switch-and-ai-disabled'].includes(policy)
      ? [full, beforeHandoff, beforePrivacy, beforeReceipt, beforeAdmission, withoutNotice, Object.freeze(full.slice(0,61))] : [full, beforeHandoff, beforePrivacy, beforeReceipt, beforeAdmission, withoutNotice]);
  }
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
      checksum: 'd7e4dcdedf7003789da66563128c67e1add98c73c2d27b0a5e9f6d1da7fa0951',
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
  return Object.freeze(['origin-switch-disabled','origin-switch-and-ai-disabled'].includes(policy)
    ? [full, Object.freeze(full.slice(0, 52)), afterDeviceMigration]
    : [full, afterDeviceMigration]);
}

export function migrationLedgerMatches(
  ledger: readonly ExpectedMigration[], accepted: readonly (readonly ExpectedMigration[])[],
): boolean {
  return accepted.some(expected => ledger.length === expected.length
    && expected.every((item, index) => ledger[index]?.version === item.version && ledger[index]?.checksum === item.checksum));
}
