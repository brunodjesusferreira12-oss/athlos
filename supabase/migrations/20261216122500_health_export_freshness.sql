alter table public.daily_energy
  add column coverage_start_at timestamptz,
  add column coverage_end_at timestamptz;

create function public.health_daily_snapshot_is_preferred(
  day date, zone text,
  stored_at timestamptz, stored_coverage text, stored_start timestamptz, stored_end timestamptz,
  incoming_at timestamptz, incoming_coverage text, incoming_start timestamptz, incoming_end timestamptz
) returns boolean
language sql stable security invoker set search_path = ''
as $$
  with limits as (
    select day::timestamp at time zone zone as day_start,
      (day + 1)::timestamp at time zone zone as day_end
  ), spans as (
    select greatest(stored_start, day_start) as known_start, least(stored_end, day_end) as known_end,
      greatest(incoming_start, day_start) as next_start, least(incoming_end, day_end) as next_end
    from limits
  )
  select case
    when incoming_at < stored_at then false
    when stored_coverage = 'reported_full_day' and incoming_coverage <> 'reported_full_day' then false
    when incoming_coverage = 'partial' and stored_coverage <> 'partial' then false
    when stored_start is not null and stored_end is not null and incoming_start is not null and incoming_end is not null
      then next_start <= known_start and next_end >= known_end
        and (incoming_at > stored_at or next_start < known_start or next_end > known_end)
    when stored_coverage = 'partial' and incoming_coverage <> 'partial' and incoming_start is not null then true
    else incoming_at > stored_at
  end from spans;
$$;

revoke all on function public.health_daily_snapshot_is_preferred(date,text,timestamptz,text,timestamptz,timestamptz,timestamptz,text,timestamptz,timestamptz)
  from public,anon,authenticated;
grant execute on function public.health_daily_snapshot_is_preferred(date,text,timestamptz,text,timestamptz,timestamptz,timestamptz,text,timestamptz,timestamptz)
  to service_role;

