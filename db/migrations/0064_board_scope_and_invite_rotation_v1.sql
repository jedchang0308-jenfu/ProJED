-- Narrow owner view. No SELECT grant, the deletion trigger can only request
-- subtraction of the board being removed, never supply replacement grants.
CREATE POLICY prune_board_v1 ON projed_core.app_sessions FOR UPDATE TO projed_owner_disposable
 USING (pg_trigger_depth()>0 AND revoked_at_ms IS NULL AND
   ((permission_snapshot->'boards') ? nullif(current_setting('projed.removing_board',true),'')
    OR (created_resource_permissions->'boards') ? nullif(current_setting('projed.removing_board',true),'')))
 WITH CHECK (pg_trigger_depth()>0 AND nullif(current_setting('projed.removing_board',true),'') IS NOT NULL
   AND NOT ((permission_snapshot->'boards') ? current_setting('projed.removing_board',true))
   AND NOT ((created_resource_permissions->'boards') ? current_setting('projed.removing_board',true)));
CREATE VIEW projed_core.prunable_sessions_v1 WITH (security_barrier=true) AS
 SELECT permission_snapshot FROM projed_core.app_sessions;
REVOKE ALL ON projed_core.prunable_sessions_v1 FROM PUBLIC;
GRANT UPDATE(permission_snapshot) ON projed_core.prunable_sessions_v1 TO projed_runtime_disposable;

CREATE OR REPLACE FUNCTION projed_core.app_session_revoke_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE removing text:=nullif(current_setting('projed.removing_board',true),'');
BEGIN
  IF pg_trigger_depth()>1 AND removing IS NOT NULL AND NEW.permission_snapshot IS NULL
    AND OLD.revoked_at_ms IS NULL AND OLD.permission_snapshot IS NOT NULL
    AND to_jsonb(NEW)-'permission_snapshot'=to_jsonb(OLD)-'permission_snapshot' THEN
    NEW.permission_snapshot:=OLD.permission_snapshot #- ARRAY['boards',removing];
    NEW.created_resource_permissions:=OLD.created_resource_permissions #- ARRAY['boards',removing];
    NEW.permission_snapshot:=jsonb_set(NEW.permission_snapshot,'{visibleWorkspaces}',
      projed_core.session_effective_permissions_v1(NEW.permission_snapshot,NEW.created_resource_permissions)->'visibleWorkspaces');
    RETURN NEW;
  END IF;
  IF OLD.revoked_at_ms IS NULL AND NEW.revoked_at_ms IS NOT NULL
    AND to_jsonb(OLD)-'revoked_at_ms'=to_jsonb(NEW)-'revoked_at_ms' THEN RETURN NEW; END IF;
  IF pg_trigger_depth()>1 AND OLD.revoked_at_ms IS NULL
    AND NEW.created_resource_permissions IS DISTINCT FROM OLD.created_resource_permissions
    AND to_jsonb(OLD)-'created_resource_permissions'=to_jsonb(NEW)-'created_resource_permissions'
    AND OLD.token_hash=current_setting('projed.session_token_hash',true)
    AND OLD.context_id::text=current_setting('projed.actor_context_id',true) THEN RETURN NEW; END IF;
  IF OLD.session_version=2 AND OLD.revoked_at_ms IS NULL
    AND OLD.expires_at_ms>extract(epoch FROM clock_timestamp())*1000
    AND ((NEW.session_version=2 AND NEW.expires_at_ms>=OLD.expires_at_ms
      AND NEW.expires_at_ms<=extract(epoch FROM clock_timestamp())*1000+7776000000+1000
      AND to_jsonb(OLD)-'expires_at_ms'=to_jsonb(NEW)-'expires_at_ms') OR
      (NEW.session_version=4 AND to_jsonb(OLD)-ARRAY['session_version','expires_at_ms']
        =to_jsonb(NEW)-ARRAY['session_version','expires_at_ms']))
    AND OLD.token_hash=current_setting('projed.renew_session',true)
    AND OLD.token_hash=current_setting('projed.session_token_hash',true)
    AND OLD.context_id::text=current_setting('projed.actor_context_id',true)
    AND OLD.account_guard_revision=current_setting('projed.actor_guard_revision',true)::bigint
    AND projed_core.actor_context_valid_v1() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Session update is invalid' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION projed_core.prune_deleted_board_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF current_user='projed_runtime_disposable' THEN
    PERFORM set_config('projed.removing_board',OLD.id::text,true);
    UPDATE projed_core.prunable_sessions_v1 SET permission_snapshot=NULL;
    PERFORM set_config('projed.removing_board','',true);
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION projed_core.prune_deleted_board_v1() FROM PUBLIC;
CREATE TRIGGER prune_deleted_board_v1 BEFORE DELETE ON projed_core.projects
 FOR EACH ROW EXECUTE FUNCTION projed_core.prune_deleted_board_v1();

ALTER TABLE projed_core.board_invites ADD COLUMN link_version integer NOT NULL DEFAULT 0;
CREATE FUNCTION projed_core.guard_invite_rotation_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.status='pending' AND OLD.expires_at>clock_timestamp()
    AND projed_core.board_mutation_context_valid_v1(OLD.tenant_id,OLD.project_id)
    AND OLD.token_hash<>NEW.token_hash AND NEW.link_version=OLD.link_version+1
    AND to_jsonb(OLD)-ARRAY['token_hash','link_version','updated_at']
      =to_jsonb(NEW)-ARRAY['token_hash','link_version','updated_at'] THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Invalid invitation replacement' USING ERRCODE='23514';
END;
$$;
REVOKE ALL ON FUNCTION projed_core.guard_invite_rotation_v1() FROM PUBLIC;
CREATE TRIGGER guard_invite_rotation_v1 BEFORE UPDATE OF token_hash,link_version ON projed_core.board_invites
 FOR EACH ROW EXECUTE FUNCTION projed_core.guard_invite_rotation_v1();
GRANT UPDATE(token_hash,link_version) ON projed_core.board_invites TO projed_runtime_disposable;
