CREATE FUNCTION projed_local.administration_changed_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.application_system_admin IS NOT DISTINCT FROM OLD.application_system_admin THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:account:'||OLD.local_user_id::text,0));
  PERFORM set_config('projed.revocation_local_user_id',OLD.local_user_id::text,true);
  UPDATE projed_contract.v_account_session_guards_v1 SET revision=revision+1
    WHERE local_user_id=OLD.local_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Local administrator account guard unavailable'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION projed_local.administration_changed_v1() FROM PUBLIC;
CREATE TRIGGER local_administration_changed_v1 BEFORE UPDATE OF application_system_admin ON projed_local.people
  FOR EACH ROW EXECUTE FUNCTION projed_local.administration_changed_v1();
