-- Administrative assignment controls account administration only. Keep the
-- existing signature for deployed policies, with no data-plane privilege.
CREATE OR REPLACE FUNCTION projed_core.actor_is_application_admin_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT false;
$$;

DROP POLICY application_admin_profile_read_v1 ON projed_core.profiles;
DROP POLICY application_admin_tenants_read_v1 ON projed_core.tenants;
DROP POLICY application_admin_projects_read_v1 ON projed_core.projects;
DROP POLICY application_admin_tenant_members_read_v1 ON projed_core.tenant_members;
DROP POLICY application_admin_project_members_read_v1 ON projed_core.project_members;
DROP POLICY application_admin_board_role_permissions_read_v1 ON projed_core.board_role_permissions;
DROP POLICY application_admin_task_tags_read_v1 ON projed_core.task_tags;
DROP POLICY application_admin_resource_revisions_read_v1 ON projed_core.resource_revisions;

CREATE OR REPLACE FUNCTION projed_core.actor_has_board_capability_v1(
  target_tenant_id uuid,
  target_project_id uuid,
  required_capability text
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
BEGIN
  IF snapshot IS NOT NULL THEN
    RETURN projed_core.actor_context_valid_v1() AND COALESCE(
      snapshot->'boards'->target_project_id::text->>'role' IS NOT NULL
      AND snapshot->'boards'->target_project_id::text->>'inheritedRole' IS NULL
      AND (required_capability <> 'manage_board_members' OR snapshot->'boards'->target_project_id::text->>'role'='owner')
      AND (snapshot->'boards'->target_project_id::text->>'workspaceId') = target_tenant_id::text AND (snapshot->'boards'->target_project_id::text->'capabilities') ? required_capability,false);
  END IF;
  -- Login computes this decision once. Disposable actors use the same source rules.
  RETURN projed_core.actor_context_valid_v1()
    AND EXISTS (
      SELECT 1
        FROM projed_core.actor_scope_access access
       WHERE access.local_user_id = projed_core.current_actor_user_id_v1()
         AND access.tenant_id = target_tenant_id
         AND access.active
         AND (access.project_id IS NULL OR access.project_id = target_project_id)
         AND (
           EXISTS (
             SELECT 1
               FROM projed_core.project_members member
               JOIN projed_core.tenant_members tenant_member
                 ON tenant_member.tenant_id = member.tenant_id
                AND tenant_member.user_id = member.user_id
               JOIN projed_core.board_role_permissions permission
                 ON permission.tenant_id = member.tenant_id
                AND permission.project_id = member.project_id
                AND permission.role = member.role
              WHERE member.tenant_id = target_tenant_id
                AND member.project_id = target_project_id
                AND member.user_id = projed_core.current_actor_user_id_v1()
                AND tenant_member.status = 'active'
                AND (required_capability <> 'manage_board_members' OR member.role='owner')
                AND required_capability = ANY(permission.capabilities)
           )
         )
    );
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.actor_can_configure_role_permissions_v1(
  target_tenant_id uuid,
  target_project_id uuid
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
BEGIN
  IF NOT projed_core.actor_has_board_capability_v1(target_tenant_id,target_project_id,'manage_board_members')
    THEN RETURN false; END IF;
  IF snapshot IS NOT NULL THEN
    RETURN COALESCE((snapshot->'boards'->target_project_id::text->'capabilities') ? 'configure_permissions',false);
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.session_created_resource_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
  resource_path text[];
  grant_value jsonb;
  tenant_key text;
  effective jsonb;
BEGIN
  IF snapshot IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='projects' THEN
    IF NEW.created_by=projed_core.current_actor_user_id_v1() THEN
      PERFORM set_config('projed.new_session_board',NEW.tenant_id::text || '/' || NEW.id::text,true);
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME='tenants' THEN
    IF NEW.owner_id IS DISTINCT FROM projed_core.current_actor_user_id_v1() THEN RETURN NEW; END IF;
    tenant_key:=NEW.id::text;
    resource_path:=ARRAY['workspaces',tenant_key];
    grant_value:=jsonb_build_object('role','owner','capabilities',ARRAY['read_workspace','manage_workspace_settings',
      'manage_workspace_members','create_board','delete_workspace','read_activity','read_audit','write_audit','write_tags']);
  ELSE
    tenant_key:=NEW.tenant_id::text;
    IF current_setting('projed.new_session_board',true) IS DISTINCT FROM tenant_key || '/' || NEW.project_id::text
      OR NEW.role IS DISTINCT FROM 'owner' THEN RETURN NEW; END IF;
    resource_path:=ARRAY['boards',NEW.project_id::text];
    grant_value:=jsonb_build_object('workspaceId',tenant_key,'role','owner',
      'inheritedRole',NULL,'capabilities',NEW.capabilities || ARRAY['configure_permissions']);
  END IF;
  UPDATE projed_core.app_sessions SET created_resource_permissions=
    jsonb_set(jsonb_set(created_resource_permissions,resource_path,grant_value),'{visibleWorkspaces}',
      CASE WHEN created_resource_permissions->'visibleWorkspaces' ? tenant_key THEN created_resource_permissions->'visibleWorkspaces'
           ELSE (created_resource_permissions->'visibleWorkspaces') || to_jsonb(tenant_key) END)
    WHERE token_hash=current_setting('projed.session_token_hash',true)
      AND context_id::text=current_setting('projed.actor_context_id',true) AND revoked_at_ms IS NULL
    RETURNING projed_core.session_effective_permissions_v1(permission_snapshot,created_resource_permissions) INTO STRICT effective;
  PERFORM set_config('projed.session_permissions',effective::text,true);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.session_effective_permissions_v1(base jsonb, created jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=pg_catalog AS $$
  WITH merged AS (
    SELECT (base->'workspaces') || (created->'workspaces') AS workspaces,
           (base->'boards') || (created->'boards') AS boards
  )
  SELECT CASE WHEN base->>'boardAccessPolicy'='2' THEN jsonb_build_object('version',1,'workspaces',workspaces,'boards',boards,
    'visibleWorkspaces',COALESCE((
      SELECT jsonb_agg(workspace_id ORDER BY workspace_id) FROM (
        SELECT key AS workspace_id FROM jsonb_each(workspaces)
          WHERE (value->'capabilities') ? 'read_workspace'
        UNION
        SELECT value->>'workspaceId' FROM jsonb_each(boards)
          WHERE (value->'capabilities') ? 'read_board'
      ) visible
    ),'[]'::jsonb)) ELSE '{"version":1,"workspaces":{},"boards":{},"visibleWorkspaces":[]}'::jsonb END FROM merged;
$$;

-- A link issued by a former manager cannot create a grant. The recipient
-- cannot read the roster, so expose only a trigger-local existence check.
CREATE POLICY owner_invitation_proof_v1 ON projed_core.project_members
  FOR SELECT TO projed_owner_disposable USING (
    pg_trigger_depth()>0 AND role='owner'
    AND project_id::text=current_setting('projed.check_invite_board',true)
    AND user_id::text=current_setting('projed.check_invite_sender',true));
CREATE VIEW projed_core.invitation_owner_proof_v1 WITH (security_barrier=true) AS
  SELECT true AS valid FROM projed_core.project_members
   WHERE pg_trigger_depth()>0 AND role='owner'
     AND project_id=nullif(current_setting('projed.check_invite_board',true),'')::uuid
     AND user_id=nullif(current_setting('projed.check_invite_sender',true),'')::uuid;
REVOKE ALL ON projed_core.invitation_owner_proof_v1 FROM PUBLIC;
GRANT SELECT ON projed_core.invitation_owner_proof_v1 TO projed_runtime_disposable;

CREATE FUNCTION projed_core.require_inviting_owner_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.invited_by IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('projed.check_invite_board',OLD.project_id::text,true),
          set_config('projed.check_invite_sender',OLD.invited_by::text,true);
  IF NOT EXISTS (SELECT 1 FROM projed_core.invitation_owner_proof_v1) THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION projed_core.require_inviting_owner_v1() FROM PUBLIC;
CREATE TRIGGER require_inviting_owner_v1 BEFORE UPDATE OF status ON projed_core.board_invites
  FOR EACH ROW WHEN (OLD.status='pending' AND NEW.status='accepted')
  EXECUTE FUNCTION projed_core.require_inviting_owner_v1();
