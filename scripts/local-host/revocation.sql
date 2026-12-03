-- Local development extension of DEV-139/0045. Installed in the owned sandbox only.
CREATE VIEW projed_contract.v_local_test_accounts_v1 AS
  SELECT subject,local_user_id,identity_subject,principal_id,mapping_revision,auth_epoch
  FROM projed_local.people WHERE source='central-test';
CREATE FUNCTION projed_contract.invalidate_test_sessions_v1(
  identity_issuer text, identity_subject text, principal_id text,
  expected_mapping_revision text, expected_auth_epoch bigint,
  next_mapping_revision text, next_auth_epoch bigint
) RETURNS TABLE(local_user_id uuid, guard_revision bigint)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE mapped record;
BEGIN
  IF identity_issuer IS DISTINCT FROM 'urn:jenfu:local-principal-sandbox'
    OR identity_subject IS NULL OR principal_id IS NULL
    OR expected_mapping_revision !~ '^[1-9][0-9]{0,18}$'
    OR next_mapping_revision !~ '^[1-9][0-9]{0,18}$'
    OR next_mapping_revision::numeric < expected_mapping_revision::numeric
    OR next_auth_epoch<=expected_auth_epoch OR expected_auth_epoch<0 THEN
    RAISE EXCEPTION 'Invalid local test revocation input' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
  SELECT account.* INTO mapped FROM projed_contract.v_local_test_accounts_v1 account
    WHERE account.identity_subject=invalidate_test_sessions_v1.identity_subject
      AND account.principal_id=invalidate_test_sessions_v1.principal_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Exact already-published replay cannot advance the guard a second time.
  IF mapped.mapping_revision=next_mapping_revision AND mapped.auth_epoch=next_auth_epoch THEN
    PERFORM set_config('projed.revocation_local_user_id',mapped.local_user_id::text,true);
    RETURN QUERY SELECT mapped.local_user_id,guard.revision
      FROM projed_contract.v_account_session_guards_v1 guard WHERE guard.local_user_id=mapped.local_user_id;
    RETURN;
  END IF;
  IF mapped.mapping_revision<>expected_mapping_revision OR mapped.auth_epoch<>expected_auth_epoch THEN
    RAISE EXCEPTION 'Local test revocation version conflict' USING ERRCODE='40001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:account:'||mapped.local_user_id::text,0));
  PERFORM set_config('projed.revocation_local_user_id',mapped.local_user_id::text,true);
  UPDATE projed_contract.v_account_session_guards_v1 guard SET revision=guard.revision+1
    WHERE guard.local_user_id=mapped.local_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account revocation guard unavailable'; END IF;
  UPDATE projed_contract.v_local_test_accounts_v1 account
    SET mapping_revision=next_mapping_revision,auth_epoch=next_auth_epoch
    WHERE account.subject=mapped.subject;
  RETURN QUERY SELECT mapped.local_user_id,guard.revision
    FROM projed_contract.v_account_session_guards_v1 guard WHERE guard.local_user_id=mapped.local_user_id;
END;
$$;
REVOKE ALL ON projed_contract.v_local_test_accounts_v1 FROM PUBLIC;
REVOKE ALL ON FUNCTION projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN
    GRANT USAGE ON SCHEMA projed_contract TO jenfu_orgmaster_migrator;
    GRANT SELECT,UPDATE(mapping_revision,auth_epoch) ON projed_contract.v_local_test_accounts_v1 TO jenfu_orgmaster_migrator;
    GRANT SELECT,UPDATE(revision) ON projed_contract.v_account_session_guards_v1 TO jenfu_orgmaster_migrator;
    GRANT EXECUTE ON FUNCTION projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint)
      TO jenfu_orgmaster_migrator;
  END IF;
END $$;
