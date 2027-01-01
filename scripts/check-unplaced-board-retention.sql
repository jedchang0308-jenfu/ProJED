-- Supply -v owner1=... -v owner2=... to psql on an authorized audit connection.
-- Fail if row security would hide records. Never use these counts as a delete command.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL row_security = off;
SET LOCAL statement_timeout = '15s';
SET LOCAL retention.owner1 = :'owner1';
SET LOCAL retention.owner2 = :'owner2';
DO $check$
DECLARE
  board record;
  ref record;
  total bigint;
  owners text[] := '{}';
  boards uuid[] := '{}';
BEGIN
  FOR board IN
    SELECT p.id, p.legacy_board_id, p.tenant_id, m.member_display_name
    FROM projed_core.projects p
    JOIN projed_core.tenants t ON t.id=p.tenant_id
    JOIN projed_core.project_members m ON m.project_id=p.id AND m.tenant_id=t.id AND m.role='owner'
    WHERE p.title='待歸位' AND t.title='任務專區'
      AND m.member_display_name IN (current_setting('retention.owner1'),current_setting('retention.owner2'))
  LOOP
    IF board.member_display_name=ANY(owners) OR board.id=ANY(boards) THEN
      RAISE EXCEPTION 'Ambiguous owner or board';
    END IF;
    owners := array_append(owners,board.member_display_name::text);
    boards := array_append(boards,board.id);
    RAISE NOTICE 'workspace %, board %, owner %',board.tenant_id,board.id,board.member_display_name;
    FOR ref IN
      SELECT c.relname,a.attname
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
      WHERE c.relnamespace='projed_core'::regnamespace AND c.relkind IN ('r','p')
        AND NOT a.attisdropped AND a.attname IN ('project_id','board_id','legacy_board_id')
      ORDER BY 1,2
    LOOP
      EXECUTE format('SELECT count(*) FROM projed_core.%I WHERE %I::text IN ($1,$2)',ref.relname,ref.attname)
        INTO total USING board.id::text,board.legacy_board_id::text;
      RAISE NOTICE '%.% %',ref.relname,ref.attname,total;
    END LOOP;
  END LOOP;
  IF cardinality(boards) <> 2 THEN RAISE EXCEPTION 'Expected two separate boards'; END IF;
END
$check$;
ROLLBACK;
