-- Run only on an authorized, complete snapshot in a read-only transaction.
-- Fail on RLS filtering. IDs and roles only. A missing invitation is not
-- proof of misconduct: owners can add members directly.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL row_security = off;
SET LOCAL statement_timeout = '30s';
WITH roster AS (
  SELECT p.id AS board_id,p.tenant_id,p.created_by,m.user_id,m.role,
         t.status='active' AND 'read_board'=ANY(r.capabilities) AND EXISTS (
           SELECT FROM projed_core.actor_scope_access a
           WHERE a.local_user_id=m.user_id AND a.tenant_id=p.tenant_id
             AND a.active AND (a.project_id IS NULL OR a.project_id=p.id)
         ) AS eligible
  FROM projed_core.projects p
  LEFT JOIN projed_core.project_members m ON m.project_id=p.id AND m.tenant_id=p.tenant_id
  LEFT JOIN projed_core.tenant_members t ON t.tenant_id=m.tenant_id AND t.user_id=m.user_id
  LEFT JOIN projed_core.board_role_permissions r ON r.project_id=p.id AND r.role=m.role
), findings AS (
  SELECT board_id,NULL::uuid AS user_id,'owner_count_or_status' AS reason
  FROM roster GROUP BY board_id
  HAVING count(*) FILTER (WHERE role='owner')<>1
      OR count(*) FILTER (WHERE role='owner' AND eligible)<>1
  UNION ALL
  SELECT board_id,user_id,'owner_differs_from_creator' FROM roster
   WHERE role='owner' AND created_by IS DISTINCT FROM user_id
  UNION ALL
  SELECT board_id,user_id,CASE WHEN eligible THEN 'review_direct_member' ELSE 'inactive_or_missing_scope' END
  FROM roster WHERE role<>'owner'
  UNION ALL
  SELECT r.board_id,r.user_id,'workspace_role_previously_added_capabilities'
  FROM roster r JOIN projed_core.tenant_members t USING(tenant_id,user_id)
  JOIN projed_core.board_role_permissions w ON w.project_id=r.board_id AND w.role=t.role
  JOIN projed_core.board_role_permissions d ON d.project_id=r.board_id AND d.role=r.role
  WHERE t.status='active' AND t.role IN ('owner','admin') AND NOT (w.capabilities <@ d.capabilities)
    AND EXISTS (SELECT FROM projed_core.actor_scope_access a WHERE a.tenant_id=t.tenant_id
      AND a.local_user_id=t.user_id AND a.active AND a.project_id IS NULL)
  UNION ALL
  SELECT p.id,t.user_id,'workspace_only' FROM projed_core.projects p
  JOIN projed_core.tenant_members t ON t.tenant_id=p.tenant_id
  JOIN projed_core.board_role_permissions r ON r.project_id=p.id AND r.role=t.role
  WHERE t.status='active' AND t.role IN ('owner','admin') AND 'read_board'=ANY(r.capabilities)
    AND EXISTS (SELECT FROM projed_core.actor_scope_access a WHERE a.tenant_id=t.tenant_id
      AND a.local_user_id=t.user_id AND a.active AND a.project_id IS NULL)
    AND NOT EXISTS (SELECT FROM roster WHERE board_id=p.id AND user_id=t.user_id)
  UNION ALL
  SELECT i.project_id,i.invited_by,'pending_invite_not_from_owner'
  FROM projed_core.board_invites i WHERE i.status='pending' AND i.expires_at>now()
    AND NOT EXISTS (SELECT FROM roster WHERE board_id=i.project_id AND user_id=i.invited_by AND role='owner')
)
SELECT DISTINCT reason,board_id,user_id FROM findings ORDER BY reason,board_id,user_id;
ROLLBACK;
