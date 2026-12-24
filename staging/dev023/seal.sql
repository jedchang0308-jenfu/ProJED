BEGIN;
DO $seal$
BEGIN
 IF current_database()<>'jenfu_stg' OR (SELECT count(*) FROM pg_namespace WHERE
   nspname IN ('projed_core','projed_contract') AND nspowner='projed_owner_disposable'::regrole)<>2
 THEN RAISE EXCEPTION 'unexpected STG schema'; END IF;
END;
$seal$;
REVOKE CREATE ON DATABASE jenfu_stg FROM projed_owner_disposable;
COMMIT;
