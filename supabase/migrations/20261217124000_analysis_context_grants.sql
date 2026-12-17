BEGIN;

GRANT SELECT (user_id, id, starts_on, ends_on, revision, sessions) ON public.sisrun_weeks TO service_role;
GRANT SELECT (user_id, status, received_at) ON public.sisrun_documents TO service_role;
GRANT SELECT (user_id, local_date, fatigue, exertion, discomfort) ON public.recovery_entries TO service_role;
GRANT SELECT (user_id, base_id, revision, effective_on, document) ON public.strength_base_versions TO service_role;
GRANT SELECT (user_id, weekday, base_id, effective_on) ON public.strength_routine_revisions TO service_role;

COMMIT;
