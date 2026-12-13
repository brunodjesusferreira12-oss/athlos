-- Maintenance only. Stop the planning receivers and private writes before running.
-- The normal rollback keeps these tables and returns to the previous deployment.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
declare
  relation text;
  populated boolean;
  candidate_tables constant text[] := array[
    'weekly_push_events', 'weekly_planning_messages', 'weekly_session_updates',
    'sisrun_documents', 'sisrun_weeks'
  ];
begin
  foreach relation in array candidate_tables loop
    if to_regclass(format('public.%I',relation)) is null then
      continue;
    end if;
    execute format('lock table public.%I in access exclusive mode',relation);
    execute format('select exists(select 1 from public.%I)',relation) into populated;
    if populated then
      raise exception 'Weekly planning rollback stopped because % contains data', relation;
    end if;
  end loop;
end;
$$;

drop function if exists public.apply_sisrun_document(uuid,text,text,text,timestamptz,jsonb,text,text[]) restrict;
drop table if exists public.weekly_push_events restrict;
drop table if exists public.weekly_planning_messages restrict;
drop table if exists public.weekly_session_updates restrict;
drop table if exists public.sisrun_documents restrict;
drop table if exists public.sisrun_weeks restrict;
commit;
