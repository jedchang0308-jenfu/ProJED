-- Exact owner-published ProJED administrator grants are captured at login.
-- Human requests retain the existing account guard, immutable Session and transaction scopes.
CREATE FUNCTION projed_core.actor_is_application_admin_v1()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
  administration jsonb := snapshot->'applicationAdministration';
  expiry text := administration->>'expiresAtMs';
BEGIN
  IF NOT projed_core.actor_context_valid_v1() OR administration IS NULL
    OR expiry IS NULL OR expiry !~ '^[0-9]{1,16}$' THEN RETURN false; END IF;
  RETURN COALESCE(administration->>'applicationId'='projed'
    AND administration->>'roleCode'='application_system_admin'
    AND COALESCE(administration->>'actorPrincipalId',administration->>'principalId')=current_setting('projed.actor_principal_id',true)
    AND administration->>'definitionVersion'='projed.administration.2026-12-03.v1'
    AND administration->>'profileId'='projed-full-application-administration'
    AND administration->>'definitionSha256'='220d80443398909c4250e4d02e1b19ba7b4c6e03d06d11dd7daba6435a97f35c'
    AND expiry::numeric>extract(epoch FROM clock_timestamp())*1000,false);
END;
$$;
REVOKE ALL ON FUNCTION projed_core.actor_is_application_admin_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION projed_core.actor_is_application_admin_v1() TO projed_runtime_disposable;