create or replace function public.apply_health_export(
  athlete uuid, export_id text, digest text, weights jsonb, energy jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  receipt uuid;
  previous_digest text;
  entry record;
  saved_weight numeric;
  saved_energy public.daily_energy%rowtype;
begin
  -- Serialize overlapping imports for the same athlete in this transaction.
  perform pg_advisory_xact_lock(hashtextextended(athlete::text, 4101));

  select id, payload_sha256 into receipt, previous_digest
    from public.import_receipts
    where user_id=athlete and source='health_export_kit' and external_id=export_id;
  if found then
    if previous_digest = digest then return receipt; end if;
    raise exception 'Export revision conflict' using errcode='23505';
  end if;

  for entry in select * from jsonb_to_recordset(weights) as w(measured_at timestamptz, weight_kg numeric)
  loop
    insert into public.weight_readings (user_id,measured_at,weight_kg,source)
    values (athlete,entry.measured_at,entry.weight_kg,'health_export_kit')
    on conflict (user_id,measured_at,source) do nothing;
    if not found then
      select weight_kg into saved_weight from public.weight_readings
      where user_id=athlete and measured_at=entry.measured_at and source='health_export_kit';
      if saved_weight is distinct from entry.weight_kg then
        raise exception 'Weight reading conflict' using errcode='23505';
      end if;
    end if;
  end loop;

  for entry in select * from jsonb_to_recordset(energy) as e(
    local_date date, timezone text, active_kcal numeric, resting_kcal numeric, exported_at timestamptz,
    coverage text, coverage_start_at timestamptz, coverage_end_at timestamptz
  )
  loop
    select * into saved_energy from public.daily_energy
    where user_id=athlete and local_date=entry.local_date and timezone=entry.timezone;

    if found then
      if not public.health_daily_snapshot_is_preferred(entry.local_date,entry.timezone,
          saved_energy.exported_at,saved_energy.coverage,saved_energy.coverage_start_at,saved_energy.coverage_end_at,
          entry.exported_at,coalesce(entry.coverage,'unknown'),entry.coverage_start_at,entry.coverage_end_at)
        or (saved_energy.active_kcal is not null and entry.active_kcal is null)
        or (saved_energy.resting_kcal is not null and entry.resting_kcal is null) then
        if saved_energy.exported_at=entry.exported_at and
          (saved_energy.active_kcal,saved_energy.resting_kcal) is distinct from (entry.active_kcal,entry.resting_kcal) then
          if entry.coverage_start_at is null or entry.coverage_end_at is null then
            raise exception 'Daily energy conflict' using errcode='23505';
          end if;
          raise log 'ATHLOS Health energy snapshot overlap: retained stored aggregate';
        end if;
        continue;
      end if;
    end if;

    insert into public.daily_energy (
      user_id,local_date,timezone,active_kcal,resting_kcal,coverage,exported_at,coverage_start_at,coverage_end_at
    )
    values (athlete,entry.local_date,entry.timezone,entry.active_kcal,entry.resting_kcal,
      coalesce(entry.coverage,'unknown'),entry.exported_at,entry.coverage_start_at,entry.coverage_end_at)
    on conflict (user_id,local_date,timezone) do update set
      active_kcal=excluded.active_kcal, resting_kcal=excluded.resting_kcal,
      coverage=excluded.coverage, exported_at=excluded.exported_at,
      coverage_start_at=excluded.coverage_start_at, coverage_end_at=excluded.coverage_end_at;
  end loop;

  insert into public.import_receipts (user_id,source,external_id,payload_sha256)
  values (athlete,'health_export_kit',export_id,digest)
  returning id into receipt;
  return receipt;
end
$$;

revoke all on function public.apply_health_export(uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_health_export(uuid,text,text,jsonb,jsonb) to service_role;

create or replace function public.save_sports_observations(athlete uuid, origin text, receipt uuid, observations jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  entry public.sports_observations%rowtype;
  saved public.sports_observations%rowtype;
begin
  for entry in select * from jsonb_populate_recordset(null::public.sports_observations,observations)
  loop
    select * into saved from public.sports_observations
    where user_id=athlete and source=origin and kind=entry.kind and external_id=entry.external_id;

    if found and origin='health_export_kit' and entry.kind in ('movement','hrv')
      and entry.data ? 'coverage_start_at' and entry.data ? 'coverage_end_at' then
      if not public.health_daily_snapshot_is_preferred(entry.local_date,entry.timezone,
          saved.observed_at,coalesce(saved.data->>'coverage','unknown'),
          (saved.data->>'coverage_start_at')::timestamptz,(saved.data->>'coverage_end_at')::timestamptz,
          entry.observed_at,coalesce(entry.data->>'coverage','unknown'),
          (entry.data->>'coverage_start_at')::timestamptz,(entry.data->>'coverage_end_at')::timestamptz) then
        continue;
      end if;
    elsif found then
      if (origin='hypertro' and saved.revision=entry.revision)
        or (origin='health_export_kit' and saved.observed_at=entry.observed_at)
      then
        if (saved.data,saved.local_date,saved.timezone,saved.started_at,saved.ended_at)
           is distinct from (entry.data,entry.local_date,entry.timezone,entry.started_at,entry.ended_at)
        then raise exception 'Sports observation conflict' using errcode='23505';
        end if;
        continue;
      end if;
      if (origin='hypertro' and saved.revision>entry.revision)
        or (origin='health_export_kit' and saved.observed_at>entry.observed_at) then continue;
      end if;
    end if;

    insert into public.sports_observations
      (user_id,source,kind,external_id,local_date,timezone,started_at,ended_at,observed_at,revision,data,receipt_id)
    values (athlete,origin,entry.kind,entry.external_id,entry.local_date,entry.timezone,
      entry.started_at,entry.ended_at,entry.observed_at,entry.revision,entry.data,receipt)
    on conflict (user_id,source,kind,external_id) do update set
      local_date=excluded.local_date,timezone=excluded.timezone,started_at=excluded.started_at,
      ended_at=excluded.ended_at,observed_at=excluded.observed_at,revision=excluded.revision,
      data=excluded.data,receipt_id=excluded.receipt_id;
  end loop;
end
$$;

