ALTER TABLE projed_core.app_sessions DROP CONSTRAINT local_host_session_source;
ALTER TABLE projed_core.app_sessions ADD CONSTRAINT local_host_session_source CHECK (COALESCE(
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
          OR (identity->>'contractVersion'='projed.standalone.v1' AND local_session_mode='solo')))))
  OR (identity->>'contractVersion'='jenfu.ai-app.v1' AND identity->>'audience'='projed'
    AND session_version=1 AND local_session_policy='source-bound' AND local_session_mode IS NULL
    AND ((google_subject IS NOT NULL AND test_subject IS NULL AND identity->>'googleSubject'=google_subject)
      OR (google_subject IS NULL AND test_subject IS NOT NULL))), false));