CREATE OR REPLACE FUNCTION projed_core.actor_has_board_capability_v1(
  target_tenant_id uuid,
  target_project_id uuid,
  required_capability text
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
BEGIN
  IF projed_core.actor_is_application_admin_v1() THEN RETURN required_capability=ANY(ARRAY['read_board','edit_board_settings','move_board_between_workspaces','manage_board_members','create_task','edit_task','move_task','delete_task','manage_task_reference','assign_task','create_dependency','delete_dependency','read_activity','write_activity','read_audit','write_audit']::text[]); END IF;
  IF snapshot IS NOT NULL THEN
    RETURN projed_core.actor_context_valid_v1() AND COALESCE((snapshot->'boards'->target_project_id::text->>'workspaceId') = target_tenant_id::text AND (snapshot->'boards'->target_project_id::text->'capabilities') ? required_capability,false);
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
                AND required_capability = ANY(permission.capabilities)
           )
           OR (
             access.project_id IS NULL
             AND EXISTS (
               SELECT 1
                 FROM projed_core.tenant_members member
                 JOIN projed_core.board_role_permissions permission
                   ON permission.tenant_id = target_tenant_id
                  AND permission.project_id = target_project_id
                  AND permission.role = member.role
                WHERE member.tenant_id = target_tenant_id
                  AND member.user_id = projed_core.current_actor_user_id_v1()
                  AND member.status = 'active'
                  AND member.role IN ('owner', 'admin')
                  AND required_capability = ANY(permission.capabilities)
             )
           )
         )
    );
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.actor_has_workspace_capability_v1(
  target_tenant_id uuid,
  required_capability text
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
BEGIN
  IF projed_core.actor_is_application_admin_v1() THEN RETURN required_capability=ANY(ARRAY['read_workspace','manage_workspace_settings','manage_workspace_members','create_board','delete_workspace','read_activity','read_audit','write_audit']::text[]); END IF;
  IF snapshot IS NOT NULL THEN
    RETURN projed_core.actor_context_valid_v1() AND COALESCE((snapshot->'workspaces'->target_tenant_id::text->'capabilities') ? required_capability,false);
  END IF;
  -- Login computes this decision once. Disposable actors use the same source rules.
  RETURN projed_core.actor_context_valid_v1()
    AND EXISTS (
      SELECT 1
        FROM projed_core.tenant_members member
       WHERE member.tenant_id = target_tenant_id
         AND member.user_id = projed_core.current_actor_user_id_v1()
         AND member.status = 'active'
         AND (
           member.role = 'owner'
           OR EXISTS (
             SELECT 1
               FROM projed_core.actor_scope_access access
              WHERE access.local_user_id = member.user_id
                AND access.tenant_id = member.tenant_id
                AND access.project_id IS NULL
                AND access.active
           )
         )
         AND CASE required_capability
           WHEN 'read_workspace' THEN member.role IN ('owner', 'admin', 'project_manager', 'member', 'viewer')
           WHEN 'manage_workspace_settings' THEN member.role IN ('owner', 'admin')
           WHEN 'manage_workspace_members' THEN member.role IN ('owner', 'admin')
           WHEN 'create_board' THEN member.role IN ('owner', 'admin', 'project_manager')
           WHEN 'delete_workspace' THEN member.role = 'owner'
           WHEN 'read_activity' THEN member.role IN ('owner', 'admin', 'project_manager', 'member', 'viewer')
           WHEN 'read_audit' THEN member.role IN ('owner', 'admin')
           WHEN 'write_audit' THEN member.role IN ('owner', 'admin')
           ELSE false
         END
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
  IF projed_core.actor_is_application_admin_v1() THEN RETURN true; END IF;
  IF snapshot IS NOT NULL THEN
    RETURN projed_core.actor_context_valid_v1() AND COALESCE((snapshot->'boards'->target_project_id::text->>'workspaceId') = target_tenant_id::text AND (snapshot->'boards'->target_project_id::text->'capabilities') ? 'configure_permissions',false);
  END IF;
  -- Login computes this decision once. Disposable actors use the same source rules.
  RETURN projed_core.actor_context_valid_v1()
    AND (
      projed_core.actor_has_workspace_capability_v1(target_tenant_id, 'manage_workspace_members')
      OR EXISTS (
        SELECT 1
          FROM projed_core.project_members member
          JOIN projed_core.tenant_members tenant_member
            ON tenant_member.tenant_id = member.tenant_id
           AND tenant_member.user_id = member.user_id
          JOIN projed_core.actor_scope_access access
            ON access.local_user_id = member.user_id
           AND access.tenant_id = member.tenant_id
           AND access.project_id = member.project_id
           AND access.active
         WHERE member.tenant_id = target_tenant_id
           AND member.project_id = target_project_id
           AND member.user_id = projed_core.current_actor_user_id_v1()
           AND member.role IN ('owner', 'admin')
           AND tenant_member.status = 'active'
      )
    );
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.actor_can_write_tags_v1(target_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE snapshot jsonb := nullif(current_setting('projed.session_permissions',true),'')::jsonb;
BEGIN
  IF projed_core.actor_is_application_admin_v1() THEN RETURN true; END IF;
  IF snapshot IS NOT NULL THEN
    RETURN projed_core.actor_context_valid_v1() AND COALESCE((snapshot->'workspaces'->target_tenant_id::text->'capabilities') ? 'write_tags',false);
  END IF;
  -- Login computes this decision once. Disposable actors use the same source rules.
  RETURN projed_core.actor_context_valid_v1()
    AND EXISTS (
      SELECT 1
        FROM projed_core.tenant_members member
       WHERE member.tenant_id = target_tenant_id
         AND member.user_id = projed_core.current_actor_user_id_v1()
         AND member.status = 'active'
         AND member.role <> 'viewer'
         AND (
           member.role IN ('owner', 'admin')
           OR EXISTS (
             SELECT 1
               FROM projed_core.actor_scope_access access
              WHERE access.local_user_id = member.user_id
                AND access.tenant_id = member.tenant_id
                AND access.project_id IS NULL
                AND access.active
           )
         )
    );
END;
$$;

CREATE OR REPLACE FUNCTION projed_core.actor_can_read_record_v1(
  target_tenant_id uuid,
  target_project_id uuid,
  target_visibility text,
  target_created_by uuid,
  target_recorded_by uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, projed_core
AS $$
  SELECT projed_core.actor_context_valid_v1()
    AND (projed_core.actor_is_application_admin_v1() OR CASE
      WHEN target_visibility = 'private' THEN
        projed_core.current_actor_user_id_v1() = target_created_by
        OR projed_core.current_actor_user_id_v1() = target_recorded_by
      ELSE projed_core.actor_has_board_capability_v1(target_tenant_id, target_project_id, 'read_board')
    END);
$$;

CREATE OR REPLACE FUNCTION projed_core.actor_can_write_record_v1(
  target_tenant_id uuid,
  target_project_id uuid,
  target_visibility text,
  target_created_by uuid,
  target_recorded_by uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, projed_core
AS $$
  SELECT projed_core.actor_context_valid_v1()
    AND (projed_core.actor_is_application_admin_v1() OR CASE
      WHEN target_visibility = 'private' THEN
        projed_core.current_actor_user_id_v1() = target_created_by
        OR projed_core.current_actor_user_id_v1() = target_recorded_by
      ELSE
        projed_core.actor_has_board_capability_v1(target_tenant_id, target_project_id, 'create_task')
        OR projed_core.actor_has_board_capability_v1(target_tenant_id, target_project_id, 'edit_task')
    END);
$$;

CREATE OR REPLACE FUNCTION projed_core.session_effective_permissions_v1(base jsonb, created jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=pg_catalog AS $$
  WITH merged AS (
    SELECT (base->'workspaces') || (created->'workspaces') AS workspaces,
           (base->'boards') || (created->'boards') AS boards
  )
  SELECT jsonb_build_object('version',1,'workspaces',workspaces,'boards',boards,
    'visibleWorkspaces',COALESCE((
      SELECT jsonb_agg(workspace_id ORDER BY workspace_id) FROM (
        SELECT key AS workspace_id FROM jsonb_each(workspaces)
          WHERE (value->'capabilities') ? 'read_workspace'
        UNION
        SELECT value->>'workspaceId' FROM jsonb_each(boards)
          WHERE (value->'capabilities') ? 'read_board'
      ) visible
    ),'[]'::jsonb)) || CASE WHEN base ? 'applicationAdministration'
    THEN jsonb_build_object('applicationAdministration',base->'applicationAdministration') ELSE '{}'::jsonb END FROM merged;
$$;

CREATE POLICY application_admin_profile_read_v1 ON projed_core.profiles FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_tenants_read_v1 ON projed_core.tenants FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_projects_read_v1 ON projed_core.projects FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_tenant_members_read_v1 ON projed_core.tenant_members FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_project_members_read_v1 ON projed_core.project_members FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_board_role_permissions_read_v1 ON projed_core.board_role_permissions FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_task_tags_read_v1 ON projed_core.task_tags FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
CREATE POLICY application_admin_resource_revisions_read_v1 ON projed_core.resource_revisions FOR SELECT TO projed_runtime_disposable
  USING (projed_core.actor_is_application_admin_v1());
