-- DB-CHANGE
-- owner: orgmaster
-- schemas: orgmaster_core, orgmaster_contract
-- contract-impact: additive owner-only ProJED authority admission metadata
-- compatibility: additive
-- governance-review: DEV-070 / DEV-060 / ProJED DEV-139
BEGIN;
SET LOCAL ROLE jenfu_orgmaster_migrator;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';

-- Canonical identity deliberately survives unrelated App-only pending events.
-- A bootstrap must additionally reject pending authority changes for its App.
-- This metadata is not a business grant or a runtime authority calculation.
CREATE FUNCTION orgmaster_contract.read_projed_authority_admission_v1(p_principal_id text)
RETURNS TABLE(contract_version text,principal_id text,application_id text,
 global_pending boolean,application_pending boolean,ready boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $admission$
 WITH pending AS (
  SELECT orgmaster_core.lifecycle_blocks_application_v1(target.event_id::uuid,p_principal_id,NULL) global_block,
   orgmaster_core.lifecycle_blocks_application_v1(target.event_id::uuid,p_principal_id,'projed') app_block
  FROM orgmaster_contract.v_principal_lifecycle_targets_v2 target
  LEFT JOIN orgmaster_core.principal_lifecycle_delivery_v2 delivery
   ON delivery.event_id=target.event_id::uuid
  WHERE target.principal_id=p_principal_id AND delivery.status IS DISTINCT FROM 'completed'
 ), barriers AS (
  SELECT COALESCE(bool_or(global_block),false) global_block,
   COALESCE(bool_or(app_block AND NOT global_block),false) application_block FROM pending
 ), identity AS (
  SELECT count(*)=1 active FROM orgmaster_contract.v_active_principal_accounts_v1
  WHERE principal_id=p_principal_id AND employee_status='active'
 )
 SELECT 'orgmaster.projed-authority-admission.v1'::text,p_principal_id,'projed'::text,
  barriers.global_block,barriers.application_block,
  p_principal_id IS NOT NULL AND btrim(p_principal_id)<>'' AND identity.active
   AND NOT barriers.global_block AND NOT barriers.application_block
 FROM barriers CROSS JOIN identity;
$admission$;
REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_authority_admission_v1(text) FROM PUBLIC;
-- Exact existing owner bootstrap role; no runtime or importer gets this reader.
DO $owner_acl$
BEGIN
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='projed_migrator_disposable') THEN
  GRANT USAGE ON SCHEMA orgmaster_contract TO projed_migrator_disposable;
  GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_authority_admission_v1(text)
   TO projed_migrator_disposable;
 END IF;
END;
$owner_acl$;
COMMENT ON FUNCTION orgmaster_contract.read_projed_authority_admission_v1(text) IS
 'Owner bootstrap metadata only. global_pending includes unknown/malformed lifecycle scope; application_pending means ProJED-only scoped pending; ready additionally requires one active canonical identity. Recheck inside the normal bind transaction.';
COMMIT;
