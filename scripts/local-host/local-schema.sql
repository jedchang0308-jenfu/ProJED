-- Installed only in a newly created, app-owned loopback development database.
-- Preserve v4's Google proof and UUID foreign key for all Google sessions.
CREATE SCHEMA projed_local;
REVOKE ALL ON SCHEMA projed_local FROM PUBLIC;
GRANT USAGE ON SCHEMA projed_local TO projed_runtime_disposable;
CREATE TABLE projed_local.people (
  subject text PRIMARY KEY,
  local_user_id uuid NOT NULL UNIQUE REFERENCES projed_core.profiles(id),
  label text NOT NULL,
  source text NOT NULL CHECK (source IN ('standalone','central-test')),
  identity_subject text UNIQUE,
  principal_id text UNIQUE,
  mapping_revision text,
  auth_epoch bigint,
  application_system_admin boolean NOT NULL DEFAULT false,
  UNIQUE(subject, local_user_id)
);
GRANT SELECT ON projed_local.people TO projed_runtime_disposable;
ALTER TABLE projed_core.app_sessions
  ALTER COLUMN google_subject DROP NOT NULL,
  ADD COLUMN test_subject text,
  ADD FOREIGN KEY (test_subject,local_user_id) REFERENCES projed_local.people(subject,local_user_id),
  DROP CONSTRAINT app_sessions_check,
  ADD CONSTRAINT local_host_session_source CHECK (COALESCE(
  (google_subject IS NOT NULL AND test_subject IS NULL AND identity->>'audience'='projed' AND
   ((identity->>'contractVersion'='jenfu.sso-handoff.v4' AND identity->>'googleSubject'=google_subject
      AND session_version IN (1,2) AND local_session_policy='source-bound' AND local_session_mode IS NULL)
    OR (identity->>'contractVersion'='jenfu.sso-handoff.v4' AND identity->>'googleSubject'=google_subject
      AND session_version=3 AND local_session_policy='local-unbounded' AND local_session_mode='joint')))
  OR (google_subject IS NULL AND test_subject IS NOT NULL AND
    identity->>'contractVersion' IN ('projed.standalone.v1','jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2') AND identity->>'audience'='projed' AND
    identity->>'principalId'=test_subject AND
    ((session_version=1 AND local_session_policy='source-bound' AND local_session_mode IS NULL
      AND identity->>'contractVersion'<>'jenfu.local-host-handoff.v2')
      OR (session_version=3 AND local_session_policy='local-unbounded' AND local_session_mode IN ('solo','joint')
        AND identity#>>'{sessionPolicy,policyVersion}'='jenfu.local-session-policy.v1'
        AND identity#>>'{sessionPolicy,persistence}'='local-unbounded'
        AND ((identity->>'contractVersion'='jenfu.local-host-handoff.v2' AND local_session_mode='joint'
          AND identity->'sourceSessionExpiresAtMs'='null'::jsonb)
          OR (identity->>'contractVersion'='projed.standalone.v1' AND local_session_mode='solo'))))), false));

GRANT INSERT(test_subject) ON projed_core.app_sessions TO projed_runtime_disposable;
CREATE POLICY local_host_session_insert ON projed_core.app_sessions FOR INSERT
  TO projed_runtime_disposable WITH CHECK (
    test_subject IS NOT NULL AND (test_subject=current_setting('projed.actor_principal_id',true)
      OR (identity->>'contractVersion'='jenfu.ai-app.v1' AND EXISTS(SELECT 1 FROM projed_local.people person
        WHERE person.subject=test_subject AND person.local_user_id=app_sessions.local_user_id
          AND person.principal_id=identity->>'principalId' AND person.source='central-test')))
    AND public_origin=current_setting('projed.actor_public_origin',true)
    AND token_hash=current_setting('projed.session_token_hash',true)
    AND local_user_id=projed_core.current_actor_user_id_v1()
    AND account_guard_revision=current_setting('projed.actor_guard_revision',true)::bigint
    AND projed_core.actor_context_valid_v1());

CREATE TABLE projed_local.task_edits (
  task_id uuid NOT NULL, context_id uuid NOT NULL, local_user_id uuid NOT NULL,
  principal_id text NOT NULL, source text NOT NULL, title text NOT NULL,
  operation text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
GRANT INSERT ON projed_local.task_edits TO projed_runtime_disposable;
CREATE FUNCTION projed_local.record_task_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE change_row projed_core.wbs_items;
BEGIN
  change_row := CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
  INSERT INTO projed_local.task_edits(task_id,context_id,local_user_id,principal_id,source,title,operation)
  SELECT change_row.id, context_id, local_user_id, identity->>'principalId',
    COALESCE(identity->>'source','google'), change_row.title, TG_OP
  FROM projed_core.app_sessions WHERE token_hash=current_setting('projed.session_token_hash',true)
    AND context_id::text=current_setting('projed.actor_context_id',true);
  IF NOT FOUND THEN RAISE EXCEPTION 'Task edit requires an identified session'; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION projed_local.record_task_edit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION projed_local.record_task_edit() TO projed_runtime_disposable;
CREATE TRIGGER local_host_task_edit AFTER INSERT OR UPDATE OR DELETE ON projed_core.wbs_items
  FOR EACH ROW EXECUTE FUNCTION projed_local.record_task_edit();
