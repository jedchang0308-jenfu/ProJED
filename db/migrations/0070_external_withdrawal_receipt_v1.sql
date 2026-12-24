-- A committed withdrawal is the only fact exposed to the qualification owner.
-- No contact, recipient, board or invitation token is projected.
-- Actor-context predicates apply to the runtime only. The owner view and
-- snapshot importer each have their own restricted policy. The contract
-- consumer must not receive execution rights to private actor functions.
ALTER POLICY board_invite_manager_read_v1 ON projed_core.board_invites TO projed_runtime_disposable;
ALTER POLICY board_invite_recipient_read_v1 ON projed_core.board_invites TO projed_runtime_disposable;
CREATE POLICY external_withdrawal_receipt_owner_v1 ON projed_core.board_invites
  FOR SELECT TO projed_owner_disposable
  USING (external_inviter_principal_id IS NOT NULL AND
    (status='revoked' OR (status='accepted' AND external_access_revoked_at IS NOT NULL)));
CREATE VIEW projed_contract.v_external_withdrawal_receipts_v1 WITH (security_barrier=true) AS
  SELECT id AS request_id FROM projed_core.board_invites
  WHERE external_inviter_principal_id IS NOT NULL AND
    (status='revoked' OR (status='accepted' AND external_access_revoked_at IS NOT NULL));
REVOKE ALL ON projed_contract.v_external_withdrawal_receipts_v1 FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN
    GRANT USAGE ON SCHEMA projed_contract TO jenfu_orgmaster_migrator;
    GRANT SELECT ON projed_contract.v_external_withdrawal_receipts_v1 TO jenfu_orgmaster_migrator;
  END IF;
END $$;
