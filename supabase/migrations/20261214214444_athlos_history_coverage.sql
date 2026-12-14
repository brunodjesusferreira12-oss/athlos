create function public.athlos_history_coverage()
returns jsonb
language sql stable security invoker set search_path=''
as $$
  with athlete as (
    select (select auth.uid()) as id
    where (select auth.jwt()->>'is_anonymous')='false'
  ), clock as (
    select coalesce((select t.name from public.profiles p
      join pg_catalog.pg_timezone_names t on t.name=p.timezone
      where p.user_id=(select id from athlete)),'America/Fortaleza') as zone
  ), observed as (
    select s.source, metric.name as metric, s.local_date as day, s.observed_at as origin_updated_at
    from public.sports_observations s join athlete a on a.id=s.user_id
    cross join lateral (
      values
       ('workout',s.kind='workout'),
       ('sleep',s.kind='sleep' and jsonb_typeof(s.data->'asleepSec')='number'),
       ('hrv',s.kind='hrv' and jsonb_typeof(s.data->'value')='number'),
       ('hrv_sample',s.kind='hrv_sample' and jsonb_typeof(s.data->'value')='number'),
       ('resting_hr',s.kind='resting_hr' and jsonb_typeof(s.data->'value')='number'),
       ('steps',s.kind='movement' and jsonb_typeof(s.data->'steps')='number'),
       ('distance',s.kind='movement' and jsonb_typeof(s.data->'distanceKm')='number'),
       ('activity_hr',s.kind='workout' and jsonb_typeof(s.data->'averageHeartRateBpm')='number')
    ) metric(name,valid)
    where metric.valid
    union all
    select 'health_export_kit','weight',(w.measured_at at time zone clock.zone)::date,null::timestamptz
    from public.weight_readings w join athlete a on a.id=w.user_id cross join clock where w.source='health_export_kit'
    union all
    select 'health_export_kit',m.name,e.local_date,e.exported_at
    from public.daily_energy e join athlete a on a.id=e.user_id
    cross join lateral (values ('active_energy',e.active_kcal),('resting_energy',e.resting_kcal)) m(name,value)
    where m.value is not null
    union all
    select 'athlos','anthropometry',(m.measured_at at time zone clock.zone)::date,null::timestamptz
    from public.anthropometry m join athlete a on a.id=m.user_id cross join clock
  ), cover as (
    select source,metric,min(day) as first_day,max(day) as last_day,count(distinct day) as days_observed,
      max(origin_updated_at) as last_origin_update
    from observed group by source,metric
  ), receipts as (
    select r.source,max(r.received_at) as last_received_at,count(*) as receipts
    from public.import_receipts r join athlete a on a.id=r.user_id group by r.source
  )
  select jsonb_build_object(
    'metrics',coalesce((select jsonb_agg(to_jsonb(c) order by c.source,c.metric) from cover c),'[]'::jsonb),
    'receipts',coalesce((select jsonb_agg(to_jsonb(r) order by r.source) from receipts r),'[]'::jsonb)
  );
$$;
revoke all on function public.athlos_history_coverage() from public,anon,service_role;
grant execute on function public.athlos_history_coverage() to authenticated;
