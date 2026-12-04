-- Enforce the same fence at INSERT, including a still-running older consumer.
-- Controlled owner/import fixtures do not become a runtime login path.
CREATE FUNCTION projed_core.app_session_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE principal text;
BEGIN
 IF current_user<>'projed_runtime_disposable' THEN RETURN NEW; END IF;
 IF NEW.identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN
  principal:=NEW.identity->>'principalId';
 ELSIF NEW.identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND NEW.identity->>'source'='central-test' THEN
  principal:=NEW.identity#>>'{identity,principalId}';
 ELSE
  RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 PERFORM set_config('projed.login_principal_id',COALESCE(principal,''),true);
 IF NOT projed_core.login_principal_fence_valid_v1() THEN
  RAISE EXCEPTION 'Principal was fenced after login started' USING ERRCODE='28000';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION projed_core.app_session_principal_fence_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION projed_core.app_session_principal_fence_v1() TO projed_runtime_disposable;
CREATE TRIGGER app_session_principal_fence_v1 BEFORE INSERT ON projed_core.app_sessions
 FOR EACH ROW EXECUTE FUNCTION projed_core.app_session_principal_fence_v1();
