-- DEV-144 / JENFU DEV-023. Delegation metadata shares native App Sessions,
-- account guards, permission snapshots and the existing revocation mutex.
ALTER TABLE projed_core.app_sessions DROP CONSTRAINT app_sessions_check;
ALTER TABLE projed_core.app_sessions ADD CONSTRAINT app_sessions_check CHECK (
  jsonb_typeof(identity)='object' AND identity->>'audience'='projed'
  AND identity->>'googleSubject'=google_subject
  AND identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1')
);
CREATE TABLE projed_core.ai_connection_revocations (
  connection_id uuid NOT NULL, generation bigint NOT NULL CHECK(generation>=0),
  receipt_id uuid NOT NULL, PRIMARY KEY(connection_id,generation)
);
CREATE TABLE projed_core.ai_sessions (
  token_hash text PRIMARY KEY REFERENCES projed_core.app_sessions(token_hash),
  connection_id uuid NOT NULL, generation bigint NOT NULL CHECK(generation>=0),
  principal_id text NOT NULL, auth_epoch bigint NOT NULL CHECK(auth_epoch>=0),
  authorization_version text NOT NULL
);
CREATE INDEX ai_sessions_connection_v1 ON projed_core.ai_sessions(connection_id,generation);
CREATE TABLE projed_core.ai_operations (
  principal_id text NOT NULL, local_user_id uuid NOT NULL REFERENCES projed_core.profiles(id),
  operation_id uuid NOT NULL, operation text NOT NULL, intent_hash text NOT NULL,
  input jsonb NOT NULL, result jsonb NOT NULL,
  PRIMARY KEY(principal_id,operation_id)
);
ALTER TABLE projed_core.ai_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_connection_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_connection_revocations FORCE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_operations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON projed_core.ai_sessions,projed_core.ai_connection_revocations,projed_core.ai_operations FROM PUBLIC;
GRANT SELECT,INSERT ON projed_core.ai_sessions,projed_core.ai_connection_revocations,projed_core.ai_operations TO projed_runtime_disposable;
CREATE POLICY ai_session_scope_v1 ON projed_core.ai_sessions TO projed_runtime_disposable
 USING(token_hash=current_setting('projed.session_token_hash',true)
   OR connection_id::text=current_setting('projed.ai_connection_id',true))
 WITH CHECK(token_hash=current_setting('projed.session_token_hash',true));
CREATE POLICY ai_connection_scope_v1 ON projed_core.ai_connection_revocations TO projed_runtime_disposable
 USING(connection_id::text=current_setting('projed.ai_connection_id',true))
 WITH CHECK(connection_id::text=current_setting('projed.ai_connection_id',true));
CREATE POLICY ai_operation_scope_v1 ON projed_core.ai_operations TO projed_runtime_disposable
 USING(principal_id=current_setting('projed.actor_principal_id',true) AND local_user_id=projed_core.current_actor_user_id_v1())
 WITH CHECK(principal_id=current_setting('projed.actor_principal_id',true) AND local_user_id=projed_core.current_actor_user_id_v1()
   AND projed_core.actor_context_valid_v1());
-- Revoke only this connection, including sessions created in an earlier process.
CREATE POLICY ai_connection_session_read_v1 ON projed_core.app_sessions FOR SELECT TO projed_runtime_disposable
 USING(EXISTS(SELECT 1 FROM projed_core.ai_sessions ai WHERE ai.token_hash=app_sessions.token_hash
   AND ai.connection_id::text=current_setting('projed.ai_connection_id',true)));
CREATE POLICY ai_connection_session_revoke_v1 ON projed_core.app_sessions FOR UPDATE TO projed_runtime_disposable
 USING(EXISTS(SELECT 1 FROM projed_core.ai_sessions ai WHERE ai.token_hash=app_sessions.token_hash
   AND ai.connection_id::text=current_setting('projed.ai_connection_id',true)))
 WITH CHECK(revoked_at_ms IS NOT NULL);
-- Guard late AI admissions through the same central Principal fence.
CREATE OR REPLACE FUNCTION projed_core.app_session_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE principal text;
BEGIN
 IF current_user<>'projed_runtime_disposable' THEN RETURN NEW; END IF;
 IF NEW.identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1') THEN
  principal:=NEW.identity->>'principalId';
 ELSIF NEW.identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND NEW.identity->>'source'='central-test' THEN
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
  WHEN identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND identity->>'source'='central-test'
   THEN identity#>>'{identity,principalId}' END=current_setting('projed.revocation_principal_id',true));
CREATE OR REPLACE VIEW projed_contract.v_principal_session_accounts_v1 WITH(security_barrier=true) AS
 SELECT DISTINCT CASE WHEN identity->>'contractVersion' IN ('jenfu.sso-handoff.v4','jenfu.ai-app.v1') THEN identity->>'principalId'
  WHEN identity->>'contractVersion'='jenfu.local-host-handoff.v1' AND identity->>'source'='central-test'
   THEN identity#>>'{identity,principalId}' END AS principal_id,local_user_id FROM projed_core.app_sessions;
