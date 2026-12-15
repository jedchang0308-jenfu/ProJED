-- Own-app journal for storage effects and external qualification acknowledgements.
-- Original domain mutations and notification intent commit together; private audio
-- bytes never enter the journal. Unknown remote effects require native readback.
CREATE TABLE projed_core.ai_effect_receipts (
 principal_id text NOT NULL,local_user_id uuid NOT NULL REFERENCES projed_core.profiles(id),
 operation_id uuid NOT NULL,effect text NOT NULL CHECK(effect IN ('audio','invitation','invitation-bind')),
 operation text NOT NULL,intent_hash text NOT NULL,input jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','dispatching','unknown','confirmed')),
 result jsonb,PRIMARY KEY(principal_id,operation_id,effect)
);
ALTER TABLE projed_core.ai_effect_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE projed_core.ai_effect_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON projed_core.ai_effect_receipts FROM PUBLIC;
GRANT SELECT,INSERT ON projed_core.ai_effect_receipts TO projed_runtime_disposable;
GRANT UPDATE(state,result) ON projed_core.ai_effect_receipts TO projed_runtime_disposable;
CREATE POLICY ai_effect_actor_v1 ON projed_core.ai_effect_receipts TO projed_runtime_disposable
 USING(principal_id=current_setting('projed.actor_principal_id',true)
   AND local_user_id=projed_core.current_actor_user_id_v1() AND projed_core.actor_context_valid_v1())
 WITH CHECK(principal_id=current_setting('projed.actor_principal_id',true)
   AND local_user_id=projed_core.current_actor_user_id_v1() AND projed_core.actor_context_valid_v1());
