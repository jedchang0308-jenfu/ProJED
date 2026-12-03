-- Forward ACL for the existing owner-RLS predicate, not a core/private grant.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN
  GRANT EXECUTE ON FUNCTION projed_core.session_permission_loss_v1(uuid,jsonb,jsonb),projed_core.session_effective_permissions_v1(jsonb,jsonb) TO jenfu_orgmaster_migrator;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_platform_migrator') THEN
  GRANT EXECUTE ON FUNCTION projed_core.session_permission_loss_v1(uuid,jsonb,jsonb),projed_core.session_effective_permissions_v1(jsonb,jsonb) TO jenfu_platform_migrator;
 END IF;
END $$;

-- Qualify the generation CAS target against the RETURNS TABLE output name.
CREATE OR REPLACE FUNCTION projed_contract.invalidate_principal_sessions_v1(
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
  UPDATE projed_contract.v_principal_session_fences_v1 target SET generation=current_generation+1,fence_cursor=clock_cursor+1
   WHERE target.principal_id=p_principal_id AND target.generation=current_generation;
  IF NOT FOUND THEN RAISE EXCEPTION 'Principal fence generation conflict' USING ERRCODE='40001'; END IF;
 END IF;
 INSERT INTO projed_contract.v_principal_session_fence_receipts_v1
  VALUES(p_operation_id,p_principal_id,p_expected_generation,current_generation+1,affected);
 RETURN QUERY SELECT affected,current_generation+1,false;
END;
$$;

