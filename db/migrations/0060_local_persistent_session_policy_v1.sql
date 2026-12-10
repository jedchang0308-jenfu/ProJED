-- Local session continuity is an explicit owner-side policy. The expiry field
-- remains the original authentication/source horizon for compatibility; it is
-- not the lifetime of rows admitted under local-unbounded.
ALTER TABLE projed_core.app_sessions
  ADD COLUMN local_session_policy text NOT NULL DEFAULT 'source-bound'
    CHECK (local_session_policy IN ('source-bound','local-unbounded')),
  ADD COLUMN local_session_mode text,
  ADD CONSTRAINT app_sessions_local_policy_mode_v1 CHECK (
    (local_session_policy='source-bound' AND local_session_mode IS NULL)
    OR (local_session_policy='local-unbounded' AND local_session_mode IN ('solo','joint'))
  );

ALTER TABLE projed_core.app_sessions DROP CONSTRAINT app_sessions_session_version_check;
ALTER TABLE projed_core.app_sessions ADD CONSTRAINT app_sessions_session_version_check
  CHECK (session_version IN (1,2,3));
ALTER TABLE projed_core.app_sessions DROP CONSTRAINT app_sessions_source_horizon_v1;
ALTER TABLE projed_core.app_sessions ADD CONSTRAINT app_sessions_source_horizon_v1 CHECK (
  session_version IN (2,3) OR COALESCE(jsonb_typeof(identity->'sourceSessionExpiresAtMs')='number'
    AND expires_at_ms<=(identity->>'sourceSessionExpiresAtMs')::bigint,false));
ALTER TABLE projed_core.app_sessions ADD CONSTRAINT app_sessions_local_policy_source_v1 CHECK (
  (session_version=3 AND local_session_policy='local-unbounded' AND local_session_mode IN ('solo','joint'))
  OR (session_version<>3 AND local_session_policy='source-bound' AND local_session_mode IS NULL)
);

GRANT INSERT(local_session_policy,local_session_mode)
  ON projed_core.app_sessions TO projed_runtime_disposable;

-- The owner runtime sets these transaction-local values only after its normal
-- launcher, loopback origin and disposable data binding have been validated.
-- This policy is not accepted by managed profiles or non-loopback origins.
CREATE POLICY local_persistent_session_insert_v1 ON projed_core.app_sessions AS RESTRICTIVE
  FOR INSERT TO projed_runtime_disposable WITH CHECK (
    (local_session_policy='source-bound' AND local_session_mode IS NULL)
    OR (
      local_session_policy='local-unbounded'
      AND local_session_mode IN ('solo','joint')
      AND current_setting('projed.local_session_policy',true)='jenfu.local-session-policy.v1'
      AND current_setting('projed.local_session_mode',true)=local_session_mode
      AND current_database() ~ '^(dev139_s3_[a-f0-9]{32}|jenfu_local_shared_daily)$'
      AND public_origin ~ '^http://(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$'
    )
  );

DROP POLICY principal_session_fence_accounts_owner_v1 ON projed_core.app_sessions;
CREATE POLICY principal_session_fence_accounts_owner_v1 ON projed_core.app_sessions
  FOR SELECT TO projed_owner_disposable USING (
    CASE WHEN identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN identity->>'principalId'
      WHEN identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2')
        AND identity->>'source'='central-test' THEN identity#>>'{identity,principalId}' END
      =current_setting('projed.revocation_principal_id',true)
  );
CREATE OR REPLACE VIEW projed_contract.v_principal_session_accounts_v1 WITH(security_barrier=true) AS
  SELECT DISTINCT CASE WHEN identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN identity->>'principalId'
    WHEN identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2')
      AND identity->>'source'='central-test' THEN identity#>>'{identity,principalId}' END AS principal_id,local_user_id
  FROM projed_core.app_sessions;

