-- App-local admission order, independent of Platform identity epoch/mapping.
CREATE TABLE projed_core.principal_session_fence_clock_v1 (
  id smallint PRIMARY KEY CHECK(id=1), cursor bigint NOT NULL CHECK(cursor>=0)
);
INSERT INTO projed_core.principal_session_fence_clock_v1 VALUES(1,0);
CREATE TABLE projed_core.principal_session_fences_v1 (
  principal_id text PRIMARY KEY, generation bigint NOT NULL CHECK(generation>0),
  fence_cursor bigint NOT NULL CHECK(fence_cursor>0)
);
CREATE TABLE projed_core.principal_session_fence_receipts_v1 (
  operation_id uuid PRIMARY KEY, principal_id text NOT NULL,
  expected_generation bigint NOT NULL CHECK(expected_generation>=0),
  generation bigint NOT NULL CHECK(generation=expected_generation+1),
  invalidated_accounts integer NOT NULL CHECK(invalidated_accounts>=0)
);
ALTER TABLE projed_core.principal_session_fence_clock_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.principal_session_fence_clock_v1 FORCE ROW LEVEL SECURITY;
ALTER TABLE projed_core.principal_session_fences_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.principal_session_fences_v1 FORCE ROW LEVEL SECURITY;
ALTER TABLE projed_core.principal_session_fence_receipts_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.principal_session_fence_receipts_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON projed_core.principal_session_fence_clock_v1,
 projed_core.principal_session_fences_v1,projed_core.principal_session_fence_receipts_v1 FROM PUBLIC;
CREATE POLICY principal_fence_clock_owner_v1 ON projed_core.principal_session_fence_clock_v1
 FOR ALL TO projed_owner_disposable USING(id=1) WITH CHECK(id=1);
CREATE POLICY principal_fence_clock_runtime_v1 ON projed_core.principal_session_fence_clock_v1
 FOR SELECT TO projed_runtime_disposable USING(id=1);
CREATE POLICY principal_fence_owner_v1 ON projed_core.principal_session_fences_v1
 FOR ALL TO projed_owner_disposable
 USING(principal_id=current_setting('projed.revocation_principal_id',true))
 WITH CHECK(principal_id=current_setting('projed.revocation_principal_id',true));
CREATE POLICY principal_fence_runtime_v1 ON projed_core.principal_session_fences_v1
 FOR SELECT TO projed_runtime_disposable
 USING(principal_id=current_setting('projed.login_principal_id',true));
CREATE POLICY principal_fence_receipt_owner_v1 ON projed_core.principal_session_fence_receipts_v1
 FOR ALL TO projed_owner_disposable
 USING(principal_id=current_setting('projed.revocation_principal_id',true))
 WITH CHECK(principal_id=current_setting('projed.revocation_principal_id',true));
GRANT SELECT ON projed_core.principal_session_fence_clock_v1,projed_core.principal_session_fences_v1
 TO projed_runtime_disposable;

CREATE VIEW projed_contract.v_principal_session_fence_clock_v1 WITH(security_barrier=true) AS
 SELECT id,cursor FROM projed_core.principal_session_fence_clock_v1;
CREATE VIEW projed_contract.v_principal_session_fences_v1 WITH(security_barrier=true) AS
 SELECT principal_id,generation,fence_cursor FROM projed_core.principal_session_fences_v1;
CREATE VIEW projed_contract.v_principal_session_fence_receipts_v1 WITH(security_barrier=true) AS
 SELECT operation_id,principal_id,expected_generation,generation,invalidated_accounts
 FROM projed_core.principal_session_fence_receipts_v1;

