-- Cloud SQL jenfu-platform-nonprod-pg / jenfu_stg only. No login creation.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $bootstrap$
DECLARE
  app text;
  login text;
  rt constant text := 'dev023-stg-projed-runtime@jenfu-platform-nonprod.iam';
  mg constant text := 'dev023-stg-projed-migrator@jenfu-platform-nonprod.iam';
BEGIN
  IF current_database() <> 'jenfu_stg' OR current_setting('server_version_num')::int < 160000 THEN
    RAISE EXCEPTION 'unexpected target';
  END IF;
  FOREACH login IN ARRAY ARRAY[rt,mg] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=login AND rolcanlogin AND NOT
      (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
      AND pg_has_role(login,'cloudsqliamserviceaccount','MEMBER'))
      OR has_database_privilege(login,'jenfu_dev','CONNECT')
      OR has_database_privilege(login,current_database(),'CREATE')
      OR EXISTS (SELECT FROM pg_roles WHERE rolname NOT IN
        (login,'cloudsqliamserviceaccount',CASE login WHEN rt THEN 'projed_runtime_disposable' ELSE 'projed_migrator_disposable' END,
          CASE login WHEN rt THEN 'projed_runtime_disposable' ELSE 'projed_owner_disposable' END)
        AND pg_has_role(login,oid,'MEMBER')) THEN
      RAISE EXCEPTION 'invalid STG login';
    END IF;
  END LOOP;
  FOREACH app IN ARRAY ARRAY['projed_owner_disposable','projed_migrator_disposable',
     'projed_runtime_disposable','projed_importer_disposable'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=app) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',app);
    ELSIF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=app AND NOT
       (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
      RAISE EXCEPTION 'conflicting app role';
    END IF;
    IF EXISTS (SELECT FROM pg_auth_members m WHERE m.roleid=app::regrole
      AND m.member NOT IN (SELECT oid FROM pg_roles WHERE rolname=current_user
        OR (app='projed_owner_disposable' AND rolname='projed_migrator_disposable')
        OR (app='projed_runtime_disposable' AND rolname=rt)
        OR (app='projed_migrator_disposable' AND rolname=mg))) THEN
      RAISE EXCEPTION 'unexpected app membership';
    END IF;
  END LOOP;
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname IN ('projed_core','projed_contract')
     AND nspowner <> 'projed_owner_disposable'::regrole) THEN RAISE EXCEPTION 'foreign schema'; END IF;
END;
$bootstrap$;
GRANT projed_owner_disposable TO projed_migrator_disposable WITH INHERIT FALSE, SET TRUE;
GRANT projed_migrator_disposable TO "dev023-stg-projed-migrator@jenfu-platform-nonprod.iam" WITH INHERIT FALSE, SET TRUE;
GRANT projed_runtime_disposable TO "dev023-stg-projed-runtime@jenfu-platform-nonprod.iam" WITH INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE jenfu_stg TO "dev023-stg-projed-runtime@jenfu-platform-nonprod.iam",
  "dev023-stg-projed-migrator@jenfu-platform-nonprod.iam";
-- Frozen migration 0001 creates both schemas under SET LOCAL ROLE. Revoke after initial migration.
DO $grant$
BEGIN
 IF to_regnamespace('projed_core') IS NULL AND to_regnamespace('projed_contract') IS NULL THEN
   GRANT CREATE ON DATABASE jenfu_stg TO projed_owner_disposable;
 END IF;
END;
$grant$;
COMMIT;
