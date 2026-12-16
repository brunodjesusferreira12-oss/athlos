-- Replace the zero UUID only in the private task configuration.
-- Use the confirmed SisRUN receipt for the authorized athlete.
begin transaction read only;

with settings as (
  select (now() at time zone 'America/Fortaleza')::date as report_day,
    now() as analysis_cutoff,
    '00000000-0000-0000-0000-000000000000'::uuid as owner_receipt
), athlete as (
  select d.user_id, p.report_day, p.report_day - 1 as training_day, p.analysis_cutoff
  from settings p join public.sisrun_documents d on d.id=p.owner_receipt
  where d.status='imported'
), observed as (
  select s.*, case
    when s.kind='sleep' then coalesce((s.ended_at at time zone 'America/Fortaleza')::date,s.local_date)
    when s.kind='workout' then coalesce((s.started_at at time zone 'America/Fortaleza')::date,s.local_date)
    else s.local_date end as day
  from public.sports_observations s join athlete a using(user_id)
  where s.kind in ('workout','sleep','hrv','resting_hr')
    and s.local_date between a.report_day-29 and a.report_day+1
    and (s.kind not in ('workout','sleep') or s.ended_at <= a.analysis_cutoff)
    and (s.started_at is null or s.started_at <= a.analysis_cutoff)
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
  where o.kind='workout' and o.day between a.report_day-28 and a.report_day
), coach as (
  select distinct on (w.starts_on) w.id,w.starts_on,w.ends_on,w.revision,w.sessions
  from public.sisrun_weeks w join athlete a using(user_id)
  where w.ends_on>=a.training_day and w.starts_on<=a.report_day+7
  order by w.starts_on,w.revision desc
), plan_sessions as (
  select w.starts_on,w.revision,s->>'date' as day,s as document,
    t.state,t.workout_source,t.workout_id
  from coach w cross join athlete a
  cross join lateral jsonb_array_elements(w.sessions) with ordinality e(s,slot)
  left join lateral (
    select u.state,u.workout_source,u.workout_id from public.weekly_session_updates u
    where u.user_id=a.user_id and u.week_id=w.id and u.session_index=e.slot-1
    order by u.id desc limit 1
  ) t on true
  where s->>'date' between a.training_day::text and (a.report_day+7)::text
), routine as (
  select d.day::date,b.revision,b.document - 'source_weekdays' as document
  from athlete a cross join lateral generate_series(a.training_day,a.report_day+7,interval '1 day') d(day)
  join lateral (
    select r.base_id from public.strength_routine_revisions r
    where r.user_id=a.user_id and r.weekday=extract(dow from d.day)
      and r.effective_on<=least(d.day::date,a.report_day)
    order by r.effective_on desc,r.id desc limit 1
  ) r on true
  join lateral (
    select v.revision,v.document from public.strength_base_versions v
    where v.user_id=a.user_id and v.base_id=r.base_id and v.effective_on<=least(d.day::date,a.report_day)
    order by v.revision desc limit 1
  ) b on true
  where exists(select from plan_sessions p where p.day=d.day::date::text and p.document->>'kind'='strength_placeholder')
), executed_exercises as (
  select w.day,w.started_at,w.revision,e.slot,e.exercise
  from workouts w
  cross join lateral jsonb_array_elements(coalesce(w.data->'exercises','[]')) with ordinality e(exercise,slot)
  where w.source='hypertro'
), exercise_history as (
  select e.*,dense_rank() over(partition by e.exercise->>'id' order by e.day desc,e.started_at desc) as session_rank
  from executed_exercises e cross join athlete a
  where e.exercise->>'id' is not null and exists(
    select from executed_exercises t where t.day between a.training_day and a.report_day
      and e.started_at<t.started_at and t.exercise->>'id'=e.exercise->>'id')
), goals as (
  select c.event_date,c.kind,c.title,c.objective from public.calendar_events c join athlete a using(user_id)
  where not c.completed and c.kind in ('competition','goal') and c.event_date>=a.report_day
), receipts as (
  select r.source,max(r.received_at) as last_received_at
  from public.import_receipts r join athlete a using(user_id)
  where r.source in ('health_export_kit','hypertro')
  group by r.source
), coverage as (
  select o.source,o.kind,count(distinct o.day) as days_with_records,max(o.day) as last_observed_day,
    max(o.observed_at) as last_source_update
  from observed o cross join athlete a
  where o.day between a.report_day-28 and a.report_day
  group by o.source,o.kind
), daily_signals as (
  select o.day,o.kind,o.started_at,o.ended_at,o.observed_at as source_update,
    case when o.kind='sleep' and o.day<a.report_day-7 then o.data - 'stages' else o.data end as metric
  from observed o cross join athlete a
  where o.kind in ('sleep','hrv','resting_hr') and o.day between a.report_day-28 and a.report_day
), subjective as (
  select r.local_date,r.fatigue,r.exertion,r.discomfort as note
  from public.recovery_entries r join athlete a using(user_id)
  where r.local_date between a.report_day-7 and a.report_day
)
select jsonb_build_object(
  'scope_ok',exists(select from athlete),'timezone','America/Fortaleza',
  'report_day',(select report_day from settings),'training_day',(select training_day from athlete),
  'as_of',(select analysis_cutoff from settings),
  'source_receipts',coalesce((select jsonb_agg(to_jsonb(r) order by source) from receipts r),'[]'::jsonb),
  'coverage',coalesce((select jsonb_agg(to_jsonb(c) order by kind,source) from coverage c),'[]'::jsonb),
  'daily_signals',coalesce((select jsonb_agg(to_jsonb(s) order by day,kind,started_at) from daily_signals s),'[]'::jsonb),
  'subjective',coalesce((select jsonb_agg(to_jsonb(s) order by local_date) from subjective s),'[]'::jsonb),
  'prescription',coalesce((select jsonb_agg(jsonb_build_object('week',p.starts_on,'revision',p.revision,
    'session',p.document,'explicit_state',p.state,'associated_source',p.workout_source,'associated_workout',p.workout_id) order by p.day)
    from plan_sessions p),'[]'::jsonb),
  'habitual_strength',coalesce((select jsonb_agg(to_jsonb(r) order by day) from routine r),'[]'::jsonb),
  'goals_and_competitions',coalesce((select jsonb_agg(to_jsonb(g) order by event_date) from goals g),'[]'::jsonb),
  'exercise_history',coalesce((select jsonb_agg(jsonb_build_object('day',e.day,'started_at',e.started_at,'revision',e.revision,
    'exercise',e.exercise - 'occurrenceId' - 'sets' || jsonb_build_object('sets',(
      select jsonb_agg(s - 'id' order by slot)
      from jsonb_array_elements(e.exercise->'sets') with ordinality s(s,slot)))) order by e.day,e.started_at,e.slot)
    from exercise_history e where e.session_rank<=4),'[]'::jsonb),
  'recent_workouts',coalesce((select jsonb_agg(jsonb_build_object('day',o.day,'source',o.source,
    'start',o.started_at,'end',o.ended_at,'source_update',o.observed_at,'revision',o.revision,'workout_ref',o.external_id,
    'represented_by_hypertro',o.represented_by_hypertro,'type',o.data->'type','name',o.data->'name',
    'duration_s',o.data->'durationSec','distance_km',o.data->'distanceKm','average_hr',o.data->'averageHeartRateBpm',
    'pace_s_km',o.data->'averagePaceSecPerKm','known_volume_kg',o.data->'volumeKg',
    'splits',case when o.day>=a.training_day then o.data->'splits' end,
    'per_minute',case when o.day>=a.training_day then o.data->'perMinute' end,
    'minimum_hr',o.data->'minHeartRateBpm','maximum_hr',o.data->'maxHeartRateBpm',
    'elevation_m',o.data->'elevationAscendedM','known_sets',o.data->'knownVolumeSets','total_sets',o.data->'totalSets',
    'workout_key',o.data->'workoutId',
    'exercises',case when o.day>=a.training_day and o.source='hypertro' then (
      select jsonb_agg(jsonb_build_object('key',e->'id','name',e->'name','known_sets',e->'knownVolumeSets',
        'volume_kg',e->'volumeKg','sets',(select jsonb_agg(s - 'id' order by slot)
          from jsonb_array_elements(e->'sets') with ordinality s(s,slot))) order by position)
        from jsonb_array_elements(coalesce(o.data->'exercises','[]'::jsonb)) with ordinality e(e,position)
    ) end) order by o.day,o.started_at) from workouts o cross join athlete a),'[]'::jsonb)
) as context;
