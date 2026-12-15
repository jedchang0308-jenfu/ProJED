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
