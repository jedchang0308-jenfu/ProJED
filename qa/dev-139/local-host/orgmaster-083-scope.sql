CREATE FUNCTION orgmaster_core.lifecycle_blocks_application_v1(p_event uuid,p_principal text,p_application text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $scope$
DECLARE reason text; target jsonb; apps text[];
BEGIN
 SELECT event.reason_code,item.value INTO reason,target
 FROM orgmaster_core.principal_lifecycle_events_v2 event
 CROSS JOIN LATERAL jsonb_array_elements(event.snapshot_text::jsonb->'principals') item(value)
 WHERE event.event_id=p_event AND item.value->>'principalId'=p_principal;
 IF NOT FOUND OR reason IS DISTINCT FROM 'administration_changed'
  OR jsonb_typeof(target->'affectedApplicationIds') IS DISTINCT FROM 'array' THEN RETURN true; END IF;
 SELECT array_agg(DISTINCT app ORDER BY app) INTO apps
 FROM jsonb_array_elements_text(target->'affectedApplicationIds') app;
 IF apps IS NULL OR array_position(apps,NULL) IS NOT NULL
  OR NOT apps <@ ARRAY['ai-pdm','financial-management-system','orgmaster','projed','grease-trap']::text[]
  OR cardinality(apps)<>jsonb_array_length(target->'affectedApplicationIds') THEN RETURN true; END IF;
 RETURN p_application IS NOT NULL AND p_application=ANY(apps);
END;
$scope$;