-- Existing immutable, verified Session identities are the account mapping source.
-- No token, private record or permission snapshot is exposed to the publisher.
CREATE POLICY principal_session_fence_accounts_owner_v1 ON projed_core.app_sessions
 FOR SELECT TO projed_owner_disposable USING(
  CASE WHEN identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN identity->>'principalId'
   WHEN identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND identity->>'source'='central-test'
    THEN identity#>>'{identity,principalId}' END=current_setting('projed.revocation_principal_id',true));
CREATE VIEW projed_contract.v_principal_session_accounts_v1 WITH(security_barrier=true) AS
 SELECT DISTINCT CASE WHEN identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN identity->>'principalId'
   WHEN identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND identity->>'source'='central-test'
    THEN identity#>>'{identity,principalId}' END AS principal_id,local_user_id
 FROM projed_core.app_sessions;
REVOKE ALL ON projed_contract.v_principal_session_fence_clock_v1,
 projed_contract.v_principal_session_fences_v1,projed_contract.v_principal_session_fence_receipts_v1,
 projed_contract.v_principal_session_accounts_v1 FROM PUBLIC;

ALTER TABLE projed_core.app_login_intents ADD COLUMN principal_fence_cursor bigint;
CREATE FUNCTION projed_core.initialize_login_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.principal_fence_cursor IS DISTINCT FROM OLD.principal_fence_cursor THEN
   RAISE EXCEPTION 'Login fence is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 SELECT cursor INTO STRICT NEW.principal_fence_cursor FROM projed_core.principal_session_fence_clock_v1 WHERE id=1;
 RETURN NEW;
END;
$$;
CREATE TRIGGER initialize_login_principal_fence_v1 BEFORE INSERT OR UPDATE ON projed_core.app_login_intents
 FOR EACH ROW EXECUTE FUNCTION projed_core.initialize_login_principal_fence_v1();

CREATE FUNCTION projed_core.login_principal_fence_valid_v1() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT COALESCE(nullif(current_setting('projed.login_principal_id',true),'') IS NOT NULL AND (
  SELECT intent.principal_fence_cursor IS NOT NULL AND intent.principal_fence_cursor>=COALESCE((
   SELECT fence.fence_cursor FROM projed_core.principal_session_fences_v1 fence
   WHERE fence.principal_id=current_setting('projed.login_principal_id',true)),0)
  FROM projed_core.app_login_intents intent
  WHERE intent.token_hash=current_setting('projed.login_token_hash',true)
   AND intent.status='processing' AND intent.expires_at_ms>extract(epoch FROM clock_timestamp())*1000),false);
$$;
REVOKE ALL ON FUNCTION projed_core.initialize_login_principal_fence_v1(),
 projed_core.login_principal_fence_valid_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION projed_core.initialize_login_principal_fence_v1(),
 projed_core.login_principal_fence_valid_v1() TO projed_runtime_disposable;

CREATE FUNCTION projed_contract.invalidate_principal_sessions_v1(
 p_principal_id text,p_operation_id uuid,p_expected_generation bigint
) RETURNS TABLE(invalidated_accounts integer,generation bigint,replayed boolean)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE prior record; current_generation bigint; clock_cursor bigint; account record; affected integer:=0;
BEGIN
 IF p_principal_id IS NULL OR p_principal_id<>btrim(p_principal_id)
  OR length(p_principal_id) NOT BETWEEN 1 AND 255 OR p_principal_id~'[[:cntrl:]]'
  OR p_operation_id IS NULL OR p_expected_generation IS NULL OR p_expected_generation<0
  OR p_expected_generation=9223372036854775807 THEN
  RAISE EXCEPTION 'Invalid Principal fence input' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 PERFORM set_config('projed.revocation_principal_id',p_principal_id,true);
 SELECT * INTO prior FROM projed_contract.v_principal_session_fence_receipts_v1 receipt
  WHERE receipt.operation_id=p_operation_id;
 IF FOUND THEN
  IF prior.principal_id<>p_principal_id OR prior.expected_generation<>p_expected_generation THEN
   RAISE EXCEPTION 'Principal fence replay mismatch' USING ERRCODE='40001';
  END IF;
  RETURN QUERY SELECT prior.invalidated_accounts,prior.generation,true;
  RETURN;
 END IF;
 SELECT fence.generation INTO current_generation FROM projed_contract.v_principal_session_fences_v1 fence
  WHERE fence.principal_id=p_principal_id FOR UPDATE;
 current_generation:=COALESCE(current_generation,0);
 IF current_generation<>p_expected_generation THEN
  RAISE EXCEPTION 'Principal fence generation conflict' USING ERRCODE='40001';
 END IF;
 SELECT cursor INTO STRICT clock_cursor FROM projed_contract.v_principal_session_fence_clock_v1 WHERE id=1 FOR UPDATE;
 IF clock_cursor=9223372036854775807 THEN RAISE EXCEPTION 'Principal fence cursor exhausted' USING ERRCODE='22003'; END IF;
 UPDATE projed_contract.v_principal_session_fence_clock_v1 SET cursor=clock_cursor+1 WHERE id=1 AND cursor=clock_cursor;
 IF NOT FOUND THEN RAISE EXCEPTION 'Principal fence clock conflict' USING ERRCODE='40001'; END IF;
 FOR account IN SELECT DISTINCT local_user_id FROM projed_contract.v_principal_session_accounts_v1
   WHERE principal_id=p_principal_id ORDER BY local_user_id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:account:'||account.local_user_id::text,0));
  PERFORM set_config('projed.revocation_local_user_id',account.local_user_id::text,true);
  UPDATE projed_contract.v_account_session_guards_v1 SET revision=revision+1 WHERE local_user_id=account.local_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Principal account guard unavailable' USING ERRCODE='55000'; END IF;
  affected:=affected+1;
 END LOOP;
 IF current_generation=0 THEN
  INSERT INTO projed_contract.v_principal_session_fences_v1 VALUES(p_principal_id,1,clock_cursor+1);
 ELSE
  UPDATE projed_contract.v_principal_session_fences_v1 SET generation=current_generation+1,fence_cursor=clock_cursor+1
   WHERE principal_id=p_principal_id AND generation=current_generation;
  IF NOT FOUND THEN RAISE EXCEPTION 'Principal fence generation conflict' USING ERRCODE='40001'; END IF;
 END IF;
 INSERT INTO projed_contract.v_principal_session_fence_receipts_v1
  VALUES(p_operation_id,p_principal_id,p_expected_generation,current_generation+1,affected);
 RETURN QUERY SELECT affected,current_generation+1,false;
END;
$$;

-- OrgMaster083's snapshot reconciliation deduplicates across transactions.
-- Within one publication transaction, repeated calls use the same exact operation.
CREATE FUNCTION projed_contract.invalidate_principal_sessions_v1(p_principal_id text) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE operation uuid; expected bigint; affected integer;
BEGIN
 IF p_principal_id IS NULL OR p_principal_id<>btrim(p_principal_id)
  OR length(p_principal_id) NOT BETWEEN 1 AND 255 OR p_principal_id~'[[:cntrl:]]' THEN
  RAISE EXCEPTION 'Invalid Principal fence input' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 PERFORM set_config('projed.revocation_principal_id',p_principal_id,true);
 operation:=md5('projed:principal-fence:v1:'||current_database()||':'||pg_current_xact_id()::text||':'||p_principal_id)::uuid;
 SELECT expected_generation INTO expected FROM projed_contract.v_principal_session_fence_receipts_v1 WHERE operation_id=operation;
 IF NOT FOUND THEN
  SELECT COALESCE((SELECT generation FROM projed_contract.v_principal_session_fences_v1 WHERE principal_id=p_principal_id),0) INTO expected;
 END IF;
 SELECT invalidated_accounts INTO affected FROM projed_contract.invalidate_principal_sessions_v1(p_principal_id,operation,expected);
 RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION projed_contract.invalidate_principal_sessions_v1(text),
 projed_contract.invalidate_principal_sessions_v1(text,uuid,bigint) FROM PUBLIC;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN
  GRANT USAGE ON SCHEMA projed_contract TO jenfu_orgmaster_migrator;
  GRANT SELECT,UPDATE(cursor) ON projed_contract.v_principal_session_fence_clock_v1 TO jenfu_orgmaster_migrator;
  GRANT SELECT,INSERT,UPDATE ON projed_contract.v_principal_session_fences_v1 TO jenfu_orgmaster_migrator;
  GRANT SELECT,INSERT ON projed_contract.v_principal_session_fence_receipts_v1 TO jenfu_orgmaster_migrator;
  GRANT SELECT ON projed_contract.v_principal_session_accounts_v1,projed_contract.v_account_session_guards_v1 TO jenfu_orgmaster_migrator;
  GRANT UPDATE(revision) ON projed_contract.v_account_session_guards_v1 TO jenfu_orgmaster_migrator;
  GRANT EXECUTE ON FUNCTION projed_contract.invalidate_principal_sessions_v1(text),projed_contract.invalidate_principal_sessions_v1(text,uuid,bigint) TO jenfu_orgmaster_migrator;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_platform_migrator') THEN
  GRANT USAGE ON SCHEMA projed_contract TO jenfu_platform_migrator;
  GRANT SELECT,UPDATE(cursor) ON projed_contract.v_principal_session_fence_clock_v1 TO jenfu_platform_migrator;
  GRANT SELECT,INSERT,UPDATE ON projed_contract.v_principal_session_fences_v1 TO jenfu_platform_migrator;
  GRANT SELECT,INSERT ON projed_contract.v_principal_session_fence_receipts_v1 TO jenfu_platform_migrator;
  GRANT SELECT ON projed_contract.v_principal_session_accounts_v1,projed_contract.v_account_session_guards_v1 TO jenfu_platform_migrator;
  GRANT UPDATE(revision) ON projed_contract.v_account_session_guards_v1 TO jenfu_platform_migrator;
  GRANT EXECUTE ON FUNCTION projed_contract.invalidate_principal_sessions_v1(text),projed_contract.invalidate_principal_sessions_v1(text,uuid,bigint) TO jenfu_platform_migrator;
 END IF;
END $$;
