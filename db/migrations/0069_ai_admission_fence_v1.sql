-- DEV-144 / Platform DEV-023 P2-1. AI admission and normal reads may
-- overlap. Central invalidation, connection revocation, user login and
-- authorization writes still take the original exclusive runtime mutex.
CREATE OR REPLACE FUNCTION projed_core.app_session_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE principal text;
BEGIN
 IF current_user<>'projed_runtime_disposable' THEN RETURN NEW; END IF;
 IF NEW.identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1') THEN
  principal:=NEW.identity->>'principalId';
 ELSIF NEW.identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2')
    AND NEW.identity->>'source'='central-test' THEN
  principal:=NEW.identity#>>'{identity,principalId}';
 ELSE RETURN NEW;
 END IF;
 IF NEW.identity->>'contractVersion'='jenfu.ai-app.v1' THEN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1',0));
 ELSE
  PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 END IF;
 PERFORM set_config('projed.login_principal_id',COALESCE(principal,''),true);
 IF NOT projed_core.login_principal_fence_valid_v1() THEN RAISE EXCEPTION 'Principal is fenced' USING ERRCODE='28000'; END IF;
 RETURN NEW;
END;
$$;

-- The insert only samples the principal fence cursor. All changes to
-- that cursor and central revocation still require the exclusive mutex.
CREATE OR REPLACE FUNCTION projed_core.initialize_login_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.principal_fence_cursor IS DISTINCT FROM OLD.principal_fence_cursor THEN
   RAISE EXCEPTION 'Login fence is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('projed:runtime-transaction:v1',0));
 SELECT cursor INTO STRICT NEW.principal_fence_cursor FROM projed_core.principal_session_fence_clock_v1 WHERE id=1;
 RETURN NEW;
END;
$$;
