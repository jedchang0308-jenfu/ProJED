-- Forward-only local caller grant: identity/global events keep the original v1 CAS.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_platform_migrator') THEN
  GRANT USAGE ON SCHEMA projed_contract TO jenfu_platform_migrator;
  GRANT SELECT,UPDATE(mapping_revision,auth_epoch) ON projed_contract.v_local_test_accounts_v1 TO jenfu_platform_migrator;
  GRANT SELECT,UPDATE(revision) ON projed_contract.v_account_session_guards_v1 TO jenfu_platform_migrator;
  GRANT EXECUTE ON FUNCTION projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint)
   TO jenfu_platform_migrator;
 END IF;
END $$;
