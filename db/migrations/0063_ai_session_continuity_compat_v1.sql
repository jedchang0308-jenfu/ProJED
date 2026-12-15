-- DEV-144/main convergence; forward-only, no user/business rewrite.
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
 PERFORM pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0));
 PERFORM set_config('projed.login_principal_id',COALESCE(principal,''),true);
 IF NOT projed_core.login_principal_fence_valid_v1() THEN RAISE EXCEPTION 'Principal is fenced' USING ERRCODE='28000'; END IF;
 RETURN NEW;
END;
$$;
ALTER POLICY principal_session_fence_accounts_owner_v1 ON projed_core.app_sessions USING(
 CASE WHEN identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1') THEN identity->>'principalId'
  WHEN identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2') AND identity->>'source'='central-test'
   THEN identity#>>'{identity,principalId}' END=current_setting('projed.revocation_principal_id',true));
CREATE OR REPLACE VIEW projed_contract.v_principal_session_accounts_v1 WITH(security_barrier=true) AS
 SELECT DISTINCT CASE WHEN identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1') THEN identity->>'principalId'
  WHEN identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2') AND identity->>'source'='central-test'
   THEN identity#>>'{identity,principalId}' END AS principal_id,local_user_id FROM projed_core.app_sessions;

-- Workload-only connection revocation has no represented user context.
-- PostgreSQL may evaluate a permissive policy's cast before an OR alternative;
-- an empty, transaction-reset GUC must deny renewal rather than abort revoke.
ALTER POLICY remembered_session_renew_v1 ON projed_core.app_sessions
 USING (session_version=2 AND token_hash=current_setting('projed.session_token_hash',true)
    AND token_hash=current_setting('projed.renew_session',true) AND revoked_at_ms IS NULL
    AND context_id::text=current_setting('projed.actor_context_id',true)
    AND local_user_id=projed_core.current_actor_user_id_v1()
    AND entry=current_setting('projed.actor_entry',true)
    AND identity->>'principalId'=current_setting('projed.actor_principal_id',true)
    AND account_guard_revision=nullif(current_setting('projed.actor_guard_revision',true),'')::bigint
    AND projed_core.actor_context_valid_v1());
