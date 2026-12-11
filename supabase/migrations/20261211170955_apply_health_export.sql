create function public.apply_health_export(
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
    local_date date, timezone text, active_kcal numeric, resting_kcal numeric, exported_at timestamptz
  )
  loop
    select * into saved_energy from public.daily_energy
    where user_id=athlete and local_date=entry.local_date and timezone=entry.timezone;
    if found and saved_energy.exported_at=entry.exported_at and
       (saved_energy.active_kcal,saved_energy.resting_kcal) is distinct from (entry.active_kcal,entry.resting_kcal) then
      raise exception 'Daily energy conflict' using errcode='23505';
    end if;

    insert into public.daily_energy (user_id,local_date,timezone,active_kcal,resting_kcal,coverage,exported_at)
    values (athlete,entry.local_date,entry.timezone,entry.active_kcal,entry.resting_kcal,'unknown',entry.exported_at)
    on conflict (user_id,local_date,timezone) do update set
      active_kcal=excluded.active_kcal, resting_kcal=excluded.resting_kcal,
      coverage=excluded.coverage, exported_at=excluded.exported_at
    where daily_energy.exported_at < excluded.exported_at;
  end loop;

  insert into public.import_receipts (user_id,source,external_id,payload_sha256)
  values (athlete,'health_export_kit',export_id,digest)
  returning id into receipt;
  return receipt;
end
$$;

revoke all on function public.apply_health_export(uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.apply_health_export(uuid,text,text,jsonb,jsonb) to service_role;
