-- Resolve the only possible run by primary key before the existing invoker
-- checks. Invalid, empty or unset contexts still cannot match any run.
CREATE OR REPLACE FUNCTION projed_core.meeting_asr_prepare_budget_scope_v1(target_month date)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER
SET search_path=pg_catalog,projed_core AS $$
  SELECT EXISTS(SELECT 1 FROM projed_core.meeting_analysis_runs run
    WHERE run.id=CASE WHEN current_setting('projed.meeting_asr_run_id',true)
      ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN current_setting('projed.meeting_asr_run_id',true)::uuid END
      AND projed_core.meeting_asr_prepare_scope_v1(run.id,run.capture_id)
      AND(target_month=run.budget_month OR target_month=date_trunc('month',now() AT TIME ZONE 'Asia/Taipei')::date));
$$;
