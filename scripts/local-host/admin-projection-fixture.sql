-- Test-only owner projection for the ProJED-owned nonce database.
CREATE SCHEMA IF NOT EXISTS orgmaster_contract;
CREATE TABLE IF NOT EXISTS orgmaster_contract.projed_administration_fixture_v1 (
  principal_id text PRIMARY KEY,
  employee_id text NOT NULL,
  administration_version bigint NOT NULL DEFAULT 1,
  grant_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active',
  valid_until timestamptz
);
ALTER TABLE orgmaster_contract.projed_administration_fixture_v1 ADD COLUMN IF NOT EXISTS valid_until timestamptz;
CREATE OR REPLACE VIEW orgmaster_contract.v_projed_application_administrators_v1 AS
SELECT 'orgmaster.projed-application-administrators.v1'::text contract_version,
  administration_version,grant_id,'projed'::text application_id,principal_id,employee_id,
  'application_system_admin'::text role_code,'principal'::text subject_kind,'manual'::text basis,
  'global'::text scope_kind,status,clock_timestamp()-interval '1 day' valid_from,valid_until,
  'projed.administration.2026-12-03.v1'::text catalog_version,
  '220d80443398909c4250e4d02e1b19ba7b4c6e03d06d11dd7daba6435a97f35c'::text catalog_content_sha256,
  'projed-full-application-administration'::text stable_role_id,
  '220d80443398909c4250e4d02e1b19ba7b4c6e03d06d11dd7daba6435a97f35c'::text role_definition_hash,
  clock_timestamp()-interval '1 minute' published_at
FROM orgmaster_contract.projed_administration_fixture_v1 WHERE status='active';
REVOKE ALL ON orgmaster_contract.projed_administration_fixture_v1 FROM PUBLIC;
REVOKE ALL ON orgmaster_contract.v_projed_application_administrators_v1 FROM PUBLIC;
GRANT USAGE ON SCHEMA orgmaster_contract TO projed_runtime_disposable;
GRANT SELECT ON orgmaster_contract.v_projed_application_administrators_v1 TO projed_runtime_disposable;
CREATE OR REPLACE FUNCTION orgmaster_contract.read_projed_application_administrators_v1(p_principal text,p_employee text)
RETURNS SETOF orgmaster_contract.v_projed_application_administrators_v1
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT * FROM orgmaster_contract.v_projed_application_administrators_v1
   WHERE principal_id=p_principal AND (p_employee IS NULL OR employee_id=p_employee)
     AND (valid_until IS NULL OR valid_until>CURRENT_TIMESTAMP)
$$;
REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_application_administrators_v1(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_application_administrators_v1(text,text) TO projed_runtime_disposable;
