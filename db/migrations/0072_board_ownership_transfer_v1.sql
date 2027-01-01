-- Keep completed decisions independently of mutable board titles and memberships.
CREATE TABLE projed_core.board_handoffs (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL,
  sender_id uuid NOT NULL,
  recipient_id uuid NOT NULL CHECK (recipient_id <> sender_id),
  keep_access boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cancelled','declined','accepted')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  CHECK ((status='pending')=(decided_at IS NULL))
);
CREATE UNIQUE INDEX board_handoffs_pending ON projed_core.board_handoffs(project_id) WHERE status='pending';
CREATE INDEX board_handoffs_inbox ON projed_core.board_handoffs(recipient_id) WHERE status='pending';
ALTER TABLE projed_core.board_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.board_handoffs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON projed_core.board_handoffs FROM PUBLIC;
GRANT SELECT, INSERT(id,project_id,sender_id,recipient_id,keep_access), UPDATE(status)
  ON projed_core.board_handoffs TO projed_runtime_disposable;
CREATE POLICY handoff_parties ON projed_core.board_handoffs FOR SELECT TO projed_runtime_disposable
 USING (projed_core.actor_context_valid_v1() AND projed_core.current_actor_user_id_v1() IN (sender_id,recipient_id));
CREATE POLICY handoff_offer ON projed_core.board_handoffs FOR INSERT TO projed_runtime_disposable
 WITH CHECK (sender_id=projed_core.current_actor_user_id_v1() AND EXISTS (
   SELECT FROM projed_core.projects p JOIN projed_core.project_members m ON m.project_id=p.id
   JOIN projed_core.tenant_members t ON t.tenant_id=p.tenant_id AND t.user_id=m.user_id
   WHERE p.id=board_handoffs.project_id AND m.user_id=recipient_id AND m.role<>'owner'
     AND t.status='active' AND projed_core.actor_has_board_capability_v1(p.tenant_id,p.id,'manage_board_members')
 ));
CREATE POLICY handoff_decide ON projed_core.board_handoffs FOR UPDATE TO projed_runtime_disposable
 USING (status='pending' AND projed_core.actor_context_valid_v1()
   AND projed_core.current_actor_user_id_v1() IN (sender_id,recipient_id))
 WITH CHECK ((status='cancelled' AND sender_id=projed_core.current_actor_user_id_v1())
   OR (status IN ('declined','accepted') AND recipient_id=projed_core.current_actor_user_id_v1()));

-- The normal member editor cannot demote/delete an owner. Limit that exception
-- to the original owner row inside the recipient's acceptance trigger.
CREATE POLICY handoff_owner_update ON projed_core.project_members FOR UPDATE TO projed_runtime_disposable
 USING (pg_trigger_depth()>0 AND role='owner' AND
   current_setting('projed.handoff_owner',true)=project_id::text||'/'||user_id::text)
 WITH CHECK (role='member' AND pg_trigger_depth()>0 AND
   current_setting('projed.handoff_owner',true)=project_id::text||'/'||user_id::text);
CREATE POLICY handoff_owner_exit ON projed_core.project_members FOR DELETE TO projed_runtime_disposable
 USING (pg_trigger_depth()>0 AND role='owner' AND
   current_setting('projed.handoff_owner',true)=project_id::text||'/'||user_id::text);

CREATE FUNCTION projed_core.decide_board_handoff_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  workspace uuid;
  previous_context text:=current_setting('projed.authorized_board_mutation',true);
BEGIN
  NEW.decided_at:=clock_timestamp();
  IF NEW.status<>'accepted' THEN RETURN NEW; END IF;
  IF OLD.status<>'pending' OR OLD.recipient_id IS DISTINCT FROM projed_core.current_actor_user_id_v1()
    THEN RAISE EXCEPTION 'Invalid recipient' USING ERRCODE='42501'; END IF;
  SELECT p.tenant_id INTO workspace FROM projed_core.projects p
    JOIN projed_core.project_members m ON m.project_id=p.id AND m.user_id=OLD.recipient_id
    JOIN projed_core.tenant_members t ON t.tenant_id=p.tenant_id AND t.user_id=m.user_id
    WHERE p.id=OLD.project_id AND m.role<>'owner' AND t.status='active'
      AND projed_core.actor_has_board_capability_v1(p.tenant_id,p.id,'read_board');
  IF workspace IS NULL OR (SELECT count(*) FROM projed_core.project_members
       WHERE project_id=OLD.project_id AND role='owner')<>1
    OR NOT EXISTS (SELECT FROM projed_core.project_members
       WHERE project_id=OLD.project_id AND user_id=OLD.sender_id AND role='owner')
    OR (nullif(current_setting('projed.session_permissions',true),'')::jsonb->'boards'->OLD.project_id::text) ? 'approvedRole'
    THEN RETURN NULL; END IF;
  PERFORM set_config('projed.authorized_board_mutation',workspace::text||'/'||OLD.project_id::text,true),
          set_config('projed.handoff_owner',OLD.project_id::text||'/'||OLD.sender_id::text,true);
  IF OLD.keep_access THEN
    UPDATE projed_core.project_members SET role='member',updated_at=NEW.decided_at
      WHERE project_id=OLD.project_id AND user_id=OLD.sender_id AND role='owner';
  ELSE
    DELETE FROM projed_core.project_members
      WHERE project_id=OLD.project_id AND user_id=OLD.sender_id AND role='owner';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner changed' USING ERRCODE='42501'; END IF;
  IF NOT OLD.keep_access THEN
    UPDATE projed_core.actor_scope_access SET active=false,scope_revision=scope_revision+1,updated_at=NEW.decided_at
      WHERE project_id=OLD.project_id AND local_user_id=OLD.sender_id;
  END IF;
  UPDATE projed_core.project_members SET role='owner',updated_at=NEW.decided_at
    WHERE project_id=OLD.project_id AND user_id=OLD.recipient_id AND role<>'owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'Member changed' USING ERRCODE='42501'; END IF;
  PERFORM set_config('projed.handoff_owner','',true),
          set_config('projed.authorized_board_mutation',coalesce(previous_context,''),true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION projed_core.decide_board_handoff_v1() FROM PUBLIC;
CREATE TRIGGER decide_board_handoff BEFORE UPDATE OF status ON projed_core.board_handoffs
 FOR EACH ROW EXECUTE FUNCTION projed_core.decide_board_handoff_v1();
