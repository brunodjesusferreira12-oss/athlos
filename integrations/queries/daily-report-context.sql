-- Replace the zero UUID only in the private task configuration.
-- Use the confirmed SisRUN receipt for the authorized athlete.
begin transaction read only;

with settings as (
  select (now() at time zone 'America/Fortaleza')::date as report_day,
    '00000000-0000-0000-0000-000000000000'::uuid as owner_receipt
), athlete as (
  select d.user_id, p.report_day, p.report_day - 1 as training_day
  from settings p join public.sisrun_documents d on d.id=p.owner_receipt
  where d.status='imported'
), observed as (
  select s.*, case
    when s.kind='sleep' then coalesce((s.ended_at at time zone 'America/Fortaleza')::date,s.local_date)
    when s.kind='workout' then coalesce((s.started_at at time zone 'America/Fortaleza')::date,s.local_date)
    else s.local_date end as day
  from public.sports_observations s join athlete a using(user_id)
  where s.kind in ('workout','sleep','hrv','resting_hr')
    and s.local_date between a.report_day-8 and a.report_day+1
), workouts as (
  select o.*, (
    o.source='health_export_kit' and o.started_at is not null and o.ended_at is not null and lower(o.data->>'type') ~ '(strength|musculação)'
    and (select count(*) from observed h
      where h.kind='workout' and h.source='hypertro'
      and h.started_at is not null and h.ended_at is not null
      and least(h.ended_at,o.ended_at)>greatest(h.started_at,o.started_at)
      and extract(epoch from least(h.ended_at,o.ended_at)-greatest(h.started_at,o.started_at)) >=
        0.7*greatest(extract(epoch from h.ended_at-h.started_at),extract(epoch from o.ended_at-o.started_at)))=1
  ) as represented_by_hypertro
  from observed o cross join athlete a
  where o.kind='workout' and o.day between a.report_day-7 and a.training_day
), coach as (
  select w.starts_on,w.ends_on,w.revision,w.sessions
  from public.sisrun_weeks w join athlete a using(user_id)
  where a.report_day between w.starts_on and w.ends_on
  order by w.revision desc limit 1
), receipts as (
  select r.source,max(r.received_at) as last_received_at
  from public.import_receipts r join athlete a using(user_id)
  where r.source in ('health_export_kit','hypertro')
  group by r.source
), coverage as (
  select o.source,o.kind,count(distinct o.day) as days_with_records,max(o.day) as last_observed_day,
    max(o.observed_at) as last_source_update
  from observed o cross join athlete a
  where o.day between a.report_day-7 and a.report_day
  group by o.source,o.kind
), daily_signals as (
  select o.day,o.kind,o.started_at,o.ended_at,o.observed_at as source_update,
    o.data - array['stages','deviceSource'] as metric
  from observed o cross join athlete a
  where o.kind in ('sleep','hrv','resting_hr') and o.day between a.report_day-7 and a.report_day
), subjective as (
  select r.local_date,r.fatigue,r.exertion,left(r.discomfort,600) as note
  from public.recovery_entries r join athlete a using(user_id)
  where r.local_date between a.report_day-7 and a.report_day
)
select jsonb_build_object(
  'scope_ok',exists(select from athlete),'timezone','America/Fortaleza',
  'report_day',(select report_day from settings),'training_day',(select training_day from athlete),
  'as_of',now(),
  'source_receipts',coalesce((select jsonb_agg(to_jsonb(r) order by source) from receipts r),'[]'::jsonb),
  'coverage',coalesce((select jsonb_agg(to_jsonb(c) order by kind,source) from coverage c),'[]'::jsonb),
  'daily_signals',coalesce((select jsonb_agg(to_jsonb(s) order by day,kind,started_at) from daily_signals s),'[]'::jsonb),
  'subjective',coalesce((select jsonb_agg(to_jsonb(s) order by local_date) from subjective s),'[]'::jsonb),
  'prescription',(select jsonb_build_object('starts_on',w.starts_on,'ends_on',w.ends_on,'revision',w.revision,
    'days',coalesce((select jsonb_agg(jsonb_build_object('date',s->'date','kind',s->'kind','title',s->'title',
      'metrics',s->'metrics','blocks',s->'blocks') order by e.slot)
      from jsonb_array_elements(w.sessions) with ordinality e(s,slot)
      where s->>'date' in (a.training_day::text,a.report_day::text)),'[]'::jsonb))
    from coach w cross join athlete a),
  'recent_workouts',coalesce((select jsonb_agg(jsonb_build_object('day',o.day,'source',o.source,
    'start',o.started_at,'end',o.ended_at,'source_update',o.observed_at,'revision',o.revision,
    'represented_by_hypertro',o.represented_by_hypertro,'type',o.data->'type','name',o.data->'name',
    'duration_s',o.data->'durationSec','distance_km',o.data->'distanceKm','average_hr',o.data->'averageHeartRateBpm',
    'pace_s_km',o.data->'averagePaceSecPerKm','known_volume_kg',o.data->'volumeKg',
    'splits',case when o.day=a.training_day then o.data->'splits' end,
    'exercises',case when o.day=a.training_day and o.source='hypertro' then (
      select jsonb_agg(
        jsonb_build_object('name',e->'name','sets',e->'sets','order',e->'order'))
        from jsonb_array_elements(coalesce(o.data->'exercises','[]'::jsonb)) e
    ) end) order by o.day,o.started_at) from workouts o cross join athlete a),'[]'::jsonb)
) as context;