DROP POLICY remembered_session_insert_v1 ON projed_core.app_sessions;
CREATE POLICY remembered_session_insert_v1 ON projed_core.app_sessions AS RESTRICTIVE
  FOR INSERT TO projed_runtime_disposable WITH CHECK (
    session_version=1 OR (
      session_version=2 AND expires_at_ms<=extract(epoch FROM clock_timestamp())*1000+7776000000+1000
      AND EXISTS(SELECT 1 FROM projed_core.app_login_intents intent
        WHERE intent.token_hash=current_setting('projed.login_token_hash',true)
          AND intent.status='processing' AND intent.remember_device
          AND intent.entry=app_sessions.entry AND intent.public_origin=app_sessions.public_origin
          AND intent.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
    ) OR (
      session_version=3 AND local_session_policy='local-unbounded'
      AND current_setting('projed.local_session_policy',true)='jenfu.local-session-policy.v1'
      AND current_setting('projed.local_session_mode',true)=local_session_mode
    )
  );

CREATE OR REPLACE FUNCTION projed_core.app_session_principal_fence_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE principal text;
BEGIN
 IF current_user<>'projed_runtime_disposable' THEN RETURN NEW; END IF;
 IF NEW.identity->>'contractVersion'='jenfu.sso-handoff.v4' THEN
  principal:=NEW.identity->>'principalId';
 ELSIF NEW.identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2')
    AND NEW.identity->>'source'='central-test' THEN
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

-- Preserve worker deadlines and revocation while recognizing local Session continuity.
CREATE OR REPLACE FUNCTION projed_core.meeting_run_cancel_guard_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, projed_core AS $$
BEGIN
  IF current_user='projed_runtime_disposable'
    AND current_setting('projed.meeting_asr_phase',true)='authorize' THEN
    IF NEW.id::text IS DISTINCT FROM current_setting('projed.meeting_asr_run_id',true)
      OR NEW.authorization_context_id::text IS DISTINCT FROM current_setting('projed.actor_context_id',true)
      OR NEW.authorization_context_id IS NULL
      OR (OLD.authorization_context_id IS NOT NULL AND NEW.authorization_context_id IS DISTINCT FROM OLD.authorization_context_id)
      OR (to_jsonb(NEW)-'authorization_context_id') IS DISTINCT FROM (to_jsonb(OLD)-'authorization_context_id')
      OR OLD.state NOT IN ('queued','awaiting_budget') OR OLD.deadline_at IS NULL OR OLD.deadline_at<=clock_timestamp()
      OR NOT projed_core.meeting_capture_mutable_v1(NEW.capture_id)
      OR NOT EXISTS (SELECT 1 FROM projed_core.meeting_capture_sessions capture
        WHERE capture.id=NEW.capture_id AND capture.source_version=NEW.source_version
          AND capture.source_frozen_at IS NOT NULL AND capture.source_completeness='complete'
          AND capture.state IN ('queued','awaiting_budget')
          AND capture.audio_expires_at>clock_timestamp())
      OR NOT EXISTS (SELECT 1 FROM projed_core.app_sessions session
        WHERE session.context_id=NEW.authorization_context_id AND session.entry='main'
          AND session.local_user_id=projed_core.current_actor_user_id_v1()
          AND session.identity->>'principalId'=current_setting('projed.actor_principal_id',true)
          AND session.account_guard_revision::text=current_setting('projed.actor_guard_revision',true)
          AND session.revoked_at_ms IS NULL
          AND (session.local_session_policy='local-unbounded' OR session.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
          AND (session.session_version IN (2,3) OR (session.identity->>'sourceSessionExpiresAtMs')::numeric>extract(epoch FROM clock_timestamp())*1000))
    THEN RAISE EXCEPTION 'MEETING_ASR_AUTHORIZATION_INVALID' USING ERRCODE='42501'; END IF;
    RETURN NEW;
  END IF;
  IF current_user='projed_runtime_disposable' AND (
    current_setting('projed.meeting_ledger_phase',true) IS DISTINCT FROM 'cancel'
    OR NEW.state<>'cancelled' OR NEW.lease_token IS NOT NULL OR NEW.lease_expires_at IS NOT NULL
    OR NEW.error_code IS DISTINCT FROM CASE WHEN OLD.state IN ('running','failed_retryable')
      THEN 'CANCELLED_IN_FLIGHT' ELSE 'CANCELLED_BEFORE_DISPATCH' END
    OR OLD.state NOT IN ('queued','awaiting_budget','failed_retryable','running')
    OR NEW.authorization_context_id IS DISTINCT FROM OLD.authorization_context_id
  ) THEN RAISE EXCEPTION 'MEETING_RUN_CANCELLATION_INVALID' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.meeting_asr_run_live_v1(target_run_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,projed_core AS $$
  SELECT EXISTS(SELECT 1 FROM projed_core.meeting_analysis_runs run
    JOIN projed_core.meeting_capture_sessions capture ON capture.id=run.capture_id
    JOIN projed_core.app_sessions session ON session.context_id=run.authorization_context_id
    WHERE run.id=target_run_id AND projed_core.meeting_asr_work_scope_v1(run.id,run.capture_id)
      AND run.resume_stage='transcribe' AND run.provider_mode='cloud-speech-v1' AND run.config_version='dev139.cloud-speech.v1'
      AND run.source_version=capture.source_version AND run.deadline_at>clock_timestamp()
      AND capture.state IN('queued','running') AND capture.source_completeness='complete'
      AND capture.source_frozen_at IS NOT NULL AND capture.audio_expires_at>clock_timestamp()
      AND session.context_id::text=current_setting('projed.actor_context_id',true)
      AND session.local_user_id=projed_core.current_actor_user_id_v1() AND session.entry='main'
      AND session.identity->>'principalId'=current_setting('projed.actor_principal_id',true)
      AND session.account_guard_revision::text=current_setting('projed.actor_guard_revision',true)
      AND session.revoked_at_ms IS NULL AND (session.local_session_policy='local-unbounded' OR session.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
      AND (session.session_version IN (2,3) OR (session.identity->>'sourceSessionExpiresAtMs')::numeric>extract(epoch FROM clock_timestamp())*1000));
$$;

CREATE OR REPLACE FUNCTION projed_core.meeting_discussion_live_v1(target_run_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,projed_core AS $$
  SELECT EXISTS(SELECT 1 FROM projed_core.meeting_analysis_runs run
    JOIN projed_core.meeting_capture_sessions capture ON capture.id=run.capture_id
    JOIN projed_core.app_sessions session ON session.context_id=run.authorization_context_id
    WHERE run.id=target_run_id AND projed_core.meeting_discussion_scope_v1(run.id,run.capture_id)
      AND run.resume_stage='retrieve' AND run.stage_cursor#>'{asr,done}'='true'::jsonb
      AND run.provider_mode='cloud-speech-v1' AND run.config_version='dev139.cloud-speech.v1'
      AND run.state IN('queued','running') AND run.transcript_revision_id IS NOT NULL
      AND run.source_version=capture.source_version AND run.deadline_at>clock_timestamp()
      AND capture.state IN('queued','running') AND capture.source_completeness='complete'
      AND capture.source_frozen_at IS NOT NULL AND capture.audio_expires_at>clock_timestamp()
      AND capture.active_transcript_revision_id IS DISTINCT FROM run.transcript_revision_id
      AND session.context_id::text=current_setting('projed.actor_context_id',true)
      AND session.local_user_id=projed_core.current_actor_user_id_v1() AND session.entry='main'
      AND session.identity->>'principalId'=current_setting('projed.actor_principal_id',true)
      AND session.account_guard_revision::text=current_setting('projed.actor_guard_revision',true)
      AND session.revoked_at_ms IS NULL AND (session.local_session_policy='local-unbounded' OR session.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
      AND (session.session_version IN (2,3) OR (session.identity->>'sourceSessionExpiresAtMs')::numeric>extract(epoch FROM clock_timestamp())*1000));
$$;

CREATE OR REPLACE FUNCTION projed_core.meeting_llm_private_scope_v1(target_run uuid,target_capture uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,projed_core AS $$
  SELECT current_setting('projed.actor_entry',true)='main'
    AND projed_core.meeting_capture_mutable_v1(target_capture)
    AND EXISTS(SELECT 1 FROM projed_core.meeting_analysis_runs run
      JOIN projed_core.app_sessions session ON session.context_id=run.authorization_context_id
      WHERE run.id=target_run AND run.capture_id=target_capture
        AND session.context_id::text=current_setting('projed.actor_context_id',true)
        AND session.local_user_id=projed_core.current_actor_user_id_v1() AND session.entry='main'
        AND session.identity->>'principalId'=current_setting('projed.actor_principal_id',true)
        AND session.account_guard_revision::text=current_setting('projed.actor_guard_revision',true)
        AND session.revoked_at_ms IS NULL AND (session.local_session_policy='local-unbounded' OR session.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
        AND(session.session_version IN (2,3) OR (session.identity->>'sourceSessionExpiresAtMs')::numeric>extract(epoch FROM clock_timestamp())*1000));
$$;

DROP POLICY meeting_asr_bound_session_read_v1 ON projed_core.app_sessions;
CREATE POLICY meeting_asr_bound_session_read_v1 ON projed_core.app_sessions
  FOR SELECT TO projed_runtime_disposable USING (
    entry='main' AND revoked_at_ms IS NULL
    AND (local_session_policy='local-unbounded' OR expires_at_ms>extract(epoch FROM clock_timestamp())*1000)
    AND (session_version IN (2,3) OR (identity->>'sourceSessionExpiresAtMs')::numeric>extract(epoch FROM clock_timestamp())*1000)
    AND EXISTS (SELECT 1 FROM projed_core.meeting_analysis_runs run
      WHERE run.id::text=current_setting('projed.meeting_asr_run_id',true)
        AND run.authorization_context_id=app_sessions.context_id
        AND run.state IN ('queued','running','awaiting_budget','failed_retryable')
        AND run.deadline_at>clock_timestamp())
  );
