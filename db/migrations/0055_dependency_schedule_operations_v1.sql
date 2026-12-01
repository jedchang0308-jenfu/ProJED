-- Board groups commit their task changes, activity and receipt in one actor transaction.
-- Receipts are append-only and never grant access after the actor loses edit permission.
CREATE TABLE projed_core.dependency_schedule_operations (
  actor_id uuid NOT NULL REFERENCES projed_core.profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  project_id uuid NOT NULL,
  operation_id text NOT NULL CHECK (operation_id ~ '^[a-zA-Z0-9:_-]{1,200}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, tenant_id, project_id, operation_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES projed_core.projects(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE projed_core.dependency_schedule_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.dependency_schedule_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY dependency_schedule_owner_read_v1 ON projed_core.dependency_schedule_operations
  FOR SELECT USING (
    actor_id = projed_core.current_actor_user_id_v1()
    AND projed_core.actor_context_valid_v1()
    AND projed_core.actor_has_board_capability_v1(tenant_id, project_id, 'edit_task')
  );
CREATE POLICY dependency_schedule_owner_insert_v1 ON projed_core.dependency_schedule_operations
  FOR INSERT WITH CHECK (
    actor_id = projed_core.current_actor_user_id_v1()
    AND projed_core.actor_context_valid_v1()
    AND projed_core.actor_has_board_capability_v1(tenant_id, project_id, 'edit_task')
  );
REVOKE ALL ON projed_core.dependency_schedule_operations FROM PUBLIC;
GRANT SELECT, INSERT ON projed_core.dependency_schedule_operations TO projed_runtime_disposable;
