-- Local fixture recorder only. FK cascades run with the owning core table role,
-- which intentionally has no access to the private fixture schema. Keep that
-- boundary; only this fixed trigger may append its identified session evidence.
CREATE OR REPLACE FUNCTION projed_local.record_task_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE change_row projed_core.wbs_items;
BEGIN
  change_row := CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
  INSERT INTO projed_local.task_edits(task_id,context_id,local_user_id,principal_id,source,title,operation)
  SELECT change_row.id, context_id, local_user_id, identity->>'principalId',
    COALESCE(identity->>'source','google'), change_row.title, TG_OP
  FROM projed_core.app_sessions WHERE token_hash=current_setting('projed.session_token_hash',true)
    AND context_id::text=current_setting('projed.actor_context_id',true)
    AND local_user_id=projed_core.current_actor_user_id_v1()
    AND revoked_at_ms IS NULL AND expires_at_ms>floor(extract(epoch FROM clock_timestamp())*1000)
    AND projed_core.actor_context_valid_v1();
  IF NOT FOUND THEN RAISE EXCEPTION 'Task edit requires an identified session'; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION projed_local.record_task_edit() FROM PUBLIC;
