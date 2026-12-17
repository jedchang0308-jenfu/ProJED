-- Disposable S3 fixture only. Exercise DDL under a transaction, never commit.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $check$
BEGIN
  IF current_database() !~ '^dev139_s3_[0-9a-f]{32}$'
      OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
      OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Expected the disposable DEV-139 S3 cluster';
  END IF;
END $check$;
CREATE TEMP VIEW rename_inventory AS
  SELECT c.oid, c.relnamespace, c.relowner, c.relacl, c.relrowsecurity,
         c.relforcerowsecurity, c.relkind
  FROM pg_class c WHERE c.relnamespace IN
    ('projed_core'::regnamespace, 'projed_contract'::regnamespace);
CREATE TEMP TABLE original_objects AS TABLE rename_inventory;
CREATE TEMP TABLE original_profiles AS TABLE projed_core.profiles;
ALTER SCHEMA projed_core RENAME TO projet_core;
ALTER SCHEMA projed_contract RENAME TO projet_contract;
DO $check$
BEGIN
  IF NOT EXISTS (SELECT FROM original_profiles)
     OR EXISTS ((TABLE original_profiles EXCEPT ALL TABLE projet_core.profiles)
         UNION ALL (TABLE projet_core.profiles EXCEPT ALL TABLE original_profiles))
     OR EXISTS ((TABLE original_objects EXCEPT TABLE rename_inventory)
         UNION ALL (TABLE rename_inventory EXCEPT TABLE original_objects))
     OR NOT has_schema_privilege('projed_runtime_disposable','projet_core','USAGE')
     OR has_schema_privilege('projed_runtime_disposable','projet_core','CREATE') THEN
    RAISE EXCEPTION 'Profile, object identity, ACL or RLS drift';
  END IF;
END $check$;
-- SQL bodies with textual qualifiers need replacement before any real cutover.
SELECT count(*) AS functions_requiring_review FROM pg_proc
 WHERE pronamespace IN ('projet_core'::regnamespace,'projet_contract'::regnamespace)
 AND (prosrc ~ 'projed_(core|contract)' OR array_to_string(proconfig,',') LIKE '%projed%');
CREATE TEMP TABLE original_routines AS
  SELECT oid, proowner, proacl, prosecdef, proleakproof FROM pg_proc
  WHERE pronamespace IN ('projet_core'::regnamespace,'projet_contract'::regnamespace);
SET LOCAL ROLE projed_owner_disposable;
DO $rewrite$
DECLARE f record;
BEGIN
  FOR f IN SELECT oid, proowner, pg_get_functiondef(oid) AS ddl FROM pg_proc
      WHERE pronamespace IN ('projet_core'::regnamespace,'projet_contract'::regnamespace)
      AND prokind = 'f' AND (prosrc ~ 'projed_(core|contract)'
        OR array_to_string(proconfig,',') ~ 'projed_(core|contract)')
  LOOP
    IF f.proowner <> current_user::regrole THEN RAISE EXCEPTION 'Unexpected function owner'; END IF;
    EXECUTE regexp_replace(f.ddl, '\mprojed_(core|contract)\M', 'projet_\1', 'g');
  END LOOP;
END $rewrite$;
RESET ROLE;
DO $check$
BEGIN
  IF EXISTS (SELECT FROM pg_proc
      WHERE pronamespace IN ('projet_core'::regnamespace,'projet_contract'::regnamespace)
      AND (prosrc ~ 'projed_(core|contract)' OR array_to_string(proconfig,',') ~ 'projed_(core|contract)'))
    OR EXISTS (TABLE original_routines EXCEPT SELECT oid, proowner, proacl, prosecdef, proleakproof FROM pg_proc)
  THEN RAISE EXCEPTION 'Stale routine references or changed permissions'; END IF;
END $check$;
SET LOCAL ROLE projed_runtime_disposable;
DO $check$
BEGIN
  IF projet_core.actor_context_valid_v1() IS TRUE
    OR projet_core.current_actor_user_id_v1() IS NOT NULL
    OR EXISTS (SELECT FROM projet_core.profiles)
  THEN RAISE EXCEPTION 'Missing actor must not expose any profile'; END IF;
END $check$;
RESET ROLE;
ROLLBACK;
