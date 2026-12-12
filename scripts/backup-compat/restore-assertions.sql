DO $$
BEGIN
  IF (SELECT count(*) FROM pg_extension WHERE (extname,extversion) IN (
        ('supabase_vault','0.3.2'),('pgcrypto','1.3'),('uuid-ossp','1.1'),
        ('pg_stat_statements','1.11'),('plpgsql','1.0'))) <> 5
    OR (SELECT count(*) FROM vault.secrets) <> 0
    OR (SELECT count(*) FROM auth.users) <> 2
    OR (SELECT count(*) FROM auth.identities) <> 2
    OR (SELECT count(*) FROM storage.buckets) <> 0
    OR (SELECT count(*) FROM realtime.messages) <> 0
    OR (SELECT array_agg(normalized_label ORDER BY id) FROM public.weekly_probe) <> ARRAY['FIRST','SECOND']
    OR (SELECT last_value FROM auth.identity_seq) <> 2
    OR (SELECT last_value FROM public.weekly_probe_id_seq) <> 2
    OR (SELECT relowner::regrole::text FROM pg_class WHERE oid='auth.users'::regclass) <> 'supabase_auth_admin'
    OR (SELECT relowner::regrole::text FROM pg_class WHERE oid='public.weekly_probe'::regclass) <> 'athlos_probe_owner'
    OR NOT has_table_privilege('authenticated','public.weekly_probe','SELECT')
    OR has_table_privilege('anon','public.weekly_probe','SELECT')
    OR NOT has_function_privilege('authenticated','auth.uid()','EXECUTE')
    OR has_function_privilege('anon','auth.uid()','EXECUTE')
    OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='weekly_probe' AND policyname='probe_owned_rows')
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.weekly_probe'::regclass AND tgname='probe_normalize' AND tgenabled='O')
    OR NOT EXISTS (SELECT FROM pg_event_trigger WHERE evtname='probe_ddl_event' AND evtenabled='O')
    OR NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='probe_publication' AND tablename='weekly_probe')
    THEN RAISE EXCEPTION 'catalog or data compatibility assertion failed';
  END IF;
  BEGIN
    INSERT INTO public.weekly_probe (user_id,label) VALUES ('10000000-0000-4000-8000-000000000003','invalid');
    RAISE EXCEPTION 'foreign key was not enforced';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.weekly_probe (user_id,label) VALUES ('10000000-0000-4000-8000-000000000001','');
    RAISE EXCEPTION 'check was not enforced';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
DO $$
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  IF (SELECT array_agg(label) FROM public.weekly_probe) IS DISTINCT FROM ARRAY['first'] THEN
    RAISE EXCEPTION 'failed owner one isolation';
  END IF;
  PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  IF (SELECT array_agg(label) FROM public.weekly_probe) IS DISTINCT FROM ARRAY['second'] THEN
    RAISE EXCEPTION 'failed owner two isolation';
  END IF;
END $$;
SELECT 'restore_assertions_passed';